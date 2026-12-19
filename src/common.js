/* Shared: API client, header auth state, sign-up / log-in dialog. No third-party scripts. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var listeners = [];
  var BDA = window.BDA = { user: null, alerts: null, branding: null, ready: null, isPro: function () { return !!(BDA.user && (BDA.user.plan === 'pro_monthly' || BDA.user.plan === 'pro_lifetime')); }, onAuth: function (f) { listeners.push(f); if (BDA.loaded) f(BDA.user); } };

  BDA.api = function (method, path, body) {
    var opt = { method: method, credentials: 'same-origin', headers: {} };
    if (body !== undefined) { opt.headers['content-type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return fetch('/api/' + path, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Request failed'); e.status = r.status; throw e; } return j; });
    });
  };
  function setUser(j) {
    BDA.user = j && j.user || null; BDA.alerts = j && j.alerts || null; BDA.branding = j && j.branding || { firm_name: '', contact_line: '', logo_data_url: '' }; BDA.loaded = true;
    var a = $('nav-account'), li = $('nav-login'), su = $('nav-signup'), lo = $('nav-logout');
    if (a) a.hidden = !BDA.user; if (lo) lo.hidden = !BDA.user; if (li) li.hidden = !!BDA.user; if (su) su.hidden = !!BDA.user;
    document.querySelectorAll('[data-guest-only]').forEach(function (e) { e.hidden = !!BDA.user; });
    document.querySelectorAll('[data-user-only]').forEach(function (e) { e.hidden = !BDA.user; });
    listeners.forEach(function (f) { try { f(BDA.user); } catch (e) { } });
  }
  BDA.refresh = function () { return BDA.api('GET', 'me').then(setUser).catch(function () { setUser(null); }); };

  var dlg, mode = 'signup';
  function build() {
    dlg = document.createElement('dialog'); dlg.id = 'auth-dialog'; dlg.setAttribute('aria-labelledby', 'auth-title');
    dlg.innerHTML = '<form method="dialog" id="auth-form" novalidate><h2 id="auth-title"></h2><p class="muted" id="auth-sub"></p>' +
      '<label id="auth-name-l">Name (optional)<input id="auth-name" autocomplete="name" maxlength="80"></label>' +
      '<label>Email<input id="auth-email" type="email" autocomplete="email" required maxlength="200"></label>' +
      '<label>Password<input id="auth-pw" type="password" autocomplete="current-password" minlength="8" required maxlength="200"></label>' +
      '<input id="auth-hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp">' +
      '<p id="auth-err" class="err" role="alert"></p>' +
      '<div class="row"><button type="submit" class="btn" id="auth-go">Create free account</button><button type="button" class="btn ghost" id="auth-cancel">Cancel</button></div>' +
      '<p class="muted small" id="auth-switch"></p></form>';
    document.body.appendChild(dlg);
    $('auth-cancel').onclick = function () { dlg.close(); };
    $('auth-form').addEventListener('submit', submit);
  }
  function render() {
    var s = mode === 'signup';
    $('auth-title').textContent = s ? 'Create your free account' : 'Log in';
    $('auth-sub').textContent = s ? 'Free forever for the analyzer. No credit card. Save and compare deals, and opt in to free Treasury rate alerts.' : 'Welcome back.';
    $('auth-name-l').hidden = !s; $('auth-go').textContent = s ? 'Create free account' : 'Log in';
    $('auth-pw').setAttribute('autocomplete', s ? 'new-password' : 'current-password');
    $('auth-err').textContent = '';
    $('auth-switch').innerHTML = s ? 'Already have an account? <a href="#" id="auth-toggle">Log in</a>' : 'New here? <a href="#" id="auth-toggle">Create a free account</a>';
    $('auth-toggle').onclick = function (e) { e.preventDefault(); mode = s ? 'login' : 'signup'; render(); };
  }
  function submit(e) {
    e.preventDefault();
    var email = $('auth-email').value.trim(), pw = $('auth-pw').value, err = $('auth-err');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { err.textContent = 'Enter a valid email address.'; return; }
    if (mode === 'signup' && pw.length < 8) { err.textContent = 'Password must be at least 8 characters.'; return; }
    var go = $('auth-go'); go.disabled = true;
    var body = { email: email, password: pw };
    if (mode === 'signup') { body.name = $('auth-name').value; body.website = $('auth-hp').value; }
    BDA.api('POST', mode === 'signup' ? 'signup' : 'login', body).then(function () {
      dlg.close(); $('auth-pw').value = ''; return BDA.refresh();
    }).then(function () { if (BDA.afterAuth) { var f = BDA.afterAuth; BDA.afterAuth = null; f(); } }).catch(function (x) { err.textContent = x.message; }).then(function () { go.disabled = false; });
  }
  BDA.openAuth = function (m, after) { if (!dlg) build(); mode = m || 'signup'; BDA.afterAuth = after || null; render(); dlg.showModal(); $('auth-email').focus(); };
  BDA.logout = function () { return BDA.api('POST', 'logout', {}).then(BDA.refresh).then(function () { if (/^\/account\//.test(location.pathname)) location.href = '/'; }); };

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-auth]'); if (t) { e.preventDefault(); BDA.openAuth(t.getAttribute('data-auth')); }
  });
  document.addEventListener('DOMContentLoaded', function () {
    var lo = $('nav-logout'); if (lo) lo.onclick = BDA.logout;
    BDA.refresh();
  });

  BDA.fmt = {
    money: function (x) { return isFinite(x) ? x.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }) : 'N/A'; },
    ratio: function (x) { return isFinite(x) ? x.toFixed(2) : 'N/A'; }
  };
  BDA.localDeals = function () { try { var d = JSON.parse(localStorage.getItem('deals') || '[]'); return Array.isArray(d) ? d : []; } catch (e) { return []; } };
  BDA.setLocalDeals = function (d) { localStorage.setItem('deals', JSON.stringify(d)); };
})();
