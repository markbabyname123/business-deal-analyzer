// Free account API for Business Deal Analyzer. Cloudflare Pages Function + D1. No paid services.
// Same-origin cookie sessions (HttpOnly, Secure, SameSite=Lax). Passwords: PBKDF2-SHA256 (100k iterations, Workers max).
const enc = new TextEncoder();
const DAY = 86400;
const SESSION_DAYS = 30;
const MAX_DEALS = 50;
const VAL_KEYS = ['price','revenue','earnings','down','rate','term','seller','sellerRate','sellerTerm','closing','working','salary','capex','growth','stress','multiple','target'];
const BASES = ['SDE / owner benefit', 'EBITDA', 'Net operating cash flow'];

const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }
});
const now = () => Math.floor(Date.now() / 1000);
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');

async function hashPw(pw, saltB64) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(saltB64), iterations: 100000 }, key, 256);
  return b64(bits);
}
async function sha256Hex(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
function safeEq(a, b) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

function cookie(req, name) {
  const m = (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(name + '='));
  return m ? m.slice(name.length + 1) : '';
}
function sessionCookie(token, maxAge, secure) {
  return `bda_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
async function rateLimit(db, key, limit, windowSec) {
  const win = Math.floor(now() / windowSec);
  await db.prepare('INSERT INTO rate_limits (k, win, n) VALUES (?, ?, 1) ON CONFLICT(k, win) DO UPDATE SET n = n + 1').bind(key, win).run();
  const row = await db.prepare('SELECT n FROM rate_limits WHERE k = ? AND win = ?').bind(key, win).first();
  if (Math.random() < 0.02) await db.prepare('DELETE FROM rate_limits WHERE win < ?').bind(win - 2).run().catch(() => {});
  return (row ? row.n : 1) <= limit;
}
function cleanEmail(e) { return String(e || '').trim().toLowerCase(); }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function currentUser(req, db) {
  const t = cookie(req, 'bda_session');
  if (!t || t.length < 20) return null;
  const h = await sha256Hex(t);
  const row = await db.prepare('SELECT u.id, u.email, u.name, u.plan, u.created_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?').bind(h, now()).first();
  return row || null;
}
async function startSession(db, userId, secure) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const token = hex(raw);
  await db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256Hex(token), userId, now(), now() + SESSION_DAYS * DAY).run();
  return sessionCookie(token, SESSION_DAYS * DAY, secure);
}

function cleanVals(v) {
  if (!v || typeof v !== 'object') return null;
  const out = {};
  for (const k of VAL_KEYS) {
    const n = Number(v[k]);
    if (!Number.isFinite(n) || Math.abs(n) > 1e12) return null;
    out[k] = n;
  }
  return out;
}
function dealOut(r) {
  return { id: r.id, name: r.name, industry: r.industry, url: r.url, basis: r.basis, notes: r.notes, values: JSON.parse(r.vals), created_at: r.created_at, updated_at: r.updated_at };
}
function cleanDeal(b) {
  const name = String((b && b.name) || '').trim().slice(0, 100);
  if (!name) return { error: 'Give the deal a name.' };
  const values = cleanVals(b.values);
  if (!values) return { error: 'Deal numbers are invalid.' };
  let url = String(b.url || '').trim().slice(0, 500);
  if (url && !/^https?:\/\//i.test(url)) url = '';
  const basis = BASES.includes(b.basis) ? b.basis : BASES[0];
  const industry = String(b.industry || '').replace(/[^a-z0-9-]/g, '').slice(0, 40);
  const notes = String(b.notes || '').slice(0, 2000);
  return { name, values, url, basis, industry, notes };
}

export async function handle(request, env) {
  const db = env.DB;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const method = request.method;
  const secure = url.protocol === 'https:';
  if (!db) return json({ error: 'Service not configured.' }, 503);

  if (method === 'POST' || method === 'PUT' || method === 'DELETE') {
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return json({ error: 'Bad origin.' }, 403);
    if (!(request.headers.get('content-type') || '').includes('application/json') && method !== 'DELETE') return json({ error: 'JSON required.' }, 415);
  }
  let body = {};
  if (method === 'POST' || method === 'PUT') {
    try { const t = await request.text(); if (t.length > 20000) return json({ error: 'Too large.' }, 413); body = t ? JSON.parse(t) : {}; } catch { return json({ error: 'Bad JSON.' }, 400); }
  }
  const ip = request.headers.get('cf-connecting-ip') || 'local';

  try {
    if (path === 'health' && method === 'GET') return json({ ok: true });

    if (path === 'signup' && method === 'POST') {
      if (!(await rateLimit(db, 'su:' + ip, 10, 3600))) return json({ error: 'Too many sign-ups from this network. Try again later.' }, 429);
      if (body.website) return json({ ok: true }); // honeypot
      const email = cleanEmail(body.email), pw = String(body.password || '');
      if (!EMAIL_RE.test(email) || email.length > 200) return json({ error: 'Enter a valid email address.' }, 400);
      if (pw.length < 8 || pw.length > 200) return json({ error: 'Password must be at least 8 characters.' }, 400);
      const exists = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
      if (exists) return json({ error: 'An account with this email already exists. Log in instead.' }, 409);
      const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
      const name = String(body.name || '').trim().slice(0, 80);
      const r = await db.prepare('INSERT INTO users (email, name, pw_hash, pw_salt, created_at) VALUES (?, ?, ?, ?, ?)').bind(email, name, await hashPw(pw, salt), salt, now()).run();
      const id = r.meta.last_row_id;
      const c = await startSession(db, id, secure);
      return json({ user: { email, name, plan: 'free' } }, 201, { 'set-cookie': c });
    }

    if (path === 'login' && method === 'POST') {
      const email = cleanEmail(body.email), pw = String(body.password || '');
      if (!(await rateLimit(db, 'li:' + ip, 30, 900)) || !(await rateLimit(db, 'le:' + email, 10, 900))) return json({ error: 'Too many attempts. Try again in a few minutes.' }, 429);
      const u = await db.prepare('SELECT id, email, name, plan, pw_hash, pw_salt FROM users WHERE email = ?').bind(email).first();
      const bad = json({ error: 'Email or password is incorrect.' }, 401);
      if (!u) { await hashPw(pw, b64(new Uint8Array(16))); return bad; }
      if (!safeEq(await hashPw(pw, u.pw_salt), u.pw_hash)) return bad;
      const c = await startSession(db, u.id, secure);
      return json({ user: { email: u.email, name: u.name, plan: u.plan } }, 200, { 'set-cookie': c });
    }

    if (path === 'logout' && method === 'POST') {
      const t = cookie(request, 'bda_session');
      if (t) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(t)).run();
      return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0, secure) });
    }

    const user = await currentUser(request, db);

    if (path === 'me' && method === 'GET') {
      if (!user) return json({ user: null });
      const a = await db.prepare('SELECT rate_alerts, threshold_bps FROM alert_prefs WHERE user_id = ?').bind(user.id).first();
      return json({ user: { email: user.email, name: user.name, plan: user.plan }, alerts: { rate_alerts: !!(a && a.rate_alerts), threshold_bps: a ? a.threshold_bps : 10 } });
    }
    if (!user) return json({ error: 'Log in to continue.' }, 401);

    if (path === 'deals' && method === 'GET') {
      const rs = await db.prepare('SELECT * FROM deals WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 100').bind(user.id).all();
      return json({ deals: rs.results.map(dealOut), max: MAX_DEALS });
    }
    if (path === 'deals' && method === 'POST') {
      const d = cleanDeal(body);
      if (d.error) return json({ error: d.error }, 400);
      const c = await db.prepare('SELECT COUNT(*) AS n FROM deals WHERE user_id = ?').bind(user.id).first();
      if (c.n >= MAX_DEALS) return json({ error: `You can keep up to ${MAX_DEALS} saved deals. Delete one to add another.` }, 409);
      const t = now();
      const r = await db.prepare('INSERT INTO deals (user_id, name, industry, url, basis, vals, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(user.id, d.name, d.industry, d.url, d.basis, JSON.stringify(d.values), d.notes, t, t).run();
      const row = await db.prepare('SELECT * FROM deals WHERE id = ?').bind(r.meta.last_row_id).first();
      return json({ deal: dealOut(row) }, 201);
    }
    const m = /^deals\/(\d+)$/.exec(path);
    if (m) {
      const id = Number(m[1]);
      const row = await db.prepare('SELECT * FROM deals WHERE id = ? AND user_id = ?').bind(id, user.id).first();
      if (!row) return json({ error: 'Deal not found.' }, 404);
      if (method === 'GET') return json({ deal: dealOut(row) });
      if (method === 'DELETE') { await db.prepare('DELETE FROM deals WHERE id = ? AND user_id = ?').bind(id, user.id).run(); return json({ ok: true }); }
      if (method === 'PUT') {
        const d = cleanDeal({ ...dealOut(row), ...body, values: body.values || JSON.parse(row.vals) });
        if (d.error) return json({ error: d.error }, 400);
        await db.prepare('UPDATE deals SET name=?, industry=?, url=?, basis=?, vals=?, notes=?, updated_at=? WHERE id=? AND user_id=?').bind(d.name, d.industry, d.url, d.basis, JSON.stringify(d.values), d.notes, now(), id, user.id).run();
        const r2 = await db.prepare('SELECT * FROM deals WHERE id = ?').bind(id).first();
        return json({ deal: dealOut(r2) });
      }
    }

    if (path === 'alerts' && method === 'POST') {
      const on = body.rate_alerts ? 1 : 0;
      let bps = Math.round(Number(body.threshold_bps));
      if (![5, 10, 25, 50].includes(bps)) bps = 10;
      await db.prepare('INSERT INTO alert_prefs (user_id, rate_alerts, threshold_bps, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET rate_alerts=excluded.rate_alerts, threshold_bps=excluded.threshold_bps, updated_at=excluded.updated_at').bind(user.id, on, bps, now()).run();
      return json({ alerts: { rate_alerts: !!on, threshold_bps: bps } });
    }

    if (path === 'account' && method === 'PUT') {
      const name = String(body.name || '').trim().slice(0, 80);
      await db.prepare('UPDATE users SET name = ? WHERE id = ?').bind(name, user.id).run();
      return json({ ok: true });
    }
    if (path === 'password' && method === 'POST') {
      const u = await db.prepare('SELECT pw_hash, pw_salt FROM users WHERE id = ?').bind(user.id).first();
      if (!(await rateLimit(db, 'pw:' + user.id, 10, 900))) return json({ error: 'Too many attempts.' }, 429);
      if (!safeEq(await hashPw(String(body.current || ''), u.pw_salt), u.pw_hash)) return json({ error: 'Current password is incorrect.' }, 401);
      const np = String(body.next || '');
      if (np.length < 8 || np.length > 200) return json({ error: 'New password must be at least 8 characters.' }, 400);
      const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
      await db.prepare('UPDATE users SET pw_hash = ?, pw_salt = ? WHERE id = ?').bind(await hashPw(np, salt), salt, user.id).run();
      const keep = await sha256Hex(cookie(request, 'bda_session'));
      await db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, keep).run();
      return json({ ok: true });
    }
    if (path === 'account' && method === 'DELETE') {
      await db.batch([
        db.prepare('DELETE FROM deals WHERE user_id = ?').bind(user.id),
        db.prepare('DELETE FROM alert_prefs WHERE user_id = ?').bind(user.id),
        db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
        db.prepare('DELETE FROM users WHERE id = ?').bind(user.id)
      ]);
      return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0, secure) });
    }
    return json({ error: 'Not found.' }, 404);
  } catch (e) {
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
}
