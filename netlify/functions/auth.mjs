// Accounts and sign-in.
//   GET  /api/auth/me                         → the signed-in account (or null) + what is available
//   POST /api/auth/identity        { token }                 Google / GitHub, through Netlify Identity
//   POST /api/auth/password        { email, password }       (staff, and members who signed up with a password)
//   POST /api/auth/register        { name, email, password } (new member account)
//   POST /api/auth/password/change { current, next }
//   POST /api/auth/logout
//   POST /api/auth/logout-all                                  (signs out every device)
// Google and GitHub: the browser goes to /.netlify/identity/authorize?provider=… on this same site and
// comes back with an access token in the address. It hands the token here once; Netlify Identity
// confirms whose it is, and the site's own session cookie takes over. No OAuth secret is kept anywhere.
import {
  json, errorResponse, HttpError, body, clientIp, identitySettings, identityUser, identityLogout,
  features, requireSameOrigin, limiter, audit, communitySettings, hashPassword, checkPassword,
  passwordProblem, effectiveRole, STAFF
} from '../lib/core.mjs';
import {
  userFromProvider, userFromPassword, registerWithPassword, sessionCookie, clearSessionCookie, getSession, requireUser, publicUser, updateUser
} from '../lib/users.mjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const JWT_RE = /^[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}$/;
const httpsUrl = (s) => (typeof s === 'string' && /^https:\/\/[^\s"'<>]{4,400}$/.test(s) ? s : '');

/* a Netlify Identity account → the profile userFromProvider expects.
 * Netlify Identity records the provider only when the account is first created, so someone who first
 * signed up there with e-mail and later uses Google keeps provider "email"; the button the visitor
 * pressed (hint) only labels the link. The e-mail counts as verified only when Identity has confirmed
 * it AND Identity does not auto-confirm addresses (if that setting can't be read, only accounts
 * created by Google / GitHub count). */
function profileFromIdentity(iu, { hint = '', autoconfirm = null } = {}) {
  const real = iu?.app_metadata?.provider;
  const social = ['google', 'github'].includes(real);
  const provider = social ? real : (['google', 'github'].includes(hint) ? hint : 'google');
  const email = String(iu.email || '').trim().toLowerCase();
  if (!iu.confirmed_at) throw new HttpError(403, 'unconfirmed', 'أكّد بريدك الإلكتروني أولًا من رسالة Netlify، ثم أعد المحاولة.');
  const verified = EMAIL_RE.test(email) && (autoconfirm === false || (autoconfirm === null && social));
  const meta = iu.user_metadata || {};
  const login = provider === 'github' ? String(meta.user_name || meta.preferred_username || '').replace(/[^\w-]/g, '').slice(0, 40) : '';
  return {
    provider, pid: String(iu.id || ''), name: String(meta.full_name || meta.name || login || email.split('@')[0] || 'عضو').slice(0, 60),
    email: verified ? email : '', avatar: httpsUrl(meta.avatar_url), emails: verified ? [email] : [], githubLogin: login
  };
}

export default async (req, context) => {
  const url = new URL(req.url);
  const origin = url.origin;
  const action = url.pathname.replace(/^\/api\/auth\/?/, '').split('/');
  try {
    /* ---- who am I ---- */
    if (action[0] === 'me' && req.method === 'GET') {
      const [u, c, idt] = await Promise.all([getSession(req), communitySettings(), identitySettings(origin)]);
      return json({
        user: publicUser(u), providers: { google: idt.google, github: idt.github }, features: features(),
        identity: { enabled: idt.enabled, signup: idt.signup },
        community: { signup: c.signup, comments: c.comments, likes: c.likes, submissions: c.submissions, moderation: c.moderation }
      });
    }

    /* ---- Google / GitHub: the token Netlify Identity gave the browser ---- */
    if (action[0] === 'identity' && req.method === 'POST') {
      requireSameOrigin(req);
      const { token = '', provider: hint = '' } = await body(req, 8192);
      if (typeof token !== 'string' || token.length > 4096 || !JWT_RE.test(token)) throw new HttpError(400, 'invalid', 'رابط الدخول غير صالح. حاول مرة أخرى.');
      await limiter('identity-ip:' + clientIp(req, context), 30, 900).hit();
      const iu = await identityUser(origin, token);
      if (!iu?.id) throw new HttpError(401, 'expired', 'انتهت صلاحية محاولة الدخول. حاول مرة أخرى.');
      const profile = profileFromIdentity(iu, { hint: String(hint), autoconfirm: (await identitySettings(origin)).autoconfirm });
      const u = await userFromProvider(profile, { signupOpen: (await communitySettings()).signup });
      await identityLogout(origin, token); // the site's own session takes over from here
      const s = { ...u, role: effectiveRole(u) };
      if (STAFF.includes(s.role)) await audit(u, 'دخول', profile.provider === 'google' ? 'Google' : 'GitHub');
      return json({ user: publicUser(s) }, 200, { 'Set-Cookie': await sessionCookie(u) });
    }

    /* ---- staff: e-mail + password ---- */
    if (action[0] === 'password' && !action[1] && req.method === 'POST') {
      requireSameOrigin(req);
      const { email = '', password = '' } = await body(req, 4096);
      const em = String(email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) || !password) throw new HttpError(400, 'invalid', 'أدخل البريد الإلكتروني وكلمة المرور.');
      // per account+device, per device, and a high per-account cap (so nobody can lock the owner out from elsewhere)
      const ip = clientIp(req, context);
      const wait = 'محاولات دخول كثيرة. انتظر 15 دقيقة ثم حاول مرة أخرى.';
      const limits = [limiter(`login:${em}:${ip}`, 5, 900, wait), limiter('login-ip:' + ip, 20, 900, wait), limiter('login-all:' + em, 60, 900, wait)];
      for (const l of limits) await l.check();
      const u = await userFromPassword(em, String(password));
      if (!u || u.status === 'banned') {
        for (const l of limits) await l.hit().catch(() => {});
        throw new HttpError(401, 'bad_credentials', 'البريد الإلكتروني أو كلمة المرور غير صحيحة.');
      }
      await limits[0].reset();
      const s = await getSessionLike(u);
      await updateUser(u.id, (x) => { x.lastLoginAt = new Date().toISOString(); x.lastLoginWith = 'password'; });
      if (STAFF.includes(s.role)) await audit(u, 'دخول', 'بالبريد وكلمة المرور');
      return json({ user: publicUser(s) }, 200, { 'Set-Cookie': await sessionCookie(u) });
    }

    /* ---- new member: e-mail + password ---- */
    if (action[0] === 'register' && req.method === 'POST') {
      requireSameOrigin(req);
      const { name = '', email = '', password = '' } = await body(req, 4096);
      const em = String(email).trim().toLowerCase();
      const nm = String(name).replace(/[\u0000-\u001F]/g, '').trim().slice(0, 60);
      if (nm.length < 2) throw new HttpError(400, 'invalid', 'اكتب اسمك (حرفان على الأقل).');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em) || em.length > 120) throw new HttpError(400, 'invalid', 'اكتب بريدًا إلكترونيًا صحيحًا.');
      const problem = passwordProblem(password);
      if (problem) throw new HttpError(400, 'weak', problem);
      if (!(await communitySettings()).signup) throw new HttpError(403, 'signup_closed', 'التسجيل مغلق حاليًا.');
      await limiter('register-ip:' + clientIp(req, context), 5, 3600, 'أنشأت حسابات كثيرة من هذا الجهاز. حاول لاحقًا.').hit();
      const u = await registerWithPassword({ name: nm, email: em, password: String(password) });
      return json({ user: publicUser({ ...u, role: effectiveRole(u) }) }, 201, { 'Set-Cookie': await sessionCookie(u) });
    }

    /* ---- change (or add) my password ---- */
    if (action[0] === 'password' && action[1] === 'change' && req.method === 'POST') {
      requireSameOrigin(req);
      const u = await requireUser(req);
      if (!u.password?.hash && !STAFF.includes(u.role)) throw new HttpError(400, 'no_password', 'حسابك يدخل عبر Google أو GitHub.');
      const { current = '', next = '' } = await body(req, 4096);
      const lim = limiter('pwchange:' + u.id, 6, 15 * 60);
      await lim.check();
      if (u.password?.hash && !(await checkPassword(String(current), u.password.hash))) {
        await lim.hit().catch(() => {});
        throw new HttpError(400, 'bad_current', 'كلمة المرور الحالية غير صحيحة.');
      }
      const problem = passwordProblem(next);
      if (problem) throw new HttpError(400, 'weak', problem);
      const hash = await hashPassword(String(next));
      // keep the envFp so the Netlify value doesn't silently reset it; bump sv → other devices sign out
      const saved = await updateUser(u.id, (x) => { x.password = { hash, envFp: x.password?.envFp || '', at: new Date().toISOString() }; x.sv = (x.sv || 0) + 1; });
      await audit(u, 'تغيير كلمة المرور');
      return json({ ok: true }, 200, { 'Set-Cookie': await sessionCookie(saved) });
    }

    /* ---- sign out ---- */
    if (action[0] === 'logout' && req.method === 'POST') {
      requireSameOrigin(req);
      return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
    }
    if (action[0] === 'logout-all' && req.method === 'POST') {
      requireSameOrigin(req);
      const u = await requireUser(req);
      await updateUser(u.id, (x) => { x.sv = (x.sv || 0) + 1; });
      await audit(u, 'تسجيل الخروج من كل الأجهزة');
      return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
    }

    return json({ error: 'not_found' }, 404);
  } catch (e) {
    return errorResponse(e);
  }
};

/* the account with its effective role (the environment can promote) */
const getSessionLike = async (u) => ({ ...u, role: effectiveRole(u) });

export const config = { path: ['/api/auth/me', '/api/auth/identity', '/api/auth/password', '/api/auth/password/change', '/api/auth/register', '/api/auth/logout', '/api/auth/logout-all'] };
