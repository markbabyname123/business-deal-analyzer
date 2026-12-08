// Listing import unit tests: links are detected and never read for numbers; listing text (BizBuySell-style and Flippa-style) is parsed;
// bookmark-button fragments (#import=) are decoded. Sample listing texts are written by us (tests/fixtures), not fetched.
import { createRequire } from 'module';
import { readFileSync } from 'fs';
const I = createRequire(import.meta.url)('../src/import.js');
const fx = (n) => readFileSync(new URL('./fixtures/' + n, import.meta.url), 'utf8');
let pass = 0, fail = 0;
const eq = (a, b, label) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', label, JSON.stringify(a), JSON.stringify(b)); } };
const U = 'https://www.bizbuysell.com/business-opportunity/laundromat-for-sale/123456/';
const DANIEL_U = 'https://www.bizbuysell.com/business-opportunity/soda-and-snack-vending-machines-route-port-st-lucie-fl/2558247/';

// ---- links ----
eq(I.classify(U).isUrlOnly, true, 'plain listing url is url-only');
eq(I.classify(DANIEL_U).isUrlOnly, true, 'daniel bizbuysell url is url-only');
eq(I.classify('www.bizbuysell.com/x/1').isUrlOnly, true, 'www url');
eq(I.classify('  ' + U + '  \n').isUrlOnly, true, 'url with whitespace');
eq(I.classify('Asking price $250,000 ' + U).isUrlOnly, false, 'text plus url is not url-only');
eq(I.extract(U), {}, 'no numbers from a url');
eq(I.extract(DANIEL_U), {}, 'no numbers from the 2558247 listing url');
eq(I.extract('https://www.bizbuysell.com/x/?revenue=5&bh=$1,234'), {}, 'no numbers from url query');
eq(I.extract('https://www.bizbuysell.com/laundromat-cash-flow-150000/2400115/'), {}, 'no numbers from url slug');
eq(I.extract('Asking price $250,000 https://x.com/?revenue=9'), { price: 250000 }, 'url ignored, text used');

// ---- original label formats ----
eq(I.extract('Asking Price: $250k\nGross Sales: $400,000\nSDE: $110,000'), { price: 250000, revenue: 400000, earnings: 110000 }, 'labels, k suffix, next fields');
eq(I.extract('Asking Price:\n$250,000'), { price: 250000 }, 'amount on next line');
eq(I.extract('Asking Price: $1.2M'), { price: 1200000 }, 'M suffix');
eq(I.extract('Cash Flow: $98,500\nAnnual Revenue $410K'), { revenue: 410000, earnings: 98500 }, 'cash flow / annual revenue');
eq(I.extract('Price: 300000\nRevenue: 500000\nEBITDA: 90,000'), { price: 300000, revenue: 500000, earnings: 90000, ebitda: 90000 }, 'colon separators without $');
eq(I.extract('Our revenue grew last year. Sales 3 stores'), {}, 'no false positives from prose');
eq(I.extract(''), {}, 'empty');

// ---- BizBuySell-style copied page text ----
eq(I.extract(fx('bizbuysell_inline_labels.txt')), { price: 85000, revenue: 96000, earnings: 32500, ffe: 40000, inventory: 3000, rent: 1200, established: 2015, employees: 1 },
  'bizbuysell: inline labels, Not Disclosed EBITDA, FF&E, inventory, established, employees');
eq(I.extract(fx('bizbuysell_stacked_labels.txt')), { price: 250000, revenue: 310000, earnings: 98000, ebitda: 90000, established: 2008, employees: 3 },
  'bizbuysell: label on one line, amount on the next; FF&E included; inventory N/A');
eq(I.extract(fx('bizbuysell_grid_labels.txt')), { price: 250000, revenue: 310000, earnings: 98000, ebitda: 90000 },
  'bizbuysell: two-column grid copied as labels then amounts, paired in order');
eq(I.extract('Asking Price: $85,000   Cash Flow (SDE): $32,500   Gross Revenue: $96,000   EBITDA: $30,000\nFF&E: $40,000   Inventory: Included   Year Established: 2015   Employees: 1 Full Time'),
  { price: 85000, revenue: 96000, earnings: 32500, ebitda: 30000, ffe: 40000, established: 2015, employees: 1 }, 'bizbuysell: several pairs on one line, Cash Flow (SDE) preferred over EBITDA');
eq(I.extract('Asking Price: $799,000\nEBITDA: $210,000\nCash Flow: $240,000\nGross Revenue: $1,500,000'),
  { price: 799000, revenue: 1500000, earnings: 240000, ebitda: 210000 }, 'cash flow preferred over EBITDA even when EBITDA comes first');
eq(I.extract('Asking Price\n\n$325,000\n\nCash Flow\n\n$110,000\n\nGross Revenue\n\n$480,000'), { price: 325000, revenue: 480000, earnings: 110000 }, 'blank lines between label and amount');
eq(I.extract('Asking Price: $325,000\nDown Payment: $65,000\nGross Revenue: $480,000\nCash Flow: $110,000'), { price: 325000, revenue: 480000, earnings: 110000 }, 'down payment is not a price');
eq(I.extract('Asking Price: $450,000\nCash Flow: Not Disclosed\nGross Revenue: $1,200,000\nEBITDA: $150,000\nInventory: Included in asking price\nFF&E: $75,000'),
  { price: 450000, revenue: 1200000, earnings: 150000, ebitda: 150000, ffe: 75000 }, '"Included in asking price" is not read as a price label');

// ---- Flippa-style ----
eq(I.extract(fx('flippa_stacked_usd.txt')), { price: 24000, revenue: 19800, earnings: 14400, multiple: 1.7 }, 'flippa: USD $ amounts on next line; monthly x12; profit multiple not revenue multiple');
eq(I.extract(fx('flippa_inline_usd.txt')), { price: 24000, revenue: 19800, earnings: 14400, multiple: 1.7 }, 'flippa: inline USD $ amounts');
eq(I.extract('Revenue Multiple\n1.2x\nProfit Multiple\n2.1x\nAsking Price\n$60,000'), { price: 60000, multiple: 2.1 }, 'profit multiple chosen over revenue multiple');
eq(I.extract('Asking Price: $1,200,000\nMonthly Cash Flow: $9,000\nAnnual Revenue: $2.4M'), { price: 1200000, revenue: 2400000, earnings: 108000 }, 'monthly cash flow annualized');
const d = I.extractDetailed(fx('flippa_stacked_usd.txt'));
eq(d.notes.length, 2, 'flippa: notes explain both monthly-to-annual conversions');
eq(I.extractDetailed('Asking price\n$24,000\nAverage monthly revenue\n$1,650\nAnnual revenue\n$19,800').notes, [], 'no monthly note when an annual figure is used');

// ---- bookmark-button fragment ----
const txt = fx('bizbuysell_inline_labels.txt');
const h = '#import=' + encodeURIComponent(txt) + '&src=' + encodeURIComponent(DANIEL_U);
const got = I.parseImportHash(h);
eq(got && got.text === txt, true, 'fragment round trip keeps listing text');
eq(got && got.src === DANIEL_U, true, 'fragment carries listing url');
eq(I.parseImportHash('#calculator'), null, 'plain anchor is not an import');
eq(I.parseImportHash('#import=x&src=javascript%3Aalert(1)').src, '', 'non-http src ignored');
const bm = I.bookmarkletSource('https://business-deal-analyzer.pages.dev/');
let syntaxOk = true; try { new Function(bm.replace(/^javascript:/, '')); } catch (e) { syntaxOk = false; }
eq(syntaxOk, true, 'bookmarklet is valid javascript');
eq(/^javascript:\(function\(\)/.test(bm), true, 'bookmarklet starts with javascript:');
eq(/fetch\(|XMLHttpRequest|sendBeacon|importScripts|<script/.test(bm), false, 'bookmarklet makes no network requests');
eq(bm.includes('"https://business-deal-analyzer.pages.dev/"'), true, 'bookmarklet targets the analyzer');
eq(bm.includes('document.body.innerText'), true, 'bookmarklet reads visible text');
eq(new RegExp('t\\.length>' + I.IMPORT_MAX_CHARS).test(bm) && I.IMPORT_MAX_CHARS <= 50000, true, 'bookmarklet caps text length');

// ---- Text-paste robustness matrix: realistic BizBuySell- and Flippa-style wording, K/M suffixes, monthly vs annual, prose ----
const cases = [
 ['Asking Price: $1.2M', {price:1200000}],
 ['Asking Price: 1,200,000', {price:1200000}],
 ['Asking Price: $450K', {price:450000}],
 ['Asking Price: USD $1,200,000', {price:1200000}],
 ['Asking Price: USD 1,200,000', {price:1200000}],
 ['Asking Price - $85,000', {price:85000}],
 ["Seller's Discretionary Earnings (SDE): $110,000", {earnings:110000}],
 ["SDE (Seller's Discretionary Earnings): $110,000", {earnings:110000}],
 ['Cash Flow*: $98,000', {earnings:98000}],
 ['Cash flow of $98,000 on revenue of $410,000', {earnings:98000, revenue:410000}],
 ['TTM Revenue: $1.1M\nTTM Profit: $240K', {revenue:1100000, earnings:240000}],
 ['Monthly Profit: $3,200\nMonthly Revenue: $9,100', {earnings:38400, revenue:109200}],
 ['Avg. Monthly Net Profit $3,200', {earnings:38400}],
 ['Rent: $2,500 / month', {rent:2500, rentPeriod:'monthly'}],
 ['Annual Rent: $30,000', {rent:30000, rentPeriod:'annual'}],
 ['Monthly Rent: $2,500', {rent:2500, rentPeriod:'monthly'}],
 ['Lease Expiration: 2029', {}],
 ['Year Established: 1998', {established:1998}],
 ['Est. 1998', {established:1998}],
 ['Established: 1998\nEmployees: 12 (5 full-time)', {established:1998, employees:12}],
 ['Number of Employees: 12', {employees:12}],
 ['EBITDA: $90,000\nGross Revenue: $400,000\nAsking Price: $300,000', {price:300000, revenue:400000, earnings:90000, ebitda:90000}],
 ['Browse 12,345 businesses for sale. Call 1-800-555-0100 now.', {}],
 ['Gross Revenue: $410,000 | Cash Flow: $98,500 | Asking Price: $325,000', {revenue:410000, earnings:98500, price:325000}],
 ['Asking Price\t$325,000\nCash Flow\t$98,500', {price:325000, earnings:98500}],
 ['Price: $325,000\nSales: $410,000\nNet Income: $98,500', {price:325000, revenue:410000, earnings:98500}],
 ['Asking Price: $325,000   Cash Flow: $98,500\nGross Revenue: $410,000   EBITDA: $95,000', {price:325000, earnings:98500, revenue:410000, ebitda:95000}],
 ['Asking Price: $1,200,000 (Negotiable)\nInventory: $45,000 (included)', {price:1200000, inventory:45000}],
 ['Asking price $2.5 million. Gross sales $3.1 million. SDE $640 thousand.', {price:2500000, revenue:3100000, earnings:640000}],
 ['Asking Price: $85,000\nCash Flow: $32,500\nFF&E: $40,000\nInventory: $3,000 (included in asking price)', {price:85000, earnings:32500, ffe:40000, inventory:3000}],
 ['Gross Revenue: $1,420,000\nFurniture, Fixtures & Equipment: $650,000', {revenue:1420000, ffe:650000}],
];
for (const [t, e] of cases) {
  const g = I.extract(t), d = I.extractDetailed(t), got = { ...g }; if (d.rentPeriod) got.rentPeriod = d.rentPeriod;
  eq(Object.keys(got).sort().map(k => [k, got[k]]), Object.keys(e).sort().map(k => [k, e[k]]), 'matrix: ' + t.replace(/\n/g, ' / ').slice(0, 60));
}
eq(I.extractDetailed('EBITDA: $90,000\nAsking Price: $300,000').basis, 'EBITDA', 'EBITDA-only listing switches the earnings basis to EBITDA');
eq(I.extractDetailed('EBITDA: $90,000\nCash Flow: $110,000').basis, undefined, 'cash flow present keeps the SDE basis');
// ---- OCR clean-up (misread dollar signs and digit separators) ----
eq(I.extract(I.normalizeOcr('Asking Price: S85,000\nCash Flow: $32, 500\nGross Revenue: $96.000')), { price: 85000, revenue: 96000, earnings: 32500 }, 'ocr: S for $, space after comma, dot as thousands separator');
eq(I.normalizeOcr('Employees: 1\nSales S1'), 'Employees: 1\nSales S1', 'ocr: leaves small numbers alone');
console.log(`import tests: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
