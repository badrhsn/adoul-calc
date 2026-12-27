/*
 * Builds the result PDF on the phone, with no server and no internet.
 *
 * The page is drawn on a canvas (so the browser shapes the Arabic text), then
 * stored in a one-page A4 PDF written by hand below. Same layout as the web
 * app's DuesPDF / ProfitPDF: the two adouls in the header, the logo, the
 * office address, then the table in Arabic and French with the total.
 */
(function (root) {
  'use strict';

  var W = 595.28;            // A4 in PDF points
  var H = 841.89;
  var SCALE = 3;             // pixels per point, about 216 dpi
  var M = 36;                // page margin

  var FONTS = [
    ['PdfAmiri', 'fonts/Amiri-Bold.ttf', '700'],
    ['PdfTajawal', 'fonts/Tajawal-Regular.ttf', '400'],
    ['PdfTajawal', 'fonts/Tajawal-Bold.ttf', '700']
  ];
  var ready = null;

  function loadAssets() {
    if (ready) return ready;
    var fonts = FONTS.map(function (f) {
      var face = new FontFace(f[0], 'url(' + f[1] + ')', { weight: f[2] });
      return face.load().then(function (loaded) { document.fonts.add(loaded); });
    });
    var logo = new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = 'icons/logo-print.png';
    });
    ready = Promise.all([logo].concat(fonts)).then(function (r) { return { logo: r[0] }; });
    ready.catch(function () { ready = null; });
    return ready;
  }

  var fmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Writes text inside a width, making it smaller if it does not fit.
  function fit(ctx, text, x, y, maxW, size, family, weight, align, dir) {
    var s = size;
    ctx.direction = dir || 'rtl';
    ctx.textAlign = align;
    do {
      ctx.font = weight + ' ' + s + 'px ' + family;
      if (ctx.measureText(text).width <= maxW || s <= 7) break;
      s -= 0.5;
    } while (true);
    ctx.fillText(text, x, y);
  }

  /*
   * doc = {
   *   title, date,
   *   office: { name1, phone1, name2, phone2, city, address },
   *   rows: [[arabic, french, value]],   value: number or text
   *   total
   * }
   */
  function draw(doc, assets) {
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(W * SCALE);
    canvas.height = Math.round(H * SCALE);
    var ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#1C252E';

    var o = doc.office || {};
    var AMIRI = 'PdfAmiri, serif';
    var TAJ = 'PdfTajawal, sans-serif';

    // --- header: first adoul on the right, second on the left, logo between
    function adoul(cx, name, phone) {
      if (!name && !phone) return;
      var bw = 200;
      var y = 64;
      if (name) fit(ctx, 'الأستاذ ' + name, cx, y, bw, 17, AMIRI, '700', 'center');
      fit(ctx, 'عدل', cx, y + 26, bw, 17, AMIRI, '700', 'center');
      if (o.city) fit(ctx, 'بدائرة ' + o.city, cx, y + 52, bw, 17, AMIRI, '700', 'center');
      if (phone) {
        ctx.font = '700 12px ' + TAJ;
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.fillText('الهاتف: \u2066' + phone + '\u2069', cx, y + 80);
      }
    }
    adoul(W - M - 100, o.name1, o.phone1);
    adoul(M + 100, o.name2, o.phone2);
    if (assets.logo) {
      var lw = 58;
      var lh = lw * assets.logo.height / assets.logo.width;
      ctx.drawImage(assets.logo, W / 2 - lw / 2, 46, lw, lh);
    }

    var y = 176;
    if (o.address) {
      ctx.fillStyle = '#3A4450';
      fit(ctx, o.address, W / 2, y, W - 2 * M, 12, TAJ, '700', 'center');
      ctx.fillStyle = '#1C252E';
      y += 22;
    }

    // --- title and date
    ctx.strokeStyle = '#D9CBB0';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(M, y); ctx.lineTo(W - M, y); ctx.stroke();
    y += 34;
    fit(ctx, doc.title, W - M, y, 330, 19, AMIRI, '700', 'right');
    ctx.font = '400 10.5px ' + TAJ;
    ctx.direction = 'rtl';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5B6570';
    ctx.fillText('التاريخ: \u2066' + doc.date + '\u2069', M, y);
    ctx.fillStyle = '#1C252E';
    y += 22;

    // --- table. Columns from right to left: #, Arabic, French, amount
    var colNum = { r: W - M, w: 30 };
    var colAr = { r: colNum.r - colNum.w, w: 196 };
    var colFr = { r: colAr.r - colAr.w, w: 176 };
    var colAmt = { r: colFr.r - colFr.w, w: colFr.r - colFr.w - M };
    var rowH = 27;
    var pad = 9;

    function line(yy, color, width) {
      ctx.strokeStyle = color; ctx.lineWidth = width || 0.8;
      ctx.beginPath(); ctx.moveTo(M, yy); ctx.lineTo(W - M, yy); ctx.stroke();
    }
    function cells(yy, num, ar, fr, amt, weight, size, amtDir) {
      var base = yy + rowH / 2 + size * 0.36;
      ctx.fillStyle = '#1C252E';
      if (num !== '') fit(ctx, String(num), colNum.r - colNum.w / 2, base, colNum.w - 4, size, TAJ, weight, 'center', 'ltr');
      if (ar) fit(ctx, ar, colAr.r - pad, base, colAr.w - 2 * pad, size, TAJ, weight, 'right');
      if (fr) fit(ctx, fr, colFr.r - colFr.w + pad, base, colFr.w - 2 * pad, size, TAJ, weight, 'left', 'ltr');
      if (amt !== '') fit(ctx, amt, colAmt.r - colAmt.w / 2, base, colAmt.w - 2 * pad, size, TAJ, weight, 'center', amtDir || 'ltr');
    }

    ctx.fillStyle = '#F4F0E8';
    ctx.fillRect(M, y, W - 2 * M, rowH);
    cells(y, '#', 'الوصف', 'Description', 'الثمن بالدرهم', '700', 10, 'rtl');
    y += rowH;
    line(y, '#D9CBB0', 1);

    doc.rows.forEach(function (r, i) {
      var v = typeof r[2] === 'number' ? fmt.format(r[2]) : String(r[2]);
      cells(y, i + 1, r[0], r[1], v, '400', 10.5);
      y += rowH;
      line(y, '#E9ECEF');
    });

    // total row
    y += 4;
    ctx.fillStyle = '#FDF3E1';
    ctx.fillRect(M, y, W - 2 * M, rowH + 6);
    ctx.fillStyle = '#1C252E';
    var base = y + (rowH + 6) / 2 + 13 * 0.36;
    fit(ctx, 'المجموع', colAr.r - pad, base, colAr.w - 2 * pad, 13, TAJ, '700', 'right');
    fit(ctx, 'Total', colFr.r - colFr.w + pad, base, colFr.w - 2 * pad, 13, TAJ, '700', 'left', 'ltr');
    fit(ctx, fmt.format(doc.total), colAmt.r - colAmt.w / 2, base, colAmt.w - 2 * pad, 13, TAJ, '700', 'center', 'ltr');
    ctx.strokeStyle = '#E8A33A'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(M, y); ctx.lineTo(W - M, y); ctx.stroke();

    return canvas;
  }

  // ---------- minimal PDF writer: one page, one picture ----------
  var enc = new TextEncoder();

  function imageData(canvas) {
    var w = canvas.width;
    var h = canvas.height;
    // Lossless (sharp text) when the browser can compress; JPEG otherwise.
    if (typeof CompressionStream === 'function') {
      var px = canvas.getContext('2d').getImageData(0, 0, w, h).data;
      var rgb = new Uint8Array(w * h * 3);
      for (var i = 0, j = 0; i < px.length; i += 4, j += 3) {
        rgb[j] = px[i]; rgb[j + 1] = px[i + 1]; rgb[j + 2] = px[i + 2];
      }
      var stream = new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'));
      return new Response(stream).arrayBuffer().then(function (buf) {
        return { w: w, h: h, filter: 'FlateDecode', bytes: new Uint8Array(buf) };
      });
    }
    var b64 = canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    return Promise.resolve({ w: w, h: h, filter: 'DCTDecode', bytes: bytes });
  }

  function pdfBytes(img, title) {
    var parts = [];
    var offsets = [];
    var size = 0;
    function add(x) { var b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; }
    function obj(n, body) { offsets[n] = size; add(n + ' 0 obj\n'); body(); add('\nendobj\n'); }
    // PDF text strings in UTF-16BE so the Arabic title shows in viewers.
    function utf16(s) {
      var hex = 'FEFF';
      for (var i = 0; i < s.length; i++) hex += ('0000' + s.charCodeAt(i).toString(16)).slice(-4);
      return '<' + hex.toUpperCase() + '>';
    }

    var content = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /Im0 Do Q';
    add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, function () { add('<< /Type /Catalog /Pages 2 0 R >>'); });
    obj(2, function () { add('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'); });
    obj(3, function () {
      add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] ' +
        '/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
    });
    obj(4, function () {
      add('<< /Type /XObject /Subtype /Image /Width ' + img.w + ' /Height ' + img.h +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /' + img.filter +
        ' /Length ' + img.bytes.length + ' >>\nstream\n');
      add(img.bytes);
      add('\nendstream');
    });
    obj(5, function () { add('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'); });
    obj(6, function () { add('<< /Title ' + utf16(title) + ' /Producer (adoul-calc) >>'); });

    var xref = size;
    var x = 'xref\n0 7\n0000000000 65535 f \n';
    for (var n = 1; n <= 6; n++) x += ('0000000000' + offsets[n]).slice(-10) + ' 00000 n \n';
    add(x);
    add('trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');

    var out = new Uint8Array(size);
    var pos = 0;
    parts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }

  function build(doc) {
    return loadAssets().then(function (assets) {
      var canvas = draw(doc, assets);
      return imageData(canvas).then(function (img) {
        return { canvas: canvas, blob: new Blob([pdfBytes(img, doc.title)], { type: 'application/pdf' }) };
      });
    });
  }

  root.AdoulPdf = { build: build, preload: loadAssets };
})(this);
