/* account.js — the visitor's account (members and the site's staff).
 *   mode 'server' : Netlify Functions + Netlify Blobs — accounts shared by everyone; e-mail +
 *                   password, and Google / GitHub through Netlify Identity on the same site (no
 *                   other website involved); the session is an HttpOnly cookie.
 *   mode 'device' : no server behind the page (the single HTML file, or a drag-and-drop deploy) —
 *                   the same features, answered inside the page and kept in this browser (device.js).
 *   mode 'offline': no network */
import { SINGLE } from './env.js';
import { safeSS } from './store.js';
import { setSession, clearSession } from './session.js';
import { deviceApi } from './device.js';

const HINT = 'fm:acct'; // last known name/avatar, so the header doesn't flicker on every page load
const NEXT = 'fm:next'; // where to return after Google / GitHub
const PENDING = 'fm:oauth'; // { provider, at } while a Google / GitHub round trip is under way
const NOFN = 'fm:nofn'; // this deploy has no functions (time it was found; re-checked after 10 minutes)
/* only paths on this site, never "//other.site" */
export const safeNext = (n) => (typeof n === 'string' && n.length < 300 && /^\/(?![/\\])[^\s<>"']*$/.test(n) ? n : '/account');
const state = { mode: 'unknown', user: null, providers: {}, identity: {}, features: {}, community: {}, loadedAt: 0 };
const listeners = new Set();
let inflight = null;

function hint() { try { return JSON.parse(safeSS.get(HINT) || 'null'); } catch { return null; } }
function emit() { listeners.forEach((fn) => { try { fn(state); } catch (e) { console.error(e); } }); }

export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export const account = {
  get mode() { return state.mode; },
  get user() { return state.user; },
  /** before the first answer from the server: the name shown last time (display only) */
  get hint() { return state.mode === 'unknown' ? hint() : state.user; },
  get providers() { return state.providers; },
  get identity() { return state.identity; },
  get features() { return state.features; },
  get community() { return state.community; },
  get live() { return state.mode === 'server' || state.mode === 'device'; },
  get device() { return state.mode === 'device'; },
  get isStaff() { return ['owner', 'editor'].includes(state.user?.role); },
  get isOwner() { return state.user?.role === 'owner'; },
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  async load({ fresh = false } = {}) {
    if (!fresh && state.loadedAt && Date.now() - state.loadedAt < 60_000) return state;
    if (inflight) return inflight;
    inflight = (async () => {
      // no server: the single file always; a drag-and-drop deploy once we know (re-checked every 10 minutes,
      // so a site that gains its functions — a new deploy — switches over by itself)
      const nofn = Number(safeSS.get(NOFN) || 0);
      if (SINGLE || (nofn && Date.now() - nofn < 600_000)) return loadDevice();
      let res;
      try { res = await fetch('/api/auth/me', { credentials: 'same-origin', headers: { Accept: 'application/json' }, cache: 'no-store' }); }
      catch { state.mode = 'offline'; return state; }
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson && res.status === 404) { safeSS.set(NOFN, String(Date.now())); return loadDevice(); }
      if (!isJson || !res.ok) { state.mode = 'offline'; return state; } // a passing server error: never fall back to local accounts
      safeSS.remove(NOFN);
      const data = await res.json().catch(() => ({}));
      Object.assign(state, { mode: 'server', user: data.user || null, providers: data.providers || {}, identity: data.identity || {}, features: data.features || {}, community: data.community || {} });
      return state;
    })().finally(() => {
      inflight = null;
      state.loadedAt = Date.now();
      sync();
      emit();
    });
    return inflight;
  },

  /** set after a sign-in or a profile change */
  setUser(u) { state.user = u; if (state.mode !== 'device') state.mode = 'server'; state.loadedAt = Date.now(); sync(); emit(); },

  /** Google / GitHub: Netlify Identity on this same site does the round trip and comes back with
   *  #access_token=… (finished by finishSignIn() before the router starts) */
  signIn(provider, next = '/account') {
    if (!['google', 'github'].includes(provider) || !state.providers[provider]) return false;
    safeSS.set(NEXT, safeNext(next));
    safeSS.set(PENDING, JSON.stringify({ provider, at: Date.now() }));
    location.assign(`/.netlify/identity/authorize?provider=${provider}`);
    return true;
  },

  async signOut({ everywhere = false } = {}) {
    try { await api(everywhere ? '/api/auth/logout-all' : '/api/auth/logout', { method: 'POST' }); } catch { /* clear locally anyway */ }
    state.user = null; state.loadedAt = Date.now();
    sync(); emit();
  },

  api
};

/* keep the admin's per-tab session marker and the header hint in step with the server */
function sync() {
  const u = state.user;
  if (u) safeSS.set(HINT, JSON.stringify({ name: u.name, avatar: u.avatar, role: u.role, unread: u.unread || 0 }));
  else safeSS.remove(HINT);
  if (state.mode === 'server' || state.mode === 'device') {
    if (u && ['owner', 'editor'].includes(u.role)) setSession({ role: u.role, name: u.name, email: u.email, mode: state.mode });
    else clearSession();
  }
}
async function loadDevice() {
  const data = await deviceApi('/api/auth/me');
  Object.assign(state, { mode: 'device', user: data.user, providers: {}, identity: {}, features: data.features, community: data.community });
  return state;
}

/** Back from Google / GitHub: the address is /#access_token=… (or #error=…). The token is taken out
 *  of the address at once and handed to the site's server, which swaps it for the site's own
 *  session. Returns null when there is nothing to finish, else { next, user } or { next, error }. */
export async function finishSignIn() {
  if (SINGLE) return null;
  let pending = null;
  try { pending = JSON.parse(safeSS.get(PENDING) || 'null'); } catch { pending = null; }
  const h = location.hash;
  const fromProvider = /accounts\.google\.|github\.com|netlify\.com/i.test(document.referrer || '');
  if (!/^#(access_token|error)=/.test(h)) {
    // back from Google / GitHub with nothing in the address: Netlify Identity sent a confirmation
    // e-mail instead of signing in (an address the provider has not verified)
    if (pending && Date.now() - pending.at < 15 * 60_000 && fromProvider) {
      safeSS.remove(PENDING);
      const next = safeNext(safeSS.get(NEXT) || '/account');
      return { next: next.startsWith('/admin') ? next : '/login', error: 'unconfirmed', message: AUTH_ERRORS.unconfirmed };
    }
    return null;
  }
  safeSS.remove(PENDING);
  const p = new URLSearchParams(h.slice(1));
  history.replaceState(history.state, '', location.pathname + location.search);
  const next = safeNext(safeSS.get(NEXT) || '/account');
  safeSS.remove(NEXT);
  const back = next.startsWith('/admin') ? next : next === '/account' ? '/login' : next;
  if (p.get('error')) {
    const desc = p.get('error_description') || '';
    const code = /signups? not allowed/i.test(desc) ? 'identity_closed'
      : /unable to find email/i.test(desc) ? 'no_email'
        : /state is invalid|expired/i.test(desc) ? 'state'
          : p.get('error') === 'access_denied' ? 'cancelled' : 'exchange';
    return { next: back, error: code, message: AUTH_ERRORS[code] + (code === 'exchange' && desc ? ` (${desc.slice(0, 120)})` : '') };
  }
  try {
    const r = await api('/api/auth/identity', { method: 'POST', body: { token: p.get('access_token') || '', provider: pending?.provider || '' } });
    state.mode = 'server';
    state.user = r.user; state.loadedAt = 0; // load() asks once more for providers and settings
    sync(); emit();
    return { next, user: r.user };
  } catch (e) {
    return { next: back, error: e.code || 'exchange', message: AUTH_ERRORS[e.code] || e.message };
  }
}

/** JSON call to the site's functions; throws ApiError with a readable Arabic message */
export async function api(path, { method = 'GET', body, signal } = {}) {
  if (state.mode === 'device') {
    try { return await deviceApi(path, { method, body: body || {} }); }
    catch (e) {
      if (e.status === 401 && state.user) { state.user = null; sync(); emit(); }
      throw new ApiError(e.status || 500, e.code || 'device', e.message || 'حدث خطأ.');
    }
  }
  let res;
  try {
    res = await fetch(path, {
      method, signal, credentials: 'same-origin', cache: 'no-store',
      headers: { Accept: 'application/json', ...(method !== 'GET' ? { 'X-Requested-With': 'fm' } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch { throw new ApiError(0, 'network', 'تعذر الاتصال. تحقق من الإنترنت ثم حاول مرة أخرى.'); }
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json().catch(() => ({})) : {};
  if (!res.ok) {
    if (res.status === 401 && state.user) { state.user = null; sync(); emit(); }
    throw new ApiError(res.status, data.error || 'http', data.message || (isJson ? `خطأ ${res.status}` : 'هذه الميزة غير متاحة في هذا النشر.'));
  }
  return data;
}

export const ROLE_LABEL = { owner: 'صاحب الموقع', editor: 'محرر', member: 'عضو' };
export const PROVIDER_LABEL = { google: 'Google', github: 'GitHub', password: 'البريد وكلمة المرور' };
export const AUTH_ERRORS = {
  not_configured: 'تسجيل الدخول بهذه الطريقة لم يُفعّل بعد على الموقع.',
  cancelled: 'أُلغي تسجيل الدخول.',
  state: 'انتهت صلاحية محاولة الدخول. حاول مرة أخرى.',
  expired: 'انتهت صلاحية محاولة الدخول. حاول مرة أخرى.',
  exchange: 'تعذر التحقق من الحساب لدى مزوّد الخدمة. حاول مرة أخرى.',
  identity_unreachable: 'تعذر التحقق من الحساب الآن. حاول مرة أخرى بعد قليل.',
  identity_closed: 'التسجيل بـ Google وGitHub مغلق حاليًا في إعدادات الموقع (Netlify Identity › Registration: Invite only).',
  no_email: 'لم نجد بريدًا موثّقًا في حسابك. أضف بريدًا موثّقًا إلى حساب GitHub (Settings › Emails) ثم أعد المحاولة.',
  unconfirmed: 'لم يكتمل الدخول: أرسلت Netlify رسالة تأكيد إلى بريدك. افتحها وأكّد البريد، ثم أعد المحاولة.',
  not_allowed: 'هذا الحساب ليس من حسابات إدارة الموقع.',
  signup_closed: 'التسجيل مغلق حاليًا.',
  banned: 'هذا الحساب موقوف.'
};
