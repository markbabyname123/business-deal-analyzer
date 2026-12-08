// Formula checks against independent calculations (known values + bisection/simulation, not the closed form).
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const C = require('../src/calc.js');
let pass = 0, fail = 0;
const near = (a, b, tol, label) => { if (Math.abs(a - b) <= tol) pass++; else { fail++; console.log('FAIL', label, a, b); } };
const ok = (c, label) => { if (c) pass++; else { fail++; console.log('FAIL', label); } };

// Independent payment: bisection on a month-by-month balance simulation.
function simPay(P, annualPct, years) {
  const n = Math.round(years * 12), k = annualPct / 1200;
  const endBal = (pmt) => { let b = P; for (let i = 0; i < n; i++) b = b * (1 + k) - pmt; return b; };
  let lo = 0, hi = P; for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (endBal(mid) > 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
// Known published values
near(C.pay(100000, 6, 30), 599.55, 0.01, '100k 6% 30y = 599.55');
near(C.pay(200000, 10, 10), 2643.01, 0.01, '200k 10% 10y = 2643.01');
near(C.pay(10000, 0, 5), 10000 / 60, 1e-9, 'zero-rate loan');
for (const [P, r, y] of [[720000, 10.5, 10], [150000, 7, 7], [90000, 6, 5], [1e6, 12, 25], [5000, 3.25, 2.5]]) near(C.pay(P, r, y), simPay(P, r, y), 0.01, `pay ${P} ${r} ${y} vs simulation`);

const base = Object.fromEntries(C.SPECS.map(s => [s[0], s[2]]));
let m = C.model(base);
// Hand calc, default inputs: bank loan 200,000 at 10% for 10 years
near(m.bank, 200000, 1e-6, 'bank loan'); near(m.monthly, 2643.01, 0.01, 'monthly payment');
near(m.equity, 50000 + 5000 + 10000, 1e-6, 'cash invested = down + closing + working');
near(m.cash, 100000 - 2643.0147 * 12, 0.5, 'annual cash after debt');
near(m.dscr, 100000 / (2643.0147 * 12), 1e-4, 'DSCR');
near(m.cashOnCash, m.cash / 65000 * 100, 1e-6, 'cash on cash'); near(m.priceToEarnings, 2.5, 1e-9, 'P/E');
near(m.margin, 25, 1e-9, 'margin'); near(m.valuation, 300000, 1e-6, 'valuation = earnings x multiple');
near(m.downside, m.cash - 400000 * 0.2, 1e-6, 'stress cash'); near(m.payback, 65000 / m.cash, 1e-9, 'payback');
// amortization
const last = m.amort[m.amort.length - 1]; near(last.balance, 0, 1e-6, 'ending balance zero');
near(m.amort.reduce((s, r) => s + r.principal, 0), 200000, 0.01, 'principal sums to loan');
near(m.amort.reduce((s, r) => s + r.interest, 0), 2643.0147 * 120 - 200000, 0.5, 'total interest');
near(m.amort[0].interest, 200000 * 0.1 / 12 * 12 - 0, 2500, 'year1 interest sanity (~19k)');
// Year-1 interest by simulation
{ let b = 200000, it = 0; const p = simPay(200000, 10, 10); for (let i = 0; i < 12; i++) { const x = b * 0.1 / 12; it += x; b -= p - x; } near(m.amort[0].interest, it, 0.01, 'year1 interest vs simulation'); near(m.amort[0].balance, b, 0.01, 'year1 balance vs simulation'); }
// projection year 1 equals headline cash; growth flows fully into earnings
near(m.projection[0].cash, m.cash, 1e-6, 'projection year 1 == cash');
m = C.model({ ...base, growth: 10 }); near(m.projection[1].revenue, 440000, 1e-6, 'revenue growth yr2'); near(m.projection[1].cash - C.model(base).projection[1].cash, 40000, 1e-6, 'growth flows to earnings');
// Seller note: 500k price, 10% down, 150k seller note @7% 7y, bank 300k @10% 10y
m = C.model({ ...base, price: 500000, revenue: 750000, earnings: 160000, down: 10, seller: 150000, sellerRate: 7, sellerTerm: 7, capex: 5000, closing: 10000, working: 20000 });
near(m.bank, 300000, 1e-6, 'bank after seller note'); near(m.bankPmt, simPay(300000, 10, 10), 0.01, 'bank pmt'); near(m.sellerPmt, simPay(150000, 7, 7), 0.01, 'seller pmt');
near(m.dscr, (160000 - 5000) / ((simPay(300000, 10, 10) + simPay(150000, 7, 7)) * 12), 1e-3, 'DSCR with seller note');
near(m.projection[4].cash, 160000 - 5000 - simPay(300000, 10, 10) * 12 - simPay(150000, 7, 7) * 12, 1, 'year 5 cash includes both loan payments (7y note still active)');
// SBA example: 800k, 10% down, 10.5% 10y
m = C.model({ ...base, price: 800000, revenue: 1500000, earnings: 220000, down: 10, rate: 10.5, term: 10, closing: 25000, working: 40000 });
near(m.monthly, simPay(720000, 10.5, 10), 0.01, 'SBA pmt'); near(m.equity, 80000 + 25000 + 40000, 1e-6, 'SBA equity');
// Offer ceiling: at the ceiling price, cash-on-cash equals the target
for (const t of [15, 20, 30]) {
  const a = { ...base, target: t, seller: 0 }; const c = C.model(a);
  const at = C.model({ ...a, price: c.maxOffer }); near(at.cashOnCash, t, 1e-6, `offer ceiling hits target ${t}%`);
}
{ const a = { ...base, seller: 30000, target: 20 }; const c = C.model(a); const at = C.model({ ...a, price: c.maxOffer }); near(at.cashOnCash, 20, 1e-6, 'offer ceiling with fixed seller note'); }
// Validation
ok(C.model({ ...base, down: 101 }).error, 'down > 100 rejected'); ok(C.model({ ...base, term: 0 }).error, 'zero term rejected');
ok(C.model({ ...base, seller: 999999 }).error, 'seller note > financed rejected'); ok(C.model({ ...base, price: NaN }).error, 'NaN rejected');
ok(C.model({ ...base, price: -5 }).error, 'negative price rejected'); ok(C.model({ ...base, stress: 120 }).error, 'stress > 100 rejected');
ok(!C.model({ ...base, down: 100 }).error, 'all-cash deal ok'); near(C.model({ ...base, down: 100 }).monthly, 0, 1e-9, 'all cash no payment');
ok(Number.isNaN(C.model({ ...base, down: 100 }).dscr), 'DSCR undefined with no debt');
ok(C.model({ ...base, earnings: -1000 }).notes.some(n => /Negative/.test(n)), 'negative cash flag');
console.log(`calc tests: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
