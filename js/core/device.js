/* device.js — the site's accounts and community when there is no server behind the page: the
 * single HTML file, or a drag-and-drop deploy without functions. It answers the same /api/* calls
 * as the Netlify Functions, but keeps everything in this browser (localStorage):
 *   sign-up / sign-in with e-mail + password (PBKDF2), comments, replies, likes, member articles,
 *   notifications, and the admin's moderation, members, settings and activity log.
 * The site owner is the account whose e-mail is the site's e-mail (settings.email): the first
 * sign-in with that address on a device creates it with the password typed.
 * Nothing leaves the device, so other visitors don't see it — the shared version is the Netlify one. */
import { safeLS } from './store.js';
import { store } from './store.js';

const DB_KEY = 'fm:device-db';
const SESSION_KEY = 'fm:device-session';
const LEGACY_ADMIN = 'fm202:local-auth';
const TTL = 30 * 864e5;
const STAFF = ['owner', 'editor'];
const RANK = { member: 1, editor: 2, owner: 3 };
const DEFAULTS = { signup: true, comments: true, moderation: 'auto', likes: true, submissions: true };
const TYPES = { posts: 'المقالات', news: 'الأخبار', projects: 'المشاريع' };
const LINK_RE = /https?:\/\/|www\./gi;

export class DeviceError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const fail = (status, code, message) => { throw new DeviceError(status, code, message); };

/* ---------- storage ---------- */
let cache = null;
function db() {
  if (cache) return cache;
  try { cache = JSON.parse(safeLS.get(DB_KEY) || 'null'); } catch { cache = null; }
  if (!cache || typeof cache !== 'object') cache = { users: {}, comments: {}, likes: {}, subs: {}, settings: {}, audit: [] };
  for (const k of ['users', 'comments', 'likes', 'subs', 'settings']) cache[k] = cache[k] || {};
  cache.audit = cache.audit || [];
  migrateLegacyAdmin(cache);
  return cache;
}
function save() {
  const r = safeLS.set(DB_KEY, JSON.stringify(cache));
  if (r && r.ok === false) fail(507, 'storage', 'مساحة التخزين في المتصفح ممتلئة.');
}
const now = () => new Date().toISOString();
const rid = (p) => p + Array.from(crypto.getRandomValues(new Uint8Array(8))).map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
const low = (s) => String(s || '').trim().toLowerCase();
const ownerEmail = () => low(store.published?.settings?.email || '');
const settings = () => ({ ...DEFAULTS, ...db().settings });

/* ---------- passwords (PBKDF2-SHA256, same format as earlier local admin accounts) ---------- */
const enc = new TextEncoder();
const hex = (buf) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
async function derive(pass, saltHex, iterations = 210000) {
  if (!globalThis.crypto?.subtle) fail(500, 'crypto', 'المتصفح لا يدعم التشفير المطلوب. افتح الصفحة في متصفح حديث.');
  const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey('raw', enc.encode(String(pass).normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}
async function makePassword(pass) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await derive(pass, salt), iterations: 210000, at: now() };
}
const checkPassword = async (pass, p) => !!p?.hash && (await derive(pass, p.salt, p.iterations)) === p.hash;
function passwordProblem(pw) {
  const s = String(pw || '');
  if (s.length < 8) return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
  if (!/[A-Za-z؀-ۿ]/.test(s) || !/\d/.test(s)) return 'استخدم حروفًا وأرقامًا معًا.';
  return '';
}

/* the admin account of earlier versions (e-mail + PBKDF2 hash) becomes the owner account */
function migrateLegacyAdmin(d) {
  let old = null;
  try { old = JSON.parse(safeLS.get(LEGACY_ADMIN) || 'null'); } catch { old = null; }
  if (!old?.owner?.hash) return;
  const email = low(old.owner.email) || ownerEmail();
  if (email && !Object.values(d.users).some((u) => u.email === email)) {
    const u = blank('مدير الموقع', email);
    u.role = 'owner'; u.password = { salt: old.owner.salt, hash: old.owner.hash, iterations: old.owner.iterations || 210000, at: now() };
    d.users[u.id] = u;
  }
  safeLS.remove(LEGACY_ADMIN);
  cache = d; save();
}

/* ---------- accounts & session ---------- */
function blank(name, email) {
  return { id: rid('u'), name: String(name || email.split('@')[0] || 'عضو').slice(0, 60), email, avatar: '', role: 'member', status: 'active', sv: 0, notifications: [], activity: [], createdAt: now(), lastLoginAt: '', trusted: false };
}
const byEmail = (email) => Object.values(db().users).find((u) => u.email === low(email)) || null;
function effectiveRole(u) {
  return u.email && u.email === ownerEmail() ? 'owner' : (u.role || 'member');
}
function publicUser(u) {
  if (!u) return null;
  return { id: u.id, name: u.name, email: u.email, avatar: u.avatar || '', role: effectiveRole(u), providers: ['password'], hasPassword: !!u.password?.hash, githubLogin: '', createdAt: u.createdAt, unread: (u.notifications || []).filter((n) => !n.read).length };
}
const card = (u) => ({ uid: u.id, name: u.name, avatar: u.avatar || '', role: effectiveRole(u) });
function session() {
  let s = null;
  try { s = JSON.parse(safeLS.get(SESSION_KEY) || 'null'); } catch { s = null; }
  if (!s?.uid || Date.parse(s.exp) < Date.now()) return null;
  const u = db().users[s.uid];
  if (!u || u.status === 'banned' || (u.sv || 0) !== (s.sv || 0)) return null;
  return u;
}
const startSession = (u) => safeLS.set(SESSION_KEY, JSON.stringify({ uid: u.id, sv: u.sv || 0, exp: new Date(Date.now() + TTL).toISOString() }));
const endSession = () => safeLS.remove(SESSION_KEY);
function requireUser(roles) {
  const u = session();
  if (!u) fail(401, 'unauthenticated', 'سجّل الدخول أولًا.');
  if (roles && !roles.includes(effectiveRole(u))) fail(403, 'forbidden', 'ليست لديك صلاحية لهذا الإجراء.');
  return u;
}
function audit(u, action, detail = '') {
  db().audit.unshift({ at: now(), uid: u?.id || '', who: u?.name || '', action, detail: String(detail).slice(0, 200) });
  db().audit = db().audit.slice(0, 300);
}
function notify(uid, n) {
  const u = db().users[uid];
  if (!u) return;
  u.notifications = [{ id: rid('n'), at: now(), read: false, ...n }, ...(u.notifications || [])].slice(0, 40);
}
let fails = 0;
const slow = () => (fails >= 3 ? new Promise((r) => setTimeout(r, Math.min(8000, 800 * fails))) : null);

/* ---------- published items people can comment on ---------- */
function target(type, id) {
  if (!TYPES[type] || !/^[\w؀-ۿ.-]{1,90}$/.test(String(id || ''))) fail(400, 'bad_target', 'عنصر غير معروف.');
  const item = (store.published?.collections?.[type] || []).find((x) => x.id === id);
  if (!item || item.deletedAt || ['draft', 'hidden', 'archived', 'review'].includes(item.status)) fail(404, 'no_target', 'هذا العنصر غير متاح للتعليق.');
  const path = type === 'posts' ? `/${item.kind === 'blog' ? 'blog' : 'articles'}/${item.slug || item.id}` : type === 'news' ? `/news/${item.id}` : `/projects/${item.slug || item.id}`;
  return { type, id, title: item.title || '', path, allow: item.comments !== false };
}
const clean = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F‎‏‪-‮]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const view = (c, me) => ({ id: c.id, parent: c.parent || '', body: c.body, status: c.status, at: c.at, author: c.author, mine: !!me && me.id === c.author.uid });
const mySub = (s) => ({ id: s.id, title: s.title, summary: s.summary, tags: s.tags, status: s.status, note: s.note, at: s.at, reviewedAt: s.reviewedAt, postSlug: s.postSlug || '' });
const allComments = () => Object.entries(db().comments).flatMap(([k, d]) => { const [type, itemId] = k.split('/'); return (d.items || []).map((c) => ({ ...c, type, itemId, title: d.title || '', path: d.path || '' })); });
const subsOf = (uid) => Object.values(db().subs).filter((s) => s.author.uid === uid).sort((a, b) => b.at.localeCompare(a.at));

/* ---------- the API ---------- */
export async function deviceApi(path, { method = 'GET', body = {} } = {}) {
  const url = new URL(path, 'http://device.local');
  const parts = url.pathname.replace(/^\/api\//, '').split('/').map((p) => decodeURIComponent(p));
  const [area, ...rest] = parts;
  const q = url.searchParams;
  const d = db();
  const out = await route();
  return out;

  async function route() {
    /* ===== accounts ===== */
    if (area === 'auth') {
      const [act, sub] = rest;
      if (act === 'me' && method === 'GET') {
        const s = settings();
        return { user: publicUser(session()), providers: {}, features: { password: true, device: true }, community: { signup: s.signup, comments: s.comments, likes: s.likes, submissions: s.submissions, moderation: s.moderation } };
      }
      if (act === 'password' && !sub && method === 'POST') {
        await slow();
        const email = low(body.email), pw = String(body.password || '');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !pw) fail(400, 'invalid', 'أدخل البريد الإلكتروني وكلمة المرور.');
        let u = byEmail(email);
        if (!u && email && email === ownerEmail()) {
          // first sign-in of the site owner on this device: the password typed becomes theirs
          const problem = passwordProblem(pw);
          if (problem) fail(400, 'weak', problem);
          u = blank(store.published?.settings?.siteName || 'مدير الموقع', email);
          u.role = 'owner'; u.password = await makePassword(pw);
          d.users[u.id] = u;
          audit(u, 'إنشاء حساب الإدارة على هذا الجهاز');
        } else if (!u || u.status === 'banned' || !(await checkPassword(pw, u.password))) {
          fails++;
          fail(401, 'bad_credentials', 'البريد الإلكتروني أو كلمة المرور غير صحيحة.');
        }
        fails = 0;
        u.lastLoginAt = now();
        if (STAFF.includes(effectiveRole(u))) audit(u, 'دخول', 'بالبريد وكلمة المرور');
        save(); startSession(u);
        return { user: publicUser(u) };
      }
      if (act === 'register' && method === 'POST') {
        const name = clean(body.name, 60).replace(/\n/g, ' '), email = low(body.email), pw = String(body.password || '');
        if (name.length < 2) fail(400, 'invalid', 'اكتب اسمك (حرفان على الأقل).');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) fail(400, 'invalid', 'اكتب بريدًا إلكترونيًا صحيحًا.');
        const problem = passwordProblem(pw);
        if (problem) fail(400, 'weak', problem);
        if (!settings().signup && email !== ownerEmail()) fail(403, 'signup_closed', 'التسجيل مغلق حاليًا.');
        if (byEmail(email)) fail(409, 'taken', 'هذا البريد مسجّل. سجّل الدخول بدل إنشاء حساب.');
        const u = blank(name, email);
        if (email === ownerEmail()) u.role = 'owner';
        u.password = await makePassword(pw);
        u.lastLoginAt = now();
        d.users[u.id] = u;
        save(); startSession(u);
        return { user: publicUser(u) };
      }
      if (act === 'password' && sub === 'change' && method === 'POST') {
        const u = requireUser();
        if (u.password?.hash && !(await checkPassword(String(body.current || ''), u.password))) fail(400, 'bad_current', 'كلمة المرور الحالية غير صحيحة.');
        const problem = passwordProblem(body.next);
        if (problem) fail(400, 'weak', problem);
        u.password = await makePassword(String(body.next));
        u.sv = (u.sv || 0) + 1;
        audit(u, 'تغيير كلمة المرور');
        save(); startSession(u);
        return { ok: true };
      }
      if (act === 'logout' && method === 'POST') { endSession(); return { ok: true }; }
      if (act === 'logout-all' && method === 'POST') {
        const u = requireUser();
        u.sv = (u.sv || 0) + 1; save(); endSession();
        return { ok: true };
      }
    }

    /* ===== comments ===== */
    if (area === 'comments' && !rest.length && method === 'GET') {
      const type = q.get('type'), id = q.get('id');
      const me = session(), s = settings();
      const staff = me && STAFF.includes(effectiveRole(me));
      const items = (d.comments[`${type}/${id}`]?.items || []).filter((c) => c.status === 'approved' || (c.status === 'pending' && (staff || (me && c.author.uid === me.id))));
      const likes = d.likes[`${type}/${id}`] || [];
      return { comments: items.map((c) => view(c, me)), likes: { count: likes.length, mine: !!me && likes.includes(me.id) }, settings: { comments: s.comments, likes: s.likes, moderation: s.moderation } };
    }
    if (area === 'comments' && !rest.length && method === 'POST') {
      const me = requireUser(), s = settings(), role = effectiveRole(me);
      if (!s.comments && !STAFF.includes(role)) fail(403, 'closed', 'التعليقات مغلقة حاليًا.');
      const t = target(body.type, body.id);
      if (!t.allow) fail(403, 'closed', 'التعليقات مغلقة على هذا العنصر.');
      const text = clean(body.body, 2000);
      if (text.length < 2) fail(400, 'invalid', 'اكتب تعليقًا أطول قليلًا.');
      if ((text.match(LINK_RE) || []).length > 2) fail(400, 'invalid', 'التعليق يحتوي روابط كثيرة.');
      const auto = STAFF.includes(role) || s.moderation === 'auto' || (s.moderation === 'first' && me.trusted);
      const doc = d.comments[`${t.type}/${t.id}`] || (d.comments[`${t.type}/${t.id}`] = { items: [] });
      doc.title = t.title; doc.path = t.path;
      const c = { id: rid('c'), parent: '', body: text, status: auto ? 'approved' : 'pending', at: now(), author: card(me) };
      if (body.parent) {
        const p = doc.items.find((x) => x.id === body.parent && x.status === 'approved');
        if (!p) fail(404, 'no_parent', 'التعليق الذي ترد عليه غير موجود.');
        c.parent = p.parent || p.id;
        if (auto && p.author.uid !== me.id) notify(p.author.uid, { kind: 'reply', text: `${me.name} ردّ على تعليقك في «${t.title}».`, link: `${t.path}#c-${c.id}` });
      }
      doc.items.push(c);
      me.activity = [{ type: t.type, id: t.id, cid: c.id, at: c.at, excerpt: text.slice(0, 120), title: t.title, path: t.path }, ...(me.activity || [])].slice(0, 40);
      save();
      return { comment: view(c, me), pending: !auto };
    }
    if (area === 'comments' && rest.length === 3 && method === 'DELETE') {
      const me = requireUser();
      const [type, id, cid] = rest;
      const doc = d.comments[`${type}/${id}`];
      const c = doc?.items.find((x) => x.id === cid);
      if (!c) fail(404, 'not_found', 'التعليق غير موجود.');
      if (c.author.uid !== me.id && !STAFF.includes(effectiveRole(me))) fail(403, 'forbidden', 'لا يمكنك حذف هذا التعليق.');
      doc.items = doc.items.filter((x) => x.id !== cid && x.parent !== cid);
      me.activity = (me.activity || []).filter((a) => a.cid !== cid);
      save();
      return { ok: true };
    }

    /* ===== likes ===== */
    if (area === 'likes' && method === 'POST') {
      const me = requireUser();
      if (!settings().likes) fail(403, 'closed', 'الإعجابات متوقفة حاليًا.');
      const t = target(body.type, body.id);
      const set = new Set(d.likes[`${t.type}/${t.id}`] || []);
      if (set.has(me.id)) set.delete(me.id); else set.add(me.id);
      d.likes[`${t.type}/${t.id}`] = [...set];
      save();
      return { count: set.size, mine: set.has(me.id) };
    }

    /* ===== member articles ===== */
    if (area === 'submissions' && method === 'GET') return { submissions: subsOf(requireUser().id).map(mySub) };
    if (area === 'submissions' && method === 'POST') {
      const me = requireUser();
      if (!settings().submissions && !STAFF.includes(effectiveRole(me))) fail(403, 'closed', 'استقبال المقالات متوقف حاليًا.');
      const s = {
        id: rid('s'), title: clean(body.title, 140).replace(/\n/g, ' '), summary: clean(body.summary, 300).replace(/\n/g, ' '), body: clean(body.body, 40000),
        tags: (Array.isArray(body.tags) ? body.tags : String(body.tags || '').split(/[,،]/)).map((t) => clean(t, 30)).filter(Boolean).slice(0, 6),
        status: 'pending', note: '', at: now(), reviewedAt: '', reviewer: '', author: { ...card(me), email: me.email }
      };
      if (s.title.length < 5) fail(400, 'invalid', 'العنوان قصير جدًا.');
      if (s.body.length < 200) fail(400, 'invalid', 'المقال قصير جدًا (200 حرف على الأقل).');
      d.subs[s.id] = s; save();
      return { submission: mySub(s) };
    }

    /* ===== my account ===== */
    if (area === 'account') {
      const me = requireUser();
      if (!rest.length && method === 'GET') {
        const comments = (me.activity || []).map((a) => { const c = d.comments[`${a.type}/${a.id}`]?.items.find((x) => x.id === a.cid); return c ? { ...a, status: c.status } : null; }).filter(Boolean);
        return { user: publicUser(me), notifications: me.notifications || [], comments, submissions: subsOf(me.id).map(mySub) };
      }
      if (!rest.length && method === 'POST') {
        const name = clean(body.name, 60).replace(/\n/g, ' ');
        if (name.length < 2) fail(400, 'invalid', 'الاسم قصير جدًا.');
        me.name = name; save();
        return { user: publicUser(me) };
      }
      if (rest[0] === 'read' && method === 'POST') { (me.notifications || []).forEach((n) => { n.read = true; }); save(); return { ok: true }; }
      if (!rest.length && method === 'DELETE') {
        if (effectiveRole(me) === 'owner' && me.email === ownerEmail()) fail(400, 'owner', 'لا يمكن حذف حساب صاحب الموقع.');
        removeAccount(me); save(); endSession();
        return { ok: true };
      }
    }

    /* ===== admin ===== */
    if (area === 'admin') {
      const me = requireUser(STAFF);
      const owner = () => { if (effectiveRole(me) !== 'owner') fail(403, 'forbidden', 'هذا القسم لصاحب الموقع فقط.'); };
      const [what, ...args] = rest;
      if (what === 'overview' && method === 'GET') {
        const cs = allComments(), ss = Object.values(d.subs), us = Object.values(d.users), week = Date.now() - 7 * 864e5;
        return {
          comments: { total: cs.length, pending: cs.filter((c) => c.status === 'pending').length, week: cs.filter((c) => Date.parse(c.at) > week).length },
          submissions: { total: ss.length, pending: ss.filter((s) => s.status === 'pending').length },
          users: effectiveRole(me) === 'owner' ? { total: us.length, week: us.filter((u) => Date.parse(u.createdAt) > week).length, banned: us.filter((u) => u.status === 'banned').length } : null,
          settings: settings()
        };
      }
      if (what === 'comments' && !args.length && method === 'GET') {
        const st = q.get('status') || 'all';
        return { comments: allComments().filter((c) => st === 'all' || c.status === st).sort((a, b) => b.at.localeCompare(a.at)) };
      }
      if (what === 'comments' && args.length === 3 && method === 'POST') {
        const [type, id, cid] = args;
        const doc = d.comments[`${type}/${id}`];
        const c = doc?.items.find((x) => x.id === cid);
        if (!c) fail(404, 'not_found', 'التعليق غير موجود.');
        if (body.action === 'reply') {
          const text = clean(body.body, 2000);
          if (text.length < 2) fail(400, 'invalid', 'اكتب الرد.');
          if (c.status === 'pending') c.status = 'approved';
          const r = { id: rid('c'), parent: c.parent || c.id, body: text, status: 'approved', at: now(), author: card(me) };
          doc.items.push(r);
          if (c.author.uid !== me.id) notify(c.author.uid, { kind: 'reply', text: `${me.name} ردّ على تعليقك في «${doc.title}».`, link: `${doc.path}#c-${r.id}` });
          audit(me, 'رد على تعليق', doc.title); save();
          return { ok: true, comment: r };
        }
        if (!['approve', 'hide', 'delete'].includes(body.action)) fail(400, 'bad_action', 'إجراء غير معروف.');
        const was = c.status;
        if (body.action === 'delete') doc.items = doc.items.filter((x) => x.id !== cid && x.parent !== cid);
        else c.status = body.action === 'approve' ? 'approved' : 'hidden';
        if (body.action === 'approve' && was !== 'approved') {
          const au = d.users[c.author.uid];
          if (au) au.trusted = true;
          notify(c.author.uid, { kind: 'approved', text: `نُشر تعليقك على «${doc.title}».`, link: `${doc.path}#c-${cid}` });
        }
        audit(me, { approve: 'نشر تعليق', hide: 'إخفاء تعليق', delete: 'حذف تعليق' }[body.action], `${c.author.name}: ${c.body.slice(0, 60)}`);
        save();
        return { ok: true };
      }
      if (what === 'submissions' && !args.length && method === 'GET') return { submissions: Object.values(d.subs).sort((a, b) => b.at.localeCompare(a.at)) };
      if (what === 'submissions' && args.length === 1 && method === 'POST') {
        const s = d.subs[args[0]];
        if (!s) fail(404, 'not_found', 'المقال غير موجود.');
        if (body.action === 'delete') { delete d.subs[s.id]; audit(me, 'حذف مقال مقترح', s.title); save(); return { ok: true }; }
        if (!['approve', 'reject'].includes(body.action)) fail(400, 'bad_action', 'إجراء غير معروف.');
        s.status = body.action === 'approve' ? 'approved' : 'rejected';
        s.note = clean(body.note, 500); s.reviewedAt = now(); s.reviewer = me.name;
        if (body.postSlug) s.postSlug = String(body.postSlug).slice(0, 120);
        notify(s.author.uid, body.action === 'approve'
          ? { kind: 'submission', text: `وافق ${me.name} على مقالك «${s.title}»، وسيظهر في الموقع مع النشر القادم.${s.note ? ` ملاحظة: ${s.note}` : ''}`, link: s.postSlug ? `/articles/${s.postSlug}` : '/account' }
          : { kind: 'submission', text: `لم يُقبل مقالك «${s.title}» هذه المرة.${s.note ? ` السبب: ${s.note}` : ''}`, link: '/account' });
        audit(me, body.action === 'approve' ? 'قبول مقال مقترح' : 'رفض مقال مقترح', s.title); save();
        return { submission: s };
      }
      if (what === 'users' && !args.length && method === 'GET') {
        owner();
        return { users: Object.values(d.users).map((u) => ({ ...publicUser(u), dbRole: u.role, status: u.status, lastLoginAt: u.lastLoginAt, lastLoginWith: 'password', comments: (u.activity || []).length, envOwner: u.email === ownerEmail() })).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')) };
      }
      if (what === 'users' && args.length === 1) {
        owner();
        const u = d.users[args[0]];
        if (!u) fail(404, 'not_found', 'الحساب غير موجود.');
        if (u.id === me.id) fail(400, 'self', 'لا يمكنك تغيير حسابك من هنا.');
        if (u.email === ownerEmail()) fail(400, 'owner', 'هذا حساب صاحب الموقع.');
        if (method === 'DELETE') { removeAccount(u); audit(me, 'حذف حساب', u.name); save(); return { ok: true }; }
        if (body.role && RANK[body.role]) u.role = body.role;
        if (body.status === 'banned' || body.status === 'active') { if (u.status !== body.status) u.sv = (u.sv || 0) + 1; u.status = body.status; }
        audit(me, 'تعديل حساب', u.name); save();
        return { user: { ...publicUser(u), dbRole: u.role, status: u.status } };
      }
      if (what === 'settings') {
        owner();
        if (method === 'POST') {
          for (const k of ['signup', 'comments', 'likes', 'submissions']) if (k in body) d.settings[k] = !!body[k];
          if (['auto', 'first', 'manual'].includes(body.moderation)) d.settings.moderation = body.moderation;
          audit(me, 'إعدادات المجتمع'); save();
        }
        return { settings: settings() };
      }
      if (what === 'audit' && method === 'GET') { owner(); return { items: d.audit }; }
    }
    fail(404, 'not_found', 'هذه الميزة غير متاحة في هذه النسخة.');
  }
}

function removeAccount(u) {
  const d = db();
  for (const doc of Object.values(d.comments)) (doc.items || []).forEach((c) => { if (c.author.uid === u.id) c.author = { uid: '', name: 'عضو سابق', avatar: '', role: 'member' }; });
  for (const k of Object.keys(d.likes)) d.likes[k] = d.likes[k].filter((x) => x !== u.id);
  for (const s of Object.values(d.subs)) if (s.author.uid === u.id && s.status === 'pending') delete d.subs[s.id];
  delete d.users[u.id];
}
