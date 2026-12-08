/* Account page: saved deals, compare, rate-alert preference, settings. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('acct-app')) return;
  var C = window.DealCalc, F = window.BDA.fmt, deals = [], picked = {};
  var el = function (t, props, kids) { var e = document.createElement(t); Object.assign(e, props || {}); (kids || []).forEach(function (k) { e.append(k); }); return e; };
  var msg = function (id, t, bad) { var n = $(id); n.textContent = t; n.className = bad ? 'err' : 'muted'; };

  function summary(d) {
    var a = {}; C.SPECS.forEach(function (s) { a[s[0]] = d.values[s[0]] != null ? d.values[s[0]] : s[2]; });
    return C.model(a);
  }
  function renderDeals() {
    var box = $('deal-list'); box.replaceChildren();
    $('deal-count').textContent = deals.length ? '(' + deals.length + ' of 50)' : '';
    if (!deals.length) { box.append(el('p', { className: 'muted', textContent: 'No saved deals yet. Open any calculator, enter your numbers, name the deal and press Save.' })); }
    deals.forEach(function (d) {
      var m = summary(d), pick = el('input', { type: 'checkbox', checked: !!picked[d.id] });
      pick.setAttribute('aria-label', 'Compare ' + d.name);
      pick.onchange = function () { if (pick.checked) picked[d.id] = 1; else delete picked[d.id]; renderCompare(); };
      var card = el('div', { className: 'deal-card' });
      card.append(el('label', { className: 'pick' }, [pick, el('strong', { textContent: ' ' + d.name })]));
      card.append(el('div', { className: 'muted small', textContent: m.error ? 'Inputs need review' : F.money(d.values.price) + ' price · ' + F.money(m.cash) + '/yr cash · DSCR ' + F.ratio(m.dscr) + 'x · ' + F.ratio(m.cashOnCash) + '% cash-on-cash' }));
      var row = el('div', { className: 'row' });
      row.append(el('button', { className: 'btn small', textContent: 'Open in calculator', onclick: function () {
        sessionStorage.setItem('bda_load', JSON.stringify({ values: d.values, url: d.url, basis: d.basis }));
        location.href = d.industry && /^[a-z0-9-]+$/.test(d.industry) ? '/' + d.industry + '/' : '/';
      } }));
      row.append(el('button', { className: 'btn small ghost', textContent: 'Rename', onclick: function () {
        var n = prompt('New name for this deal', d.name); if (n && n.trim()) window.BDA.api('PUT', 'deals/' + d.id, { name: n.trim() }).then(load).catch(function (e) { alert(e.message); });
      } }));
      row.append(el('button', { className: 'btn small ghost', textContent: 'Delete', onclick: function () {
        if (confirm('Delete "' + d.name + '"?')) window.BDA.api('DELETE', 'deals/' + d.id).then(function () { delete picked[d.id]; load(); }).catch(function (e) { alert(e.message); });
      } }));
      card.append(row); box.append(card);
    });
    renderCompare();
  }
  var METRICS = [['Purchase price', function (d, m) { return F.money(d.values.price); }, 'price'], ['Annual revenue', function (d) { return F.money(d.values.revenue); }, null],
    ['Annual cash after debt', function (d, m) { return F.money(m.cash); }, 'cash', 1], ['Monthly debt payment', function (d, m) { return F.money(m.monthly); }, 'monthly', -1],
    ['Cash invested', function (d, m) { return F.money(m.equity); }, 'equity', -1], ['Cash-on-cash return', function (d, m) { return F.ratio(m.cashOnCash) + '%'; }, 'cashOnCash', 1],
    ['Debt coverage (DSCR)', function (d, m) { return F.ratio(m.dscr) + 'x'; }, 'dscr', 1], ['Price / earnings', function (d, m) { return F.ratio(m.priceToEarnings) + 'x'; }, 'priceToEarnings', -1],
    ['Stress cash flow', function (d, m) { return F.money(m.downside); }, 'downside', 1], ['Payback years', function (d, m) { return F.ratio(m.payback); }, 'payback', -1]];
  function renderCompare() {
    var sel = deals.filter(function (d) { return picked[d.id]; }), box = $('compare');
    box.replaceChildren();
    if (sel.length < 2) { box.append(el('p', { className: 'muted', textContent: 'Tick two to four saved deals to compare them side by side.' })); return; }
    if (sel.length > 4) { box.append(el('p', { className: 'err', textContent: 'Compare up to four deals at a time.' })); return; }
    var ms = sel.map(summary), t = el('table', { className: 'cmp' }), head = el('tr'); head.append(el('th', { textContent: 'Metric' }));
    sel.forEach(function (d) { head.append(el('th', { textContent: d.name })); }); t.append(el('thead', {}, [head]));
    var body = el('tbody');
    METRICS.forEach(function (mt) {
      var r = el('tr'); r.append(el('th', { textContent: mt[0], scope: 'row' }));
      var vals = ms.map(function (m) { return m.error ? NaN : (mt[2] === 'price' ? sel[ms.indexOf(m)].values.price : m[mt[2]]); });
      var best = null;
      if (mt[3]) { var ok = vals.filter(isFinite); if (ok.length > 1) best = mt[3] > 0 ? Math.max.apply(null, ok) : Math.min.apply(null, ok); }
      sel.forEach(function (d, i) { var td = el('td', { textContent: ms[i].error ? 'N/A' : mt[1](d, ms[i]) }); if (best !== null && vals[i] === best) { td.className = 'best'; } r.append(td); });
      body.append(r);
    });
    t.append(body); box.append(el('div', { className: 'scroll' }, [t]));
    box.append(el('p', { className: 'muted small', textContent: 'Highlighted cells are the best value in that row (higher is better for cash, return and coverage; lower is better for payment, cash invested, price/earnings and payback). A comparison is arithmetic on your inputs, not a recommendation.' }));
  }
  function load() { return window.BDA.api('GET', 'deals').then(function (j) { deals = j.deals; renderDeals(); }); }

  function renderAlerts() {
    var a = window.BDA.alerts || { rate_alerts: false, threshold_bps: 10 };
    $('al-on').checked = !!a.rate_alerts; $('al-bps').value = String(a.threshold_bps);
  }
  function init(u) {
    $('acct-guest').hidden = !!u; $('acct-main').hidden = !u;
    if (!u) return;
    $('acct-email').textContent = u.email; $('acct-name').value = u.name || '';
    renderAlerts(); load().then(importLocal);
  }
  function importLocal() {
    var loc = window.BDA.localDeals(), box = $('import-box');
    box.hidden = !loc.length; $('import-n').textContent = loc.length;
  }
  $('import-go').onclick = function () {
    var loc = window.BDA.localDeals(), left = [], p = Promise.resolve();
    loc.forEach(function (d, i) { p = p.then(function () { return window.BDA.api('POST', 'deals', { name: d.name || d.url || 'Imported deal ' + (i + 1), url: d.url, basis: d.basis, values: d.values }); }).catch(function () { left.push(d); }); });
    p.then(function () { window.BDA.setLocalDeals(left); return load(); }).then(importLocal);
  };
  $('al-save').onclick = function () {
    window.BDA.api('POST', 'alerts', { rate_alerts: $('al-on').checked, threshold_bps: Number($('al-bps').value) }).then(function (j) {
      window.BDA.alerts = j.alerts; msg('al-msg', j.alerts.rate_alerts ? 'Saved. You are opted in to the free rate-change alert (' + j.alerts.threshold_bps + ' bps). Emails start once alert sending is switched on.' : 'Saved. Rate alerts are off.');
    }).catch(function (e) { msg('al-msg', e.message, 1); });
  };
  $('name-save').onclick = function () { window.BDA.api('PUT', 'account', { name: $('acct-name').value }).then(function () { msg('name-msg', 'Saved.'); }).catch(function (e) { msg('name-msg', e.message, 1); }); };
  $('pw-save').onclick = function () {
    window.BDA.api('POST', 'password', { current: $('pw-cur').value, next: $('pw-new').value }).then(function () { $('pw-cur').value = ''; $('pw-new').value = ''; msg('pw-msg', 'Password changed. Other devices were logged out.'); }).catch(function (e) { msg('pw-msg', e.message, 1); });
  };
  $('del-acct').onclick = function () {
    if (!confirm('Permanently delete your account, saved deals and alert settings? This cannot be undone.')) return;
    window.BDA.api('DELETE', 'account').then(function () { location.href = '/'; }).catch(function (e) { msg('del-msg', e.message, 1); });
  };
  $('csv-all').onclick = function () {
    var rows = [['Name', 'Price', 'Revenue', 'Earnings', 'Annual cash after debt', 'Monthly debt payment', 'DSCR', 'Cash-on-cash %']];
    deals.forEach(function (d) { var m = summary(d); rows.push([d.name, d.values.price, d.values.revenue, d.values.earnings, m.error ? '' : Math.round(m.cash), m.error ? '' : Math.round(m.monthly), m.error ? '' : m.dscr.toFixed(2), m.error ? '' : m.cashOnCash.toFixed(2)]); });
    var q = function (v) { var s = String(v); if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.map(function (r) { return r.map(q).join(','); }).join('\r\n')], { type: 'text/csv' })); a.download = 'saved-deals.csv'; document.body.appendChild(a); a.click(); a.remove();
  };
  window.BDA.onAuth(init);
})();
