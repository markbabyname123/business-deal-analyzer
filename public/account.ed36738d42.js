/* Account page: saved deals, compare, Pro advanced reports, weighted comparison scorecard, broker-branded exports, alerts, settings. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('acct-app')) return;
  var C = window.DealCalc, F = window.BDA.fmt, deals = [], picked = {};
  var el = function (t, props, kids) { var e = document.createElement(t); Object.assign(e, props || {}); (kids || []).forEach(function (k) { e.append(k); }); return e; };
  var msg = function (id, t, bad) { var n = $(id); if (!n) return; n.textContent = t; n.className = bad ? 'err' : 'muted'; };
  var isPro = function () { return window.BDA.isPro(); };
  var branding = function () { return window.BDA.branding || { firm_name: '', contact_line: '', logo_data_url: '' }; };

  function summary(d) {
    var a = {}; C.SPECS.forEach(function (s) { a[s[0]] = d.values[s[0]] != null ? d.values[s[0]] : s[2]; });
    return C.model(a);
  }
  function modelWithStress(d, stressPct) {
    var a = {}; C.SPECS.forEach(function (s) { a[s[0]] = d.values[s[0]] != null ? d.values[s[0]] : s[2]; });
    a.stress = stressPct;
    return C.model(a);
  }
  function dealScore(m) {
    if (!m || m.error) return 0;
    var s = 0;
    // DSCR (30 pts): 1.25x = 15, 2.0x+ = 30
    s += Math.max(0, Math.min(30, (m.dscr - 0.8) / 1.2 * 30));
    // Cash-on-cash (25 pts): 0% = 0, 40%+ = 25
    s += Math.max(0, Math.min(25, (m.cashOnCash / 40) * 25));
    // Payback (20 pts): <=2y = 20, 7y+ = 0
    s += isFinite(m.payback) && m.payback > 0 ? Math.max(0, Math.min(20, (7 - m.payback) / 5 * 20)) : 0;
    // Price / earnings (15 pts): <=2.5x = 15, 6x+ = 0
    s += isFinite(m.priceToEarnings) && m.priceToEarnings > 0 ? Math.max(0, Math.min(15, (6 - m.priceToEarnings) / 3.5 * 15)) : 0;
    // Stress resilience (10 pts): positive downside = 10
    s += m.downside > 0 ? 10 : (m.downside > -15000 ? 4 : 0);
    return Math.round(s);
  }
  function riskFlags(d, m) {
    var flags = [];
    if (m.dscr < 1.25) flags.push('DSCR (' + F.ratio(m.dscr) + 'x) is below typical SBA 7(a) 1.25x minimum coverage.');
    if (m.downside < 0) flags.push('Negative cash flow (' + F.money(m.downside) + '/yr) under ' + d.values.stress + '% revenue stress.');
    if (m.priceToEarnings > 4.5) flags.push('Asking multiple (' + F.ratio(m.priceToEarnings) + 'x earnings) is elevated for a small-business acquisition.');
    if (m.payback > 5 || !isFinite(m.payback)) flags.push('Equity payback exceeds 5 years.');
    if (!flags.length) flags.push('No major structural underwriting red flags on entered numbers. Always verify financials in due diligence.');
    return flags;
  }

  function renderBrandHeader(container) {
    var b = branding();
    if (!b.firm_name && !b.contact_line && !b.logo_data_url) return;
    var hdr = el('div', { className: 'brand-banner' });
    if (b.logo_data_url) {
      var img = el('img', { src: b.logo_data_url, alt: b.firm_name || 'Broker logo', className: 'brand-logo' });
      hdr.append(img);
    }
    var txt = el('div');
    if (b.firm_name) txt.append(el('strong', { textContent: b.firm_name }));
    if (b.contact_line) txt.append(el('div', { className: 'muted small', textContent: b.contact_line }));
    hdr.append(txt);
    container.append(hdr);
  }

  function openReport(d) {
    var box = $('pro-report-body'), dlg = $('pro-report-dialog');
    if (!box || !dlg) return;
    box.replaceChildren();
    if (!isPro()) {
      box.append(el('h2', { textContent: 'Advanced Underwriting Report (Pro)' }));
      box.append(el('p', { textContent: 'Unlock full executive valuation & SBA stress-test reports, risk flags, and broker-branded PDF/CSV exports with Business Deal Analyzer Pro.' }));
      var row = el('div', { className: 'row' });
      row.append(el('a', { className: 'btn', href: '/api/checkout?plan=lifetime', textContent: 'Get Lifetime Pro — $49' }));
      row.append(el('a', { className: 'btn ghost', href: '/pricing/', textContent: 'Compare plans' }));
      row.append(el('a', { className: 'btn ghost', href: '/redeem/', textContent: 'Redeem AppSumo code' }));
      box.append(row);
      dlg.showModal();
      return;
    }
    var m = summary(d), s10 = modelWithStress(d, 10), s20 = modelWithStress(d, 20), s30 = modelWithStress(d, 30);
    var score = dealScore(m);
    renderBrandHeader(box);
    box.append(el('h2', { textContent: 'Executive Deal Report: ' + d.name }));
    box.append(el('p', { className: 'muted small', textContent: 'Generated ' + new Date().toLocaleDateString('en-US') + ' · Basis: ' + (d.basis || 'SDE') + ' · Composite Score: ' + score + '/100' }));

    var kpis = el('table', { className: 'cmp' });
    var kb = el('tbody');
    [
      ['Purchase price', F.money(d.values.price), 'Total cash invested', F.money(m.equity)],
      ['Annual revenue', F.money(d.values.revenue), 'Adjusted earnings', F.money(m.adjEarnings)],
      ['Annual cash after debt', F.money(m.cash), 'Monthly debt service', F.money(m.monthly)],
      ['Debt coverage (DSCR)', F.ratio(m.dscr) + 'x', 'SBA 1.25x coverage check', m.dscr >= 1.25 ? 'PASS (+' + F.ratio(m.dscr - 1.25) + 'x cushion)' : 'BELOW 1.25x'],
      ['Cash-on-cash return', F.ratio(m.cashOnCash) + '%', 'Equity payback', F.ratio(m.payback) + ' yrs'],
      ['Price / earnings multiple', F.ratio(m.priceToEarnings) + 'x', 'Target-return offer ceiling', F.money(m.ceiling)]
    ].forEach(function (row) {
      var tr = el('tr');
      tr.append(el('th', { textContent: row[0] }), el('td', { textContent: row[1] }), el('th', { textContent: row[2] }), el('td', { textContent: row[3] }));
      kb.append(tr);
    });
    kpis.append(kb);
    box.append(kpis);

    box.append(el('h3', { textContent: 'Downside Sensitivity & Stress Scenarios' }));
    var st = el('table', { className: 'cmp' });
    var sh = el('tr'); ['Scenario', 'Stress Cash Flow / Yr', 'Status'].forEach(function (h) { sh.append(el('th', { textContent: h })); });
    st.append(el('thead', {}, [sh]));
    var sb = el('tbody');
    [['Base case (0% drop)', m.cash], ['Mild stress (-10%)', s10.downside], ['Moderate stress (-20%)', s20.downside], ['Severe stress (-30%)', s30.downside]].forEach(function (sc) {
      var tr = el('tr');
      tr.append(el('th', { textContent: sc[0] }), el('td', { textContent: F.money(sc[1]) }), el('td', { textContent: sc[1] >= 0 ? 'Cash-flow positive' : 'Shortfall' }));
      sb.append(tr);
    });
    st.append(sb);
    box.append(st);

    box.append(el('h3', { textContent: 'Underwriting Risk Flags' }));
    var ul = el('ul');
    riskFlags(d, m).forEach(function (fl) { ul.append(el('li', { textContent: fl })); });
    box.append(ul);

    var b = branding();
    if (b.firm_name || b.contact_line) {
      box.append(el('p', { className: 'muted small report-footer', textContent: [b.firm_name, b.contact_line].filter(Boolean).join(' · ') + ' — Educational underwriting estimate; verify all figures independently.' }));
    }
    var actions = el('div', { className: 'row no-print' });
    actions.append(el('button', { type: 'button', className: 'btn', textContent: 'Print / Save Branded PDF', onclick: function () { window.print(); } }));
    actions.append(el('button', { type: 'button', className: 'btn ghost', textContent: 'Close', onclick: function () { dlg.close(); } }));
    box.append(actions);
    dlg.showModal();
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
      row.append(el('button', { className: 'btn small ghost', textContent: isPro() ? 'Executive Report (PDF)' : 'Executive Report (Pro)', onclick: function () { openReport(d); } }));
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
    if (isPro()) {
      var scores = ms.map(dealScore), maxS = Math.max.apply(null, scores);
      var sr = el('tr'); sr.append(el('th', { textContent: 'Weighted Pro Deal Score (0–100)', scope: 'row' }));
      scores.forEach(function (sc) { var td = el('td', { textContent: sc + ' / 100' + (sc === maxS ? ' ★ Top Ranked' : '') }); if (sc === maxS) td.className = 'best'; sr.append(td); });
      body.append(sr);
      var sb = el('tr'); sb.append(el('th', { textContent: 'SBA 1.25x DSCR Check', scope: 'row' }));
      ms.forEach(function (m) { sb.append(el('td', { textContent: m.error ? 'N/A' : (m.dscr >= 1.25 ? 'PASS' : 'BELOW 1.25x') })); });
      body.append(sb);
    }
    t.append(body); box.append(el('div', { className: 'scroll' }, [t]));
    box.append(el('p', { className: 'muted small', textContent: 'Highlighted cells are the best value in that row. A comparison is arithmetic on your inputs, not a recommendation.' }));
    if (isPro()) {
      var crow = el('div', { className: 'row no-print' });
      crow.append(el('button', { type: 'button', className: 'btn small', textContent: 'Print Branded Comparison PDF', onclick: function () { window.print(); } }));
      box.append(crow);
    } else {
      var lock = el('div', { className: 'callout small' });
      lock.append('Want weighted deal scoring, SBA coverage checks, and broker-branded PDF/CSV exports? ');
      lock.append(el('a', { href: '/pricing/', textContent: 'Upgrade to Pro Lifetime ($49)' }));
      lock.append(' or ');
      lock.append(el('a', { href: '/redeem/', textContent: 'redeem a code' }));
      lock.append('.');
      box.append(lock);
    }
  }
  function load() { return window.BDA.api('GET', 'deals').then(function (j) { deals = j.deals; renderDeals(); }); }

  function renderPlan(u) {
    var badge = $('acct-plan-badge'), upg = $('acct-upgrade-banner'), brBox = $('branding-pro-fields'), brLock = $('branding-lock');
    var label = u.plan === 'pro_lifetime' ? 'Pro Lifetime' : (u.plan === 'pro_monthly' ? 'Pro Monthly' : 'Free');
    if (badge) { badge.textContent = label; badge.className = 'plan-badge ' + (isPro() ? 'pro' : 'free'); }
    if (upg) upg.hidden = isPro();
    if (brBox) brBox.hidden = !isPro();
    if (brLock) brLock.hidden = isPro();
    var b = branding();
    if ($('br-firm')) $('br-firm').value = b.firm_name || '';
    if ($('br-contact')) $('br-contact').value = b.contact_line || '';
    if ($('br-preview')) {
      $('br-preview').hidden = !b.logo_data_url;
      if (b.logo_data_url) $('br-preview').src = b.logo_data_url;
    }
  }
  function renderAlerts() {
    var a = window.BDA.alerts || { rate_alerts: false, threshold_bps: 10 };
    $('al-on').checked = !!a.rate_alerts; $('al-bps').value = String(a.threshold_bps);
  }
  function init(u) {
    $('acct-guest').hidden = !!u; $('acct-main').hidden = !u;
    if (!u) return;
    $('acct-email').textContent = u.email; $('acct-name').value = u.name || '';
    renderPlan(u); renderAlerts(); load().then(importLocal);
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
      window.BDA.alerts = j.alerts; msg('al-msg', j.alerts.rate_alerts ? 'Saved. You are opted in to the free rate-change alert (' + j.alerts.threshold_bps + ' bps).' : 'Saved. Rate alerts are off.');
    }).catch(function (e) { msg('al-msg', e.message, 1); });
  };
  var pendingLogo = null;
  if ($('br-logo')) {
    $('br-logo').onchange = function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      if (f.size > 110000) { msg('br-msg', 'Please choose an image under 110 KB.', 1); return; }
      var r = new FileReader();
      r.onload = function () {
        pendingLogo = String(r.result || '');
        if ($('br-preview')) { $('br-preview').src = pendingLogo; $('br-preview').hidden = false; }
      };
      r.readAsDataURL(f);
    };
  }
  if ($('br-clear-logo')) {
    $('br-clear-logo').onclick = function () {
      pendingLogo = '';
      if ($('br-preview')) $('br-preview').hidden = true;
    };
  }
  if ($('br-save')) {
    $('br-save').onclick = function () {
      var b = branding();
      var logo = pendingLogo !== null ? pendingLogo : (b.logo_data_url || '');
      window.BDA.api('PUT', 'branding', { firm_name: $('br-firm').value, contact_line: $('br-contact').value, logo_data_url: logo }).then(function (j) {
        window.BDA.branding = j.branding; pendingLogo = null; msg('br-msg', 'Broker branding saved. Included on all PDF & CSV exports.');
      }).catch(function (e) { msg('br-msg', e.message, 1); });
    };
  }
  $('name-save').onclick = function () { window.BDA.api('PUT', 'account', { name: $('acct-name').value }).then(function () { msg('name-msg', 'Saved.'); }).catch(function (e) { msg('name-msg', e.message, 1); }); };
  $('pw-save').onclick = function () {
    window.BDA.api('POST', 'password', { current: $('pw-cur').value, next: $('pw-new').value }).then(function () { $('pw-cur').value = ''; $('pw-new').value = ''; msg('pw-msg', 'Password changed. Other devices were logged out.'); }).catch(function (e) { msg('pw-msg', e.message, 1); });
  };
  $('del-acct').onclick = function () {
    if (!confirm('Permanently delete your account, saved deals and alert settings? This cannot be undone.')) return;
    window.BDA.api('DELETE', 'account').then(function () { location.href = '/'; }).catch(function (e) { msg('del-msg', e.message, 1); });
  };
  $('csv-all').onclick = function () {
    var rows = [];
    var b = branding();
    if (isPro() && (b.firm_name || b.contact_line)) {
      rows.push(['Prepared by', b.firm_name || '', b.contact_line || '']);
      rows.push([]);
    }
    rows.push(['Name', 'Price', 'Revenue', 'Earnings', 'Annual cash after debt', 'Monthly debt payment', 'DSCR', 'Cash-on-cash %', 'Payback yrs'].concat(isPro() ? ['Pro Deal Score (0-100)', 'SBA 1.25x Check'] : []));
    deals.forEach(function (d) {
      var m = summary(d);
      var baseRow = [d.name, d.values.price, d.values.revenue, d.values.earnings, m.error ? '' : Math.round(m.cash), m.error ? '' : Math.round(m.monthly), m.error ? '' : m.dscr.toFixed(2), m.error ? '' : m.cashOnCash.toFixed(2), m.error ? '' : m.payback.toFixed(2)];
      if (isPro()) baseRow.push(m.error ? '' : dealScore(m), m.error ? '' : (m.dscr >= 1.25 ? 'PASS' : 'BELOW 1.25x'));
      rows.push(baseRow);
    });
    var q = function (v) { var s = String(v); if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.map(function (r) { return r.map(q).join(','); }).join('\r\n')], { type: 'text/csv' })); a.download = (isPro() && b.firm_name ? b.firm_name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' : '') + 'saved-deals.csv'; document.body.appendChild(a); a.click(); a.remove();
  };
  window.BDA.onAuth(init);
})();
