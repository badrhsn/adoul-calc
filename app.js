(function () {
  'use strict';

  var Calc = window.AdoulCalc;
  var RATES = window.ADOUL_RATES.rates;
  var STORE_KEY = 'adoul-calc:v1';
  var SHEET_KEY = 'adoul-calc:install-dismissed';

  var DEFAULTS = {
    dues: { mode: 'percentage', license: '100', constant: '100', ownership: '100' },
    profit: {}
  };

  var $ = function (sel, el) { return (el || document).querySelector(sel); };
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };

  // ---------- formatting ----------
  var fmt2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var fmt0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  function money(n) { return fmt2.format(n); }
  function moneyHtml(n) { return '<span class="num">' + money(n) + '</span> درهم'; }
  function rateText(n) { return new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(n); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---------- storage ----------
  var state = load();
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY)) || {};
      return { tab: s.tab || 'dues', dues: Object.assign({}, DEFAULTS.dues, s.dues), profit: Object.assign({}, DEFAULTS.profit, s.profit) };
    } catch (e) {
      return { tab: 'dues', dues: Object.assign({}, DEFAULTS.dues), profit: {} };
    }
  }
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } }

  // ---------- forms ----------
  var forms = { dues: $('form[data-calc="dues"]'), profit: $('form[data-calc="profit"]') };
  var last = { dues: null, profit: null };

  // Year lists for the profit calculator, newest first.
  var years = Object.keys(RATES).sort(function (a, b) { return b - a; });
  $$('select[data-years]').forEach(function (sel) {
    var html = '<option value="">غير محددة</option>';
    years.forEach(function (y) { html += '<option value="' + y + '">' + y + '</option>'; });
    sel.innerHTML = html;
  });

  function fill(kind) {
    var form = forms[kind];
    var data = state[kind];
    $$('input, select', form).forEach(function (el) {
      if (el.type === 'radio') el.checked = (data[el.name] || el.defaultChecked && el.value) === el.value;
      else if (el.type === 'checkbox') el.checked = !!data[el.name];
      else el.value = data[el.name] != null ? data[el.name] : '';
    });
  }

  function read(kind) {
    var form = forms[kind];
    var data = {};
    $$('input, select', form).forEach(function (el) {
      if (el.type === 'radio') { if (el.checked) data[el.name] = el.value; }
      else if (el.type === 'checkbox') data[el.name] = el.checked;
      else data[el.name] = el.value;
    });
    return data;
  }

  // Turns the typed text into numbers; marks fields that are not numbers.
  function numbers(kind, data) {
    var out = {};
    var bad = false;
    Object.keys(data).forEach(function (k) {
      var el = forms[kind].elements[k];
      if (!el || el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'radio' || el.length) { out[k] = data[k]; return; }
      var n = Calc.parseAmount(data[k]);
      var wrap = el.closest('.input') || el;
      var isBad = typeof n === 'number' && isNaN(n);
      wrap.classList.toggle('bad', isBad);
      if (isBad) bad = true;
      out[k] = isBad || n === null ? 0 : n;
    });
    out._bad = bad;
    return out;
  }

  function hints(kind, n) {
    $$('[data-hint]', forms[kind]).forEach(function (h) {
      var v = n[h.getAttribute('data-hint')];
      h.textContent = v >= 1000 ? fmt0.format(v) + ' درهم' : '';
    });
  }

  // ---------- dues ----------
  function renderDues() {
    var data = read('dues');
    state.dues = data;
    var mode = data.mode || 'percentage';
    $$('[data-show]', forms.dues).forEach(function (el) { el.hidden = el.getAttribute('data-show') !== mode; });
    $$('[data-when]', forms.dues).forEach(function (el) { el.hidden = !data[el.getAttribute('data-when')]; });

    var n = numbers('dues', data);
    hints('dues', n);
    var box = $('#result-dues');
    box.classList.remove('is-error');
    last.dues = null;

    if (!n.value) { box.innerHTML = '<div class="empty">أدخل قيمة المعاملة لعرض النتيجة.</div>'; return; }
    if (n._bad) return error(box, 'المرجو إدخال أرقام صحيحة في الحقول المحددة.');

    var input = {
      value: n.value,
      paper_number: Math.trunc(n.paper_number),
      // Only the fields of the chosen method count, so the result is always
      // one of the two cases the PHP code accepts.
      percentage: mode === 'percentage' ? n.percentage : 0,
      price: mode === 'percentage' ? n.price : 0,
      inscription: mode === 'fixed' ? n.inscription : 0,
      folder_price: n.folder_price,
      ownership: n.ownership,
      license: n.license,
      constant: n.constant,
      vat: mode === 'percentage' && data.vat,
      isMohafada: data.isMohafada,
      isMortage: data.isMortage
    };
    var r = Calc.dues(input);
    if (!r.success) {
      return error(box, mode === 'fixed'
        ? 'أدخل مبلغ واجب التسجيل الثابت.'
        : 'أدخل النسبة المئوية والأتعاب معاً (كلاهما مطلوب في هذه الطريقة).');
    }

    var rows = [
      ['مصاريف التسجيل', r.registry_investement],
      mode === 'percentage'
        ? ['نسبة ' + fmt0.format(n.percentage) + '% من قيمة المعاملة', input.value * (input.percentage / 100), 'sub']
        : ['المبلغ الثابت', input.inscription, 'sub'],
      input.paper_number ? ['الأوراق (' + input.paper_number + ' × 20)', input.paper_number * 20, 'sub'] : null,
      r.isMohafada ? ['مصاريف التقييد', r.expenses] : null,
      r.isMohafada ? ['1.5% من قيمة المعاملة', r.rate_price, 'sub'] : null,
      r.isMohafada ? ['شهادة المحافظة + واجب ثابت', r.license + r.constant, 'sub'] : null,
      mode === 'percentage' ? ['الأتعاب', r.price] : null,
      data.vat && mode === 'percentage' ? ['الضريبة على القيمة المضافة (10%)', r.valueAddedTax] : null,
      ['مصاريف الملف', r.folder_price],
      ['شهادة الملكية', r.ownership],
      r.isMortage ? ['مصاريف الرهن 1 (5%)', r.mortage_fee_1] : null,
      r.isMortage && r.mortage_fee_2 ? ['مصاريف الرهن 2 (15%)', r.mortage_fee_2] : null
    ].filter(Boolean);

    box.innerHTML = head('المجموع الكلي', r.total, 'قيمة المعاملة: <span class="num">' + money(r.value) + '</span> درهم') + list(rows);
    last.dues = {
      title: 'حساب المستحقات',
      total: r.total,
      lines: [['قيمة المعاملة', r.value]].concat(rows.filter(function (x) { return x[2] !== 'sub'; })),
      pdf: {
        title: 'بيان المصاريف',
        file: 'masarif',
        total: r.total,
        // Same rows and labels as the web app's DuesPDF.
        rows: [
          ['قيمة المعاملة', "Prix d'acquisition", r.value],
          ['مصاريف التسجيل', "Droit d'enregistrement", r.registry_investement],
          ['مصاريف التقييد', 'Droit de conservation foncière', r.expenses],
          ['شهادة الملكية', 'Certificat de propriété', r.ownership],
          ['أتعاب العدل', 'Honoraires Adel', r.price],
          ['الضريبة على القيمة المضافة (10%)', 'TVA 10%', r.valueAddedTax],
          ['مصاريف الملف', 'Timbres et expéditions', r.folder_price]
        ].concat(r.mortage_fee_1 || r.mortage_fee_2 ? [
          ['مصاريف الرهن 1', "Frais d'hypothèque 1", r.mortage_fee_1],
          ['مصاريف الرهن 2', "Frais d'hypothèque 2", r.mortage_fee_2]
        ] : [])
      }
    };
  }

  // ---------- profit ----------
  function renderProfit() {
    var data = read('profit');
    state.profit = data;
    var n = numbers('profit', data);
    hints('profit', n);
    $('[data-warn="investement"]', forms.profit).hidden = !(n.investement && !data.investement_year);

    var box = $('#result-profit');
    box.classList.remove('is-error');
    last.profit = null;

    if (!n.selling_price) { box.innerHTML = '<div class="empty">أدخل ثمن البيع لعرض النتيجة.</div>'; return; }
    if (n._bad) return error(box, 'المرجو إدخال أرقام صحيحة في الحقول المحددة.');

    var r = Calc.profit({
      selling_price: n.selling_price,
      purchase_price: n.purchase_price,
      purchase_year: data.purchase_year ? Number(data.purchase_year) : 0,
      investement: n.investement,
      investement_year: data.investement_year ? Number(data.investement_year) : 0,
      tva: n.tva
    }, RATES);
    if (!r.success) return error(box, 'لا يوجد معامل تحيين لهذه السنة.');

    var hasInv = r.updated_investement !== 0;
    var rows = [
      ['ثمن البيع', r.selling_price],
      ['ثمن الشراء', r.purchase_price],
      ['مصاريف جزافية (15%)', r.price_tva_15, 'sub'],
      r.purchase_year
        ? ['معامل التحيين (' + r.purchase_year + ')', '× ' + rateText(r.tva_rate_value), 'sub']
        : ['سنة الشراء غير محددة: لم يُخصم ثمن الشراء', '', 'sub'],
      r.purchase_year ? ['ثمن الشراء المحيَّن', r.updated_purchase_price] : null,
      hasInv ? ['نفقات الاستثمار المحيَّنة', r.updated_investement] : null,
      hasInv ? ['معامل التحيين (' + r.investement_year + ')', '× ' + rateText(r.inves_rate_value), 'sub'] : null,
      ['الربح الخاضع للضريبة', r.price_with_tva],
      ['الضريبة 20%', r.pay_price20, r.applied === 20 ? 'on' : 'off'],
      ['الحد الأدنى 3% من ثمن البيع', r.pay_price3, r.applied === 3 ? 'on' : 'off'],
      r.tva ? ['الإبراء الضريبي', r.tva] : null
    ].filter(Boolean);

    box.innerHTML = head('الضريبة المستحقة', r.final_price,
      r.applied === 3 ? 'طُبّق الحد الأدنى 3% لأنه أكبر من 20% من الربح' : 'طُبّقت نسبة 20% من الربح') + list(rows);
    last.profit = {
      title: 'ضريبة الأرباح العقارية',
      total: r.final_price,
      lines: rows.filter(function (x) { return x[2] !== 'sub' && x[2] !== 'off'; }),
      pdf: {
        title: 'ضريبة الأرباح العقارية',
        file: 'plus-value',
        total: r.final_price,
        rows: [
          ['ثمن الشراء', "Prix d'achat", r.purchase_price],
          ['سنة الشراء', "Année d'achat", r.purchase_year ? String(r.purchase_year) : '—'],
          r.purchase_year ? ['معامل التحيين', 'Coefficient de réévaluation', rateText(r.tva_rate_value)] : null,
          ['ثمن البيع', 'Prix de vente', r.selling_price],
          hasInv ? ['نفقات الاستثمار المحيَّنة', "Dépenses d'investissement réévaluées", r.updated_investement] : null,
          ['الثمن الخاضع للضريبة', 'Profit imposable', r.price_with_tva],
          ['الإبراء الضريبي', 'Quitus fiscal', r.tva],
          ['مصاريف جزافية (15%)', 'Frais forfaitaires (15%)', r.price_tva_15],
          ['الضريبة 20%', 'Impôt 20%', r.pay_price20],
          ['الضريبة 3%', 'Minimum 3%', r.pay_price3]
        ].filter(Boolean)
      }
    };
  }

  function head(label, total, sub) {
    return '<div class="head"><span>' + label + '</span>' +
      '<b class="total"><span class="num">' + money(total) + '</span><small>درهم</small></b>' +
      (sub ? '<span>' + sub + '</span>' : '') + '</div>';
  }
  function list(rows) {
    return '<ul>' + rows.map(function (r) {
      var v = typeof r[1] === 'number' ? moneyHtml(r[1]) : '<span class="num">' + esc(r[1]) + '</span>';
      var badge = r[2] === 'on' ? '<span class="badge">المطبّقة</span>' : '';
      return '<li class="' + (r[2] || '') + '"><span>' + esc(r[0]) + badge + '</span><b>' + v + '</b></li>';
    }).join('') + '</ul>';
  }
  function error(box, msg) {
    box.classList.add('is-error');
    box.innerHTML = '<div class="error">' + msg + '</div>';
  }

  // ---------- tabs + total bar ----------
  var render = { dues: renderDues, profit: renderProfit };

  function update(kind) {
    render[kind]();
    save();
    bar();
  }

  function bar() {
    var r = last[state.tab];
    $('#totalbar').hidden = !r;
    if (r) $('#totalbar-value').innerHTML = '<span class="num">' + money(r.total) + '</span> درهم';
  }

  function showTab(kind) {
    state.tab = kind;
    ['dues', 'profit'].forEach(function (k) {
      $('#tab-' + k).setAttribute('aria-selected', String(k === kind));
      $('#panel-' + k).hidden = k !== kind;
    });
    save();
    bar();
    window.scrollTo(0, 0);
  }

  ['dues', 'profit'].forEach(function (kind) {
    var form = forms[kind];
    fill(kind);
    form.addEventListener('input', function () { update(kind); });
    form.addEventListener('change', function () { update(kind); });
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    $('[data-reset]', form).addEventListener('click', function () {
      state[kind] = Object.assign({}, DEFAULTS[kind]);
      fill(kind);
      update(kind);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    $('#tab-' + kind).addEventListener('click', function () { showTab(kind); });
    render[kind]();
  });

  // The papers stepper.
  $$('[data-step]').forEach(function (b) {
    b.addEventListener('click', function () {
      var input = forms.dues.elements.paper_number;
      var n = Math.max(0, Math.trunc(Calc.parseAmount(input.value) || 0) + Number(b.getAttribute('data-step')));
      input.value = String(n);
      update('dues');
    });
  });

  // Enter / Go on the keyboard moves to the next field.
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    var fields = $$('input:not([type=radio]):not([type=checkbox]), select', e.target.form).filter(function (el) { return el.offsetParent; });
    var next = fields[fields.indexOf(e.target) + 1];
    if (next) next.focus(); else e.target.blur();
  });

  $('#totalbar-sum').addEventListener('click', function () {
    var box = $('#result-' + state.tab);
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  showTab(state.tab);

  // ---------- share as text ----------
  function shareText() {
    var r = last[state.tab];
    if (!r) return;
    var text = r.title + '\n' + r.lines.map(function (l) {
      return '• ' + l[0] + ': ' + (typeof l[1] === 'number' ? money(l[1]) + ' درهم' : l[1]);
    }).join('\n') + '\n\nالمجموع: ' + money(r.total) + ' درهم';
    if (navigator.share) {
      navigator.share({ title: r.title, text: text }).catch(function () {});
    } else {
      copy(text, 'تم نسخ النتيجة');
    }
  }
  $('#share-text').addEventListener('click', shareText);

  // ---------- office info ----------
  var OFFICE_KEY = 'adoul-calc:office';
  var officeForm = $('#office-form');
  var afterOffice = null;
  function office() {
    try { return JSON.parse(localStorage.getItem(OFFICE_KEY)) || {}; } catch (e) { return {}; }
  }
  function openOffice(then) {
    afterOffice = then || null;
    var o = office();
    $$('input', officeForm).forEach(function (el) { el.value = o[el.name] || ''; });
    $('#office-sheet').hidden = false;
  }
  function closeOffice() { $('#office-sheet').hidden = true; afterOffice = null; }
  officeForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var o = {};
    $$('input', officeForm).forEach(function (el) { o[el.name] = el.value.trim(); });
    try { localStorage.setItem(OFFICE_KEY, JSON.stringify(o)); } catch (err) {}
    var then = afterOffice;
    closeOffice();
    toast('تم حفظ معلومات المكتب');
    if (then) then();
  });
  $('#office-cancel').addEventListener('click', closeOffice);
  $('#office-sheet').addEventListener('click', function (e) { if (e.target.id === 'office-sheet') closeOffice(); });
  $('#office-open').addEventListener('click', function () { openOffice(); });

  // ---------- PDF ----------
  var pdfFile = null;
  function today() {
    var d = new Date();
    return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear();
  }
  function showSpinner(preview) {
    preview.textContent = '';
    var sp = document.createElement('span');
    sp.className = 'spinner';
    sp.setAttribute('aria-label', 'جارٍ الإنشاء');
    preview.appendChild(sp);
  }
  function openPdf() {
    var r = last[state.tab];
    if (!r) return;
    // First time: ask for the names that go at the top of the page.
    if (!office().name1) return openOffice(openPdf);
    pdfFile = null;
    var preview = $('#pdf-preview');
    showSpinner(preview);
    $('#pdf-save').disabled = true;
    $('#pdf-sheet').hidden = false;
    var date = today();
    window.AdoulPdf.build({ title: r.pdf.title, date: date, office: office(), rows: r.pdf.rows, total: r.pdf.total })
      .then(function (out) {
        var name = r.pdf.file + '-' + date.split('/').reverse().join('-') + '.pdf';
        pdfFile = new File([out.blob], name, { type: 'application/pdf' });
        preview.textContent = '';
        preview.appendChild(out.canvas);
        $('#pdf-save').disabled = false;
      })
      .catch(function () {
        $('#pdf-sheet').hidden = true;
        toast('تعذّر إنشاء الملف، حاول مرة أخرى');
      });
  }
  $('#pdf-open').addEventListener('click', openPdf);
  $('#pdf-close').addEventListener('click', function () { $('#pdf-sheet').hidden = true; });
  $('#pdf-sheet').addEventListener('click', function (e) { if (e.target.id === 'pdf-sheet') $('#pdf-sheet').hidden = true; });
  $('#pdf-office').addEventListener('click', function () { $('#pdf-sheet').hidden = true; openOffice(openPdf); });
  $('#pdf-save').addEventListener('click', function () {
    if (!pdfFile) return;
    // The share sheet is the way to save a file from a home-screen app on
    // iPhone ("Save to Files"), and also offers WhatsApp, Mail, Print.
    if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
      navigator.share({ files: [pdfFile] }).catch(function () {});
      return;
    }
    var url = URL.createObjectURL(pdfFile);
    var link = document.createElement('a');
    link.href = url;
    link.download = pdfFile.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  });
  // Load the PDF fonts early so the first PDF opens quickly.
  window.addEventListener('load', function () {
    setTimeout(function () { window.AdoulPdf.preload().catch(function () {}); }, 1500);
  });

  function copy(text, msg) {
    var done = function () { toast(msg); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
  }
  function fallbackCopy(text) {
    var t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (e) {} t.remove();
  }

  var toastTimer;
  function toast(msg, action) {
    var el = $('#toast');
    el.innerHTML = '<span>' + esc(msg) + '</span>';
    if (action) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = action.label; b.onclick = action.run;
      el.appendChild(b);
    }
    el.hidden = false;
    clearTimeout(toastTimer);
    if (!action) toastTimer = setTimeout(function () { el.hidden = true; }, 2500);
  }

  // ---------- footer ----------
  var d = window.ADOUL_RATES.updatedAt.split('-');
  $('#rates-info').textContent = 'معاملات التحيين ' + years[years.length - 1] + '–' + years[0] +
    ' · آخر تحديث ' + d[2] + '/' + d[1] + '/' + d[0];

  // ---------- install guide ----------
  var ua = navigator.userAgent;
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/.test(ua);
  var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  // Other iOS browsers and in-app browsers add their own token or drop "Safari/".
  var isIOSSafari = isIOS && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|YaBrowser|DuckDuckGo|FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|TikTok|musical_ly/.test(ua);
  var deferredPrompt = null;

  function guideKind() {
    if (isIOS) return isIOSSafari ? 'ios-safari' : 'ios-other';
    if (isAndroid) return deferredPrompt ? 'android-prompt' : 'android';
    return null;
  }

  function openSheet() {
    var kind = guideKind();
    if (!kind) return;
    $$('[data-guide]').forEach(function (el) { el.hidden = el.getAttribute('data-guide') !== kind; });
    $('#sheet').hidden = false;
  }
  function closeSheet() {
    $('#sheet').hidden = true;
    try { localStorage.setItem(SHEET_KEY, '1'); } catch (e) {}
  }

  if (!standalone && (isIOS || isAndroid)) {
    $('#install-chip').hidden = false;
    var dismissed = false;
    try { dismissed = localStorage.getItem(SHEET_KEY) === '1'; } catch (e) {}
    // On first visit, show the guide after a moment so the page is seen first.
    if (!dismissed) setTimeout(openSheet, 700);
  }

  $('#install-chip').addEventListener('click', openSheet);
  $('#sheet-later').addEventListener('click', closeSheet);
  $('#sheet').addEventListener('click', function (e) { if (e.target.id === 'sheet') closeSheet(); });
  $('#copy-link').addEventListener('click', function () { copy(location.href.split('#')[0], 'تم نسخ الرابط، الصقه في Safari'); });

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    if (!$('#sheet').hidden) openSheet();
  });
  $('#install-now').addEventListener('click', function () {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(function () { deferredPrompt = null; closeSheet(); });
  });
  window.addEventListener('appinstalled', function () {
    $('#install-chip').hidden = true;
    closeSheet();
    toast('تم تثبيت التطبيق');
  });

  // ---------- offline + updates ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    var reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      function offer(worker) {
        toast('نسخة جديدة متاحة', { label: 'تحديث', run: function () { worker.postMessage('skipWaiting'); } });
      }
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var w = reg.installing;
        w.addEventListener('statechange', function () {
          if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
        });
      });
      // Look for an update each time the app comes back to the screen.
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') reg.update().catch(function () {});
      });
    }).catch(function () {});

    navigator.serviceWorker.ready.then(function () {
      if (navigator.serviceWorker.controller) {
        var ch = new MessageChannel();
        ch.port1.onmessage = function (e) { $('#version').textContent = 'الإصدار ' + e.data; };
        navigator.serviceWorker.controller.postMessage('version', [ch.port2]);
      }
    });
  }
})();
