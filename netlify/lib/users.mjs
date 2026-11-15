// Accounts in the database (store "accounts"):
//   user/<id>                 the account
//   idx/email/<address>       → { id }   verified e-mail addresses only
//   idx/google/<sub>          → { id }
//   idx/github/<numeric id>   → { id }
//   idx/pw/<address>          → { id }   e-mail used to sign up with a password (not verified)
import { db } from './db.mjs';
import {
  HttpError, env, nowISO, shortId, sign, verify, parseCookies, cookie, adminEmail, envRole, effectiveRole,
  hashPassword, checkPassword, sameText, fingerprint, SESSION_COOKIE, SESSION_TTL, STAFF
} from './core.mjs';

const accounts = () => db('accounts');
const low = (s) => String(s || '').trim().toLowerCase();

export async function getUser(id) {
  if (!id || !/^[\w-]{4,40}$/.test(id)) return null;
  return (await accounts()).get('user/' + id);
}
export async function findBy(kind, value) {
  if (!value) return null;
  const a = await accounts();
  const ref = await a.get(`idx/${kind}/${low(value)}`);
  return ref?.id ? a.get('user/' + ref.id) : null;
}
export async function saveUser(u) {
  u.updatedAt = nowISO();
  await (await accounts()).set('user/' + u.id, u);
  return u;
}
/** atomic change of one account; fn may return a new object or mutate the given one */
export async function updateUser(id, fn) {
  return (await accounts()).update('user/' + id, (u) => {
    if (!u) return undefined;
    const r = fn(u);
    if (r === false) return undefined;
    u.updatedAt = nowISO();
    return r && typeof r === 'object' ? r : u;
  });
}
async function index(kind, value, id) {
  const a = await accounts();
  const k = `idx/${kind}/${low(value)}`;
  const cur = await a.get(k);
  if (cur?.id && cur.id !== id) return false; // belongs to another account already
  await a.set(k, { id });
  return true;
}
export async function allUsers() {
  const a = await accounts();
  const keys = await a.keys('user/');
  return (await Promise.all(keys.map((k) => a.get(k)))).filter(Boolean);
}
export async function deleteUser(u) {
  const a = await accounts();
  for (const e of u.emails || []) { const r = await a.get(`idx/email/${low(e)}`); if (r?.id === u.id) await a.del(`idx/email/${low(e)}`); }
  for (const [p, l] of Object.entries(u.linked || {})) { const r = await a.get(`idx/${p}/${low(l.id)}`); if (r?.id === u.id) await a.del(`idx/${p}/${low(l.id)}`); }
  if (u.pwEmail) { const r = await a.get(`idx/pw/${low(u.pwEmail)}`); if (r?.id === u.id) await a.del(`idx/pw/${low(u.pwEmail)}`); }
  await a.del('user/' + u.id);
}

function blankUser({ name, email, emails = [], avatar = '' }) {
  return {
    id: shortId('u'), name: String(name || email?.split('@')[0] || 'عضو').slice(0, 60), email: email || emails[0] || '',
    emails, avatar, role: 'member', status: 'active', sv: 0, linked: {}, notifications: [],
    createdAt: nowISO(), lastLoginAt: '', lastLoginWith: ''
  };
}

/* ---------- sign-in with Google / GitHub (through Netlify Identity: pid is the Identity user id) ----------
 * Found by the provider account first, then by a verified e-mail (so Google and GitHub with the
 * same address land in one account). New people become members, if sign-up is open. */
export async function userFromProvider(profile, { signupOpen }) {
  let u = await findBy(profile.provider, profile.pid);
  if (!u) for (const e of profile.emails) { u = await findBy('email', e); if (u) break; }
  if (!u) {
    if (!signupOpen && !envRole(profile)) throw new HttpError(403, 'signup_closed', 'التسجيل مغلق حاليًا.');
    u = blankUser({ ...profile, email: profile.emails[0] || '' });
  }
  if (u.status === 'banned') throw new HttpError(403, 'banned', 'هذا الحساب موقوف.');
  u.linked = { ...(u.linked || {}), [profile.provider]: { id: String(profile.pid), login: profile.githubLogin || '', at: nowISO() } };
  u.emails = [...new Set([...(u.emails || []), ...profile.emails.map(low)])];
  if (!u.email) u.email = profile.emails[0] || ''; // verified addresses only
  if (profile.avatar) u.avatar = profile.avatar;
  if (profile.githubLogin) u.githubLogin = profile.githubLogin;
  u.lastLoginAt = nowISO(); u.lastLoginWith = profile.provider;
  await saveUser(u);
  await index(profile.provider, profile.pid, u.id);
  for (const e of profile.emails) await index('email', e, u.id);
  return u;
}

/* ---------- sign-in with e-mail + password (the site's staff) ----------
 * The owner's first password comes from Netlify (ADMIN_EMAIL + ADMIN_PASSWORD_HASH or ADMIN_PASSWORD);
 * on first sign-in it is stored hashed in the db and can then be changed from the admin. Changing
 * the value in Netlify later acts as a reset. Members use registerWithPassword() below, or Google /
 * GitHub through Netlify Identity (userFromProvider above). */
const DUMMY = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
export async function userFromPassword(email, password) {
  email = low(email);
  let u = await findBy('email', email);
  if (!u?.password?.hash && !(adminEmail() && email === adminEmail())) u = (await findBy('pw', email)) || u;
  const envHash = env('ADMIN_PASSWORD_HASH'), envPlain = env('ADMIN_PASSWORD');
  if (adminEmail() && email === adminEmail() && (envHash || envPlain)) {
    const fp = fingerprint(envHash || envPlain);
    if (!u?.password?.hash || u.password.envFp !== fp) {
      const ok = envHash ? await checkPassword(password, envHash) : sameText(password, envPlain);
      if (!ok) return null;
      if (!u) u = blankUser({ name: env('ADMIN_NAME') || 'مدير الموقع', email, emails: [email] });
      u.role = 'owner';
      u.password = { hash: await hashPassword(password), envFp: fp, at: nowISO() };
      await saveUser(u);
      await index('email', email, u.id);
      return u;
    }
  }
  if (!u?.password?.hash) { await checkPassword(password, DUMMY); return null; }
  return (await checkPassword(password, u.password.hash)) ? u : null;
}

/* ---------- sign-up with e-mail + password (members) ----------
 * The address is not verified (the site sends no e-mail), so it is kept apart from the verified
 * index: signing in later with Google/GitHub on the same address never opens this account, and
 * staff addresses cannot be taken. */
export async function registerWithPassword({ name, email, password }) {
  email = low(email);
  if (adminEmail() && email === adminEmail()) throw new HttpError(409, 'taken', 'هذا البريد مسجّل. سجّل الدخول بدل إنشاء حساب.');
  if (envRole({ emails: [email] })) throw new HttpError(409, 'taken', 'هذا البريد محجوز لحسابات الإدارة.');
  if ((await findBy('pw', email)) || (await findBy('email', email))) throw new HttpError(409, 'taken', 'هذا البريد مسجّل. سجّل الدخول، أو استخدم Google أو GitHub إن كنت سجّلت بهما.');
  const u = blankUser({ name, email: '', emails: [] });
  u.email = email; u.pwEmail = email;
  u.password = { hash: await hashPassword(password), envFp: '', at: nowISO() };
  u.linked = { password: { id: email, login: '', at: nowISO() } };
  u.lastLoginAt = nowISO(); u.lastLoginWith = 'password';
  await saveUser(u);
  if (!(await index('pw', email, u.id))) { await deleteUser(u); throw new HttpError(409, 'taken', 'هذا البريد مسجّل.'); }
  return u;
}

/* ---------- sessions: a signed cookie that names the account; the account is re-read every time ---------- */
export async function sessionCookie(u) {
  const now = Math.floor(Date.now() / 1000);
  const token = await sign({ uid: u.id, sv: u.sv || 0, iat: now, exp: now + SESSION_TTL });
  return cookie(SESSION_COOKIE, token, { maxAge: SESSION_TTL });
}
export const clearSessionCookie = () => cookie(SESSION_COOKIE, '', { maxAge: 0 });

export async function getSession(req) {
  const data = await verify(parseCookies(req)[SESSION_COOKIE]);
  if (!data?.uid) return null;
  const u = await getUser(data.uid);
  if (!u || u.status === 'banned' || (u.sv || 0) !== (data.sv || 0)) return null;
  return { ...u, role: effectiveRole(u) };
}
export async function requireUser(req, roles = null) {
  const u = await getSession(req);
  if (!u) throw new HttpError(401, 'unauthenticated', 'سجّل الدخول أولًا.');
  if (roles && !roles.includes(u.role)) throw new HttpError(403, 'forbidden', 'ليست لديك صلاحية لهذا الإجراء.');
  return u;
}
export const requireStaff = (req, roles = STAFF) => requireUser(req, roles);

/* what the browser may see about an account */
export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, name: u.name, email: u.email, avatar: u.avatar || '', role: u.role,
    providers: Object.keys(u.linked || {}), hasPassword: !!u.password?.hash, githubLogin: u.githubLogin || '',
    createdAt: u.createdAt, unread: (u.notifications || []).filter((n) => !n.read).length
  };
}
/** a short card used next to comments (no e-mail) */
export const authorCard = (u) => ({ uid: u.id, name: u.name, avatar: u.avatar || '', role: u.role });

export async function notify(uid, n) {
  if (!uid) return;
  try {
    await updateUser(uid, (u) => {
      u.notifications = [{ id: shortId('n'), at: nowISO(), read: false, ...n }, ...(u.notifications || [])].slice(0, 40);
    });
  } catch (e) { console.warn('[notify]', e.message); }
}
