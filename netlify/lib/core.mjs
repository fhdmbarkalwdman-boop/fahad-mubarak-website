// Shared helpers for the site's Netlify Functions: responses, cookies, signed sessions, passwords,
// roles, rate limits and the activity log. Secrets never live in the code — they come from Netlify
// environment variables, or (the session signing key) are generated once and kept in the database.
import { createHmac, createHash, randomBytes, timingSafeEqual, scrypt as scryptCb } from 'node:crypto';
import { HttpError } from './errors.mjs';
import { db } from './db.mjs';
export { HttpError };

export const env = (k, d = '') => {
  const v = (globalThis.Netlify?.env?.get?.(k)) ?? process.env[k];
  return typeof v === 'string' ? v.trim() : d;
};
export const nowISO = () => new Date().toISOString();

export const SESSION_COOKIE = 'fm_session';
export const SESSION_TTL = 30 * 24 * 3600; // seconds

export const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64url = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
export const randomId = (n = 24) => b64url(randomBytes(n));
export const shortId = (p = '') => p + b64url(randomBytes(9)).replace(/[-_]/g, 'x');

/* ---------- signing key: AUTH_SECRET if set, otherwise one generated on first use and kept in the db ---------- */
let cachedKey = '';
async function key() {
  const e = env('AUTH_SECRET');
  if (e.length >= 32) return e;
  if (cachedKey) return cachedKey;
  const meta = await db('meta');
  const v = await meta.update('signing-key', (cur) => (cur?.value ? undefined : { value: randomId(48), createdAt: nowISO() }));
  cachedKey = v.value;
  return cachedKey;
}
export async function sign(payload) {
  const body = b64url(JSON.stringify(payload));
  const mac = b64url(createHmac('sha256', await key()).update(body).digest());
  return `${body}.${mac}`;
}
export async function verify(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = createHmac('sha256', await key()).update(body).digest();
  const got = fromB64url(mac);
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;
  try {
    const data = JSON.parse(fromB64url(body).toString('utf8'));
    if (!data.exp || data.exp * 1000 < Date.now()) return null;
    return data;
  } catch { return null; }
}

/* ---------- passwords: scrypt, stored as scrypt$N$r$p$salt$hash ---------- */
const SC = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const scrypt = (pw, salt, len, o) => new Promise((ok, no) => scryptCb(pw, salt, len, o, (e, k) => (e ? no(e) : ok(k))));
const norm = (pw) => String(pw ?? '').normalize('NFKC');
export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const k = await scrypt(norm(pw), salt, 32, SC);
  return `scrypt$${SC.N}$${SC.r}$${SC.p}$${b64url(salt)}$${b64url(k)}`;
}
export async function checkPassword(pw, stored) {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([\w-]+)\$([\w-]+)$/.exec(stored || '');
  if (!m) return false;
  const want = fromB64url(m[5]);
  const got = await scrypt(norm(pw), fromB64url(m[4]), want.length, { N: +m[1], r: +m[2], p: +m[3], maxmem: SC.maxmem });
  return got.length === want.length && timingSafeEqual(got, want);
}
export const sameText = (a, b) => {
  const x = createHash('sha256').update(String(a)).digest(), y = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(x, y);
};
export const fingerprint = (s) => createHash('sha256').update(String(s)).digest('hex').slice(0, 16);
export function passwordProblem(pw) {
  const s = String(pw || '');
  if (s.length < 8) return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
  if (s.length > 200) return 'كلمة المرور طويلة جدًا.';
  if (!/[A-Za-z؀-ۿ]/.test(s) || !/\d/.test(s)) return 'استخدم حروفًا وأرقامًا معًا.';
  return '';
}

/* ---------- requests & responses ---------- */
export function parseCookies(req) {
  const out = {};
  (req.headers.get('cookie') || '').split(/;\s*/).forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) { try { out[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1)); } catch { /* ignore */ } }
  });
  return out;
}
export function cookie(name, value, { maxAge, path = '/', httpOnly = true, sameSite = 'Lax' } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`, 'Secure'];
  if (httpOnly) parts.push('HttpOnly');
  if (maxAge !== undefined) parts.push(`Max-Age=${maxAge}`);
  return parts.join('; ');
}
const NO_STORE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
export function json(data, status = 200, headers = {}) {
  const h = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'X-Robots-Tag': 'noindex', ...NO_STORE });
  Object.entries(headers).forEach(([k, v]) => (Array.isArray(v) ? v.forEach((x) => h.append(k, x)) : h.set(k, v)));
  return new Response(JSON.stringify(data), { status, headers: h });
}
export function redirect(location, cookies = []) {
  const h = new Headers({ Location: location, ...NO_STORE });
  cookies.forEach((c) => h.append('Set-Cookie', c));
  return new Response(null, { status: 302, headers: h });
}
export function errorResponse(e) {
  if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status);
  console.error('[function]', e);
  return json({ error: 'server_error', message: 'حدث خطأ في الخادم، حاول مرة أخرى.' }, 500);
}
export async function body(req, max = 64 * 1024) {
  const text = await req.text();
  if (text.length > max) throw new HttpError(413, 'too_large', 'البيانات المرسلة كبيرة جدًا.');
  try { return text ? JSON.parse(text) : {}; } catch { throw new HttpError(400, 'bad_json', 'بيانات غير صالحة.'); }
}
export const clientIp = (req, context) => context?.ip || req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';

/* state-changing requests must come from this site (SameSite=Lax already blocks most CSRF) */
export function requireSameOrigin(req) {
  const origin = req.headers.get('origin');
  const self = new URL(req.url).origin;
  if (req.headers.get('x-requested-with') !== 'fm' || (origin && origin !== self)) {
    throw new HttpError(403, 'bad_origin', 'طلب غير مسموح.');
  }
}

/* ---------- roles ----------
 * Each account has a role in the database (member, editor, owner). The environment can always
 * promote: ADMIN_EMAIL is the owner; ADMIN_OWNERS / ADMIN_EDITORS list more people
 * (a verified e-mail, or github:username), comma or space separated. */
const list = (k) => env(k).split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
export const adminEmail = () => env('ADMIN_EMAIL').toLowerCase();
export function envRole({ emails = [], githubLogin = '' }) {
  const ids = new Set([...emails.map((e) => String(e).toLowerCase()), ...(githubLogin ? [`github:${String(githubLogin).toLowerCase()}`] : [])]);
  if ((adminEmail() && ids.has(adminEmail())) || list('ADMIN_OWNERS').some((x) => ids.has(x))) return 'owner';
  if (list('ADMIN_EDITORS').some((x) => ids.has(x))) return 'editor';
  return null;
}
export const RANK = { member: 1, editor: 2, owner: 3 };
export const STAFF = ['owner', 'editor'];
export function effectiveRole(u) {
  const e = envRole({ emails: u.emails || [], githubLogin: u.githubLogin || '' });
  return e && RANK[e] > (RANK[u.role] || 0) ? e : (u.role || 'member');
}

/* ---------- Google / GitHub through Netlify Identity ----------
 * Netlify Identity runs on the site itself (/.netlify/identity) and talks to Google and GitHub, so no
 * OAuth app, client id or secret is kept here. It is switched on in the Netlify dashboard
 * (Identity → Enable, then Registration → External providers → Google, GitHub). */
const IDENTITY_TIMEOUT = 5000;
export const identityBase = (origin) => (env('IDENTITY_URL') || origin).replace(/\/+$/, '') + '/.netlify/identity';
async function timed(url, init = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), IDENTITY_TIMEOUT);
  try { return await fetch(url, { ...init, signal: ctl.signal }); } finally { clearTimeout(t); }
}
let provCache = { until: 0, base: '', value: null };
/** Netlify Identity on this site: switched on? which providers? registration open? e-mail auto-confirm?
 *  (asked from /.netlify/identity/settings, kept a few minutes; autoconfirm null = unknown) */
export async function identitySettings(origin) {
  const base = identityBase(origin);
  if (provCache.value && provCache.base === base && Date.now() < provCache.until) return provCache.value;
  let value = { enabled: false, google: false, github: false, signup: false, autoconfirm: null }, ttl = 60_000;
  try {
    const r = await timed(base + '/settings', { headers: { Accept: 'application/json' } });
    if (r.ok) {
      const s = await r.json();
      value = { enabled: true, google: !!s.external?.google, github: !!s.external?.github, signup: !s.disable_signup, autoconfirm: typeof s.autoconfirm === 'boolean' ? s.autoconfirm : null };
      ttl = 300_000;
    }
  } catch { /* Identity off or unreachable: e-mail + password still work */ }
  provCache = { until: Date.now() + ttl, base, value };
  return value;
}
/** which of Google / GitHub are switched on */
export async function providers(origin) {
  const s = await identitySettings(origin);
  return { google: s.google, github: s.github };
}
/** the Netlify Identity account an access token belongs to; null if the token is not valid */
export async function identityUser(origin, token) {
  let r;
  try { r = await timed(identityBase(origin) + '/user', { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } }); }
  catch { throw new HttpError(502, 'identity_unreachable', 'تعذر التحقق من الحساب الآن. حاول مرة أخرى بعد قليل.'); }
  if ([400, 401, 403].includes(r.status)) return null;
  if (r.status === 404) throw new HttpError(503, 'not_configured', 'تسجيل الدخول عبر Google وGitHub لم يُفعّل بعد على الموقع.');
  if (!r.ok) throw new HttpError(502, 'identity_unreachable', 'تعذر التحقق من الحساب الآن. حاول مرة أخرى بعد قليل.');
  return r.json();
}
/** end the Identity session behind a token once the site's own session has taken over */
export async function identityLogout(origin, token) {
  try { await timed(identityBase(origin) + '/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + token } }); } catch { /* best effort */ }
}
export const features = () => ({
  ready: true,
  password: !!(adminEmail() && (env('ADMIN_PASSWORD_HASH') || env('ADMIN_PASSWORD'))),
  inbox: !!env('NETLIFY_API_TOKEN'),
  publish: !!(env('GITHUB_PUBLISH_TOKEN') && /^[\w.-]+\/[\w.-]+$/.test(env('GITHUB_PUBLISH_REPO')))
});

/* ---------- rate limits (sliding window, kept in the db) ---------- */
export function limiter(bucket, max, windowSec, message = 'محاولات كثيرة، انتظر قليلًا ثم حاول مرة أخرى.') {
  const keyName = 'rl/' + fingerprint(bucket);
  const fresh = (cur) => (cur?.hits || []).filter((t) => Date.now() - t < windowSec * 1000);
  return {
    async check() {
      const cur = await (await db('meta')).get(keyName);
      if (fresh(cur).length >= max) throw new HttpError(429, 'rate_limited', message);
    },
    async hit() {
      let over = false;
      await (await db('meta')).update(keyName, (cur) => {
        const hits = fresh(cur);
        if (hits.length >= max) { over = true; return undefined; }
        hits.push(Date.now());
        return { hits };
      });
      if (over) throw new HttpError(429, 'rate_limited', message);
    },
    async reset() { await (await db('meta')).del(keyName); }
  };
}

/* ---------- activity log (admin › الأمان) ---------- */
export async function audit(actor, action, detail = '') {
  try {
    await (await db('meta')).update('audit', (cur) => {
      const items = cur?.items || [];
      items.unshift({ at: nowISO(), uid: actor?.id || '', who: actor?.name || '', action, detail: String(detail).slice(0, 200) });
      return { items: items.slice(0, 400) };
    });
  } catch (e) { console.warn('[audit]', e.message); }
}

/* ---------- community settings (admin can change them live) ---------- */
export const COMMUNITY_DEFAULTS = { signup: true, comments: true, moderation: 'manual', likes: true, submissions: true };
export async function communitySettings() {
  return { ...COMMUNITY_DEFAULTS, ...((await (await db('meta')).get('community')) || {}) };
}
