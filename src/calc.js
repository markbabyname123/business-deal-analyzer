/* Deal math. Pure functions, no DOM. Loaded by the browser and by Node tests. */
(function (root) {
  'use strict';
  var SPECS = [
    ['price', 'Purchase price', 250000], ['revenue', 'Annual revenue', 400000],
    ['earnings', 'Annual adjusted earnings', 100000], ['down', 'Down payment (%)', 20],
    ['rate', 'Bank interest (%)', 10], ['term', 'Bank term (years)', 10],
    ['seller', 'Seller note amount', 0], ['sellerRate', 'Seller note interest (%)', 6],
    ['sellerTerm', 'Seller note term (years)', 5], ['closing', 'Closing costs', 5000],
    ['working', 'Working capital', 10000], ['salary', 'Additional owner replacement salary', 0],
    ['capex', 'Annual additional capital expenditure', 0], ['growth', 'Annual revenue growth (%)', 0],
    ['stress', 'Revenue decline stress (%)', 20], ['multiple', 'Assumed earnings multiple', 3],
    ['target', 'Target cash-on-cash return (%)', 20]
  ];
  // Level monthly payment on a fully amortizing fixed-rate loan.
  function pay(p, r, y) {
    if (!p) return 0;
    var n = y * 12, k = r / 1200;
    return k ? p * k / (1 - Math.pow(1 + k, -n)) : p / n;
  }
  // Yearly interest / principal / ending balance for one loan, years 1..maxYears.
  function amort(p, r, y, maxYears) {
    var rows = [], bal = p, k = r / 1200, m = pay(p, r, y), n = Math.round(y * 12), mo = 0;
    for (var yr = 1; yr <= maxYears; yr++) {
      var pd = 0, it = 0, pr = 0;
      for (var i = 0; i < 12 && mo < n && bal > 1e-9; i++, mo++) {
        var ii = bal * k, pp = Math.min(bal, m - ii);
        if (mo === n - 1) pp = bal;
        bal -= pp; it += ii; pr += pp; pd += ii + pp;
      }
      rows.push({ year: yr, payment: pd, interest: it, principal: pr, balance: Math.max(0, bal) });
    }
    return rows;
  }
  function validate(a) {
    var keys = SPECS.map(function (s) { return s[0]; });
    for (var i = 0; i < keys.length; i++) if (!isFinite(a[keys[i]])) return 'Enter a number in every field.';
    if ([a.price, a.revenue, a.down, a.rate, a.seller, a.sellerRate, a.closing, a.working, a.salary, a.capex, a.multiple, a.target].some(function (v) { return v < 0; })) return 'Check inputs: amounts and rates cannot be negative.';
    if (a.down > 100) return 'Down payment cannot exceed 100%.';
    if (a.term <= 0 || a.sellerTerm <= 0) return 'Check inputs: loan terms must be positive.';
    if (a.seller > a.price * (1 - a.down / 100)) return 'Check inputs: financing cannot exceed purchase price (seller note is larger than the amount financed).';
    if (a.growth <= -100) return 'Revenue growth must be above -100%.';
    if (a.stress < 0 || a.stress > 100) return 'Revenue stress must be between 0% and 100%.';
    return '';
  }
  function model(a) {
    var err = validate(a);
    if (err) return { error: err };
    var p = a.price, r = a.revenue, e = a.earnings, d = a.down, s = a.seller;
    var equity = p * d / 100 + a.closing + a.working;
    var bank = p * (1 - d / 100) - s;
    var bankPmt = pay(bank, a.rate, a.term), sellerPmt = pay(s, a.sellerRate, a.sellerTerm);
    var monthly = bankPmt + sellerPmt, annualDebt = monthly * 12;
    var adj = e - a.salary - a.capex, cash = adj - annualDebt, downside = cash - r * a.stress / 100;
    var af = pay(1, a.rate, a.term) * 12;
    var maxDen = (1 - d / 100) * af + d / 100 * a.target / 100;
    var maxOffer = maxDen > 0 ? Math.max(0, (adj + s * af - sellerPmt * 12 - (a.closing + a.working) * a.target / 100) / maxDen) : NaN;
    var out = {
      equity: equity, bank: bank, bankPmt: bankPmt, sellerPmt: sellerPmt, monthly: monthly, annualDebt: annualDebt,
      adjEarnings: adj, cash: cash, downside: downside,
      cashOnCash: equity ? cash / equity * 100 : NaN,
      dscr: monthly ? adj / annualDebt : NaN,
      priceToEarnings: e > 0 ? p / e : NaN,
      margin: r ? e / r * 100 : NaN,
      valuation: Math.max(0, e) * a.multiple,
      maxOffer: maxOffer,
      payback: cash > 0 ? equity / cash : NaN,
      totalInterest: bankPmt * a.term * 12 - bank + sellerPmt * a.sellerTerm * 12 - s
    };
    out.projection = [];
    for (var i = 0; i < 5; i++) {
      var rr = r * Math.pow(1 + a.growth / 100, i);
      var debt = pay(bank, a.rate, a.term) * Math.max(0, Math.min(12, a.term * 12 - i * 12)) + pay(s, a.sellerRate, a.sellerTerm) * Math.max(0, Math.min(12, a.sellerTerm * 12 - i * 12));
      out.projection.push({ year: i + 1, revenue: rr, cash: e + (rr - r) - a.salary - a.capex - debt });
    }
    var yrs = Math.min(40, Math.ceil(Math.max(a.term, a.sellerTerm)));
    var A = amort(bank, a.rate, a.term, yrs), B = amort(s, a.sellerRate, a.sellerTerm, yrs);
    out.amort = A.map(function (x, i) {
      return { year: x.year, payment: x.payment + B[i].payment, interest: x.interest + B[i].interest, principal: x.principal + B[i].principal, balance: x.balance + B[i].balance };
    });
    var notes = [];
    if (cash < 0) notes.push('Negative cash flow after debt.');
    if (monthly && adj / annualDebt < 1.25) notes.push('Debt coverage below illustrative 1.25x threshold.');
    if (downside < 0) notes.push('Revenue stress produces negative cash flow.');
    notes.push('Offer ceiling uses your target return and fixed seller note; confirm financing feasibility. Stress assumes fixed costs.');
    out.notes = notes;
    return out;
  }
  var api = { SPECS: SPECS, pay: pay, amort: amort, validate: validate, model: model };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DealCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
