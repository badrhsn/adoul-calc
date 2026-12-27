/*
 * The two calculators, ported line by line from
 * app/Http/Controllers/CalculController.php (clientTvaCalcul, profitsTaxCalcul).
 *
 * Keep the order of operations identical to the PHP code so that floating
 * point results match it exactly. tests/compare-with-php.js checks this.
 */
(function (root) {
  'use strict';

  var NOT_SET = 'لم يتم تحديده';

  // Empty fields count as 0, which is what the web form sends.
  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  /*
   * حساب المستحقات (clientTvaCalcul)
   * input: value, paper_number, inscription, percentage, price, folder_price,
   *        ownership, constant, license, vat (bool, the web form's "tax" field
   *        only acts as an on/off switch), isMortage, isMohafada
   */
  function dues(input) {
    var value = num(input.value);
    var paper_number = num(input.paper_number);
    var inscription = num(input.inscription);
    var percentage = num(input.percentage);
    var price = num(input.price);
    var folder_price = num(input.folder_price);
    var ownership = num(input.ownership);
    var constant = num(input.constant);
    var license = num(input.license);

    var valueAddedTax = input.vat ? price * 0.1 : 0;

    var isMortage = !!input.isMortage;
    var mortage_fee_1 = 0;
    var mortage_fee_2 = 0;
    if (isMortage) {
      if (value <= 250000) {
        mortage_fee_1 = value * 0.05;
      } else {
        var x = value - 250000;
        mortage_fee_1 = 250000 * 0.05;
        mortage_fee_2 = x * 0.15;
      }
    }

    var registry_investement = 0;
    var registry_mode;
    if (percentage !== 0 && price !== 0 && inscription === 0) {
      var papers_price = paper_number * 20;
      var transaction_rate = value * (percentage / 100);
      registry_investement = papers_price + transaction_rate;
      registry_mode = 'percentage';
    } else if (percentage === 0 && price === 0 && inscription !== 0) {
      var papers_price2 = paper_number * 20;
      registry_investement = inscription + papers_price2;
      registry_mode = 'fixed';
    } else {
      return { success: false, error: 'registry' };
    }

    var isMohafada = !!input.isMohafada;
    var rate = 0;
    var certification_investement = 0;
    var expenses = 0;
    if (isMohafada) {
      rate = value * 0.015;
      certification_investement = rate + constant + license;
      expenses = value * 0.015;
      expenses += constant + license;
    }

    var total = price + registry_investement + certification_investement + ownership +
      folder_price + mortage_fee_1 + mortage_fee_2 + valueAddedTax;

    return {
      success: true,
      registry_mode: registry_mode,
      registry_investement: registry_investement,
      value: value,
      rate_price: rate,
      price: price,
      total: total,
      license: license,
      constant: constant,
      mortage_fee_1: mortage_fee_1,
      mortage_fee_2: mortage_fee_2,
      valueAddedTax: valueAddedTax,
      folder_price: folder_price,
      expenses: expenses,
      ownership: ownership,
      isMortage: isMortage,
      isMohafada: isMohafada
    };
  }

  /*
   * ضريبة الأرباح العقارية (profitsTaxCalcul)
   * input: selling_price, purchase_price, purchase_year, investement,
   *        investement_year, tva (الابراء الضريبي)
   * rates: { "year": "rate string" } from the update_rates table
   */
  function profit(input, rates) {
    var selling_price = num(input.selling_price);
    var purchase_price = num(input.purchase_price);
    var tva = num(input.tva);
    var purchase_year = num(input.purchase_year) || null;
    var investement_year = num(input.investement_year) || null;
    var investement = num(input.investement);

    var tva_rate_value = 0;
    var inves_rate_value = NOT_SET;

    if (purchase_year !== null) {
      if (!Object.prototype.hasOwnProperty.call(rates, String(purchase_year))) {
        return { success: false, error: 'purchase_year' };
      }
      tva_rate_value = Number(rates[String(purchase_year)]);
    }

    if (investement_year !== null) {
      if (!Object.prototype.hasOwnProperty.call(rates, String(investement_year))) {
        return { success: false, error: 'investement_year' };
      }
      inves_rate_value = Number(rates[String(investement_year)]);
    }

    var x = purchase_price * 0.15;
    var y = (purchase_price + x) * tva_rate_value;

    var z = 0;
    if (investement !== 0 && inves_rate_value !== NOT_SET) {
      z = investement * inves_rate_value;
    }

    var price_tva = selling_price - (y + z);
    var pay_price20 = price_tva * 0.2;
    var pay_price3 = selling_price * 0.03;

    var finalprice;
    var applied;
    if (pay_price20 > pay_price3) {
      finalprice = pay_price20 + tva;
      applied = 20;
    } else {
      finalprice = pay_price3 + tva;
      applied = 3;
    }

    return {
      success: true,
      pay_price20: pay_price20,
      selling_price: selling_price,
      purchase_price: purchase_price,
      tva_rate_value: tva_rate_value,
      inves_rate_value: inves_rate_value,
      price_with_tva: price_tva,
      price_tva_15: x,
      updated_purchase_price: y,
      updated_investement: z,
      purchase_year: purchase_year,
      investement_year: investement_year,
      investement: investement,
      price_tva: price_tva,
      pay_price3: pay_price3,
      final_price: finalprice,
      applied: applied,
      tva: tva
    };
  }

  /*
   * Reads what the person typed: Arabic-Indic digits, spaces, and either
   * "," or "." or "٫" as the decimal mark (the iPhone decimal keypad shows
   * "," on French and Arabic settings). Returns null when empty, NaN when
   * not a number.
   */
  function parseAmount(text) {
    if (text === null || text === undefined) return null;
    var s = String(text)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
      .replace(/[\s\u00A0\u202F\u066C']/g, '')
      .replace(/\u066B/g, '.');
    if (s === '') return null;
    var seps = s.match(/[.,]/g) || [];
    if (seps.length > 1) {
      // "1,250,000" or "1.250.000,50": the last mark is the decimal one,
      // unless every mark is the same (then they are thousands separators).
      var last = s.search(/[.,][^.,]*$/);
      var allSame = seps.every(function (c) { return c === seps[0]; });
      if (allSame) s = s.replace(/[.,]/g, '');
      else s = s.slice(0, last).replace(/[.,]/g, '') + '.' + s.slice(last + 1);
    } else {
      s = s.replace(',', '.');
    }
    if (!/^-?\d*\.?\d*$/.test(s) || s === '.' || s === '-') return NaN;
    return Number(s);
  }

  var api = { dues: dues, profit: profit, parseAmount: parseAmount, NOT_SET: NOT_SET };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AdoulCalc = api;
})(this);
