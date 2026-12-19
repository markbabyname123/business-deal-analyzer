/* AppSumo & partner code redemption page — no credit card, no phone number. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('redeem-form')) return;
  var mode = 'signup';
  var signedIn = false;

  function setMode(m) {
    mode = m;
    var isLogin = m === 'login';
    $('rd-tab-signup').setAttribute('aria-pressed', String(!isLogin));
    $('rd-tab-login').setAttribute('aria-pressed', String(isLogin));
    $('rd-name-wrap').hidden = isLogin;
    $('rd-pw').autocomplete = isLogin ? 'current-password' : 'new-password';
    $('rd-pw-hint').hidden = isLogin;
    $('rd-submit').textContent = isLogin ? 'Sign in & unlock Lifetime Pro' : 'Create account & unlock Lifetime Pro';
  }

  $('rd-tab-signup').onclick = function () { setMode('signup'); };
  $('rd-tab-login').onclick = function () { setMode('login'); };

  window.BDA.onAuth(function (u) {
    signedIn = !!u;
    $('rd-auth-fields').hidden = signedIn;
    $('rd-tabs').hidden = signedIn;
    $('rd-signed-in').hidden = !signedIn;
    if (u) {
      $('rd-user-email').textContent = u.email;
      $('rd-submit').textContent = 'Redeem code & unlock Lifetime Pro';
    } else {
      setMode(mode);
    }
  });

  // Pre-fill ?code= if provided
  var qp = new URLSearchParams(location.search).get('code');
  if (qp) $('rd-code').value = qp.trim().toUpperCase();

  $('redeem-form').onsubmit = function (e) {
    e.preventDefault();
    var err = $('rd-err'), ok = $('rd-ok'), btn = $('rd-submit');
    err.textContent = ''; ok.hidden = true;
    var code = $('rd-code').value.trim();
    if (!code) { err.textContent = 'Enter your redemption code.'; return; }
    var body = { code: code };
    if (!signedIn) {
      body.mode = mode;
      body.email = $('rd-email').value.trim();
      body.password = $('rd-pw').value;
      if (mode === 'signup') body.name = $('rd-name').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email)) { err.textContent = 'Enter a valid email address.'; return; }
      if (mode === 'signup' && body.password.length < 8) { err.textContent = 'Password must be at least 8 characters.'; return; }
    }
    btn.disabled = true;
    window.BDA.api('POST', 'redeem', body).then(function () {
      return window.BDA.refresh();
    }).then(function () {
      $('redeem-form').hidden = true;
      ok.hidden = false;
    }).catch(function (x) {
      err.textContent = x.message || 'Could not redeem code.';
    }).then(function () {
      btn.disabled = false;
    });
  };
})();
