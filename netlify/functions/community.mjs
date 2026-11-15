// Members' activity and its moderation. Everything that writes needs a signed-in account.
//
//   GET    /api/comments?type=posts|news|projects&id=<item id>   comments + likes of one item
//   POST   /api/comments                 { type, id, body, parent? }
//   DELETE /api/comments/<type>/<id>/<cid>                        (own comment, or staff)
//   POST   /api/likes                    { type, id }             toggles my like
//   GET    /api/submissions                                       my submitted articles
//   POST   /api/submissions              { title, summary, body, tags }
//   GET    /api/account                  my account, notifications, comments, submissions
//   POST   /api/account                  { name }
//   POST   /api/account/read                                      mark notifications read
//   DELETE /api/account                                           delete my account
//
//   staff (owner, editor):
//   GET    /api/admin/overview
//   GET    /api/admin/comments?status=pending|approved|hidden|all
//   POST   /api/admin/comments/<type>/<id>/<cid>   { action: approve|hide|delete|reply, body? }
//   GET    /api/admin/submissions
//   POST   /api/admin/submissions/<sid>            { action: approve|reject|delete, note? }
//   owner only:
//   GET    /api/admin/users      POST /api/admin/users/<uid> { role?, status? }   DELETE /api/admin/users/<uid>
//   GET    /api/admin/settings   POST /api/admin/settings { … }
//   GET    /api/admin/audit
import { db } from '../lib/db.mjs';
import {
  json, errorResponse, HttpError, body, requireSameOrigin, limiter, audit, communitySettings, COMMUNITY_DEFAULTS,
  nowISO, shortId, effectiveRole, adminEmail, RANK, STAFF
} from '../lib/core.mjs';
import {
  getSession, requireUser, publicUser, authorCard, updateUser, getUser, allUsers, deleteUser, notify, clearSessionCookie
} from '../lib/users.mjs';

const TYPES = { posts: 'المقالات', news: 'الأخبار', projects: 'المشاريع' };
const ID_RE = /^[\w؀-ۿ.-]{1,90}$/;
const LINK_RE = /https?:\/\/|www\./gi;
const community = () => db('community');
const cKey = (type, id) => `comments/${type}/${id}`;
const lKey = (type, id) => `likes/${type}/${id}`;
const sKey = (sid) => `sub/${sid}`;

/* ---------- the published site: is this item real and visible? ---------- */
let siteCache = { at: 0, data: null };
async function siteData(origin) {
  if (siteCache.data && Date.now() - siteCache.at < 60_000) return siteCache.data;
  try {
    const r = await fetch(origin + '/data/site.json', { headers: { Accept: 'application/json' } });
    if (r.ok) siteCache = { at: Date.now(), data: await r.json() };
  } catch { /* keep the last copy */ }
  return siteCache.data;
}
async function findTarget(origin, type, id) {
  if (!TYPES[type] || !ID_RE.test(String(id || ''))) throw new HttpError(400, 'bad_target', 'عنصر غير معروف.');
  const data = await siteData(origin);
  if (!data) return { type, id, title: '', path: '' }; // site file unreachable: accept well-formed ids
  const item = (data.collections?.[type] || []).find((x) => x.id === id);
  if (!item || ['draft', 'hidden', 'archived', 'review'].includes(item.status)) throw new HttpError(404, 'no_target', 'هذا العنصر غير متاح للتعليق.');
  const path = type === 'posts' ? `/articles/${item.slug || item.id}` : type === 'news' ? `/news/${item.id}` : `/projects/${item.slug || item.id}`;
  return { type, id, title: item.title || '', path, allowComments: item.comments !== false };
}

/* ---------- text checks ---------- */
function cleanText(s, max) {
  return String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F‎‏‪-‮]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}
function commentProblem(text) {
  if (text.length < 2) return 'اكتب تعليقًا أطول قليلًا.';
  if ((text.match(LINK_RE) || []).length > 2) return 'التعليق يحتوي روابط كثيرة.';
  if (/(.)\1{14,}/.test(text)) return 'التعليق يحتوي تكرارًا غير مقبول.';
  return '';
}
const viewComment = (c, me) => ({
  id: c.id, parent: c.parent || '', body: c.status === 'hidden' ? '' : c.body, status: c.status, at: c.at,
  author: c.author, mine: !!me && me.id === c.author.uid
});
async function likesOf(type, id, me) {
  const l = (await (await community()).get(lKey(type, id))) || { users: [] };
  return { count: l.users.length, mine: !!me && l.users.includes(me.id) };
}

export default async (req) => {
  const url = new URL(req.url);
  const origin = url.origin;
  const parts = url.pathname.replace(/^\/api\//, '').split('/').map((p) => decodeURIComponent(p));
  const [area, ...rest] = parts;
  const m = req.method;
  try {
    if (m !== 'GET') requireSameOrigin(req);

    /* ================= comments ================= */
    if (area === 'comments' && !rest.length && m === 'GET') {
      const type = url.searchParams.get('type'), id = url.searchParams.get('id');
      if (!TYPES[type] || !ID_RE.test(id || '')) throw new HttpError(400, 'bad_target', 'عنصر غير معروف.');
      const me = await getSession(req);
      const settings = await communitySettings();
      const doc = (await (await community()).get(cKey(type, id))) || { items: [] };
      const isStaff = me && STAFF.includes(me.role);
      const items = doc.items.filter((c) => c.status === 'approved' || (me && c.author.uid === me.id && c.status === 'pending') || (isStaff && c.status === 'pending'));
      return json({ comments: items.map((c) => viewComment(c, me)), likes: await likesOf(type, id, me), settings: { comments: settings.comments, likes: settings.likes, moderation: settings.moderation } });
    }

    if (area === 'comments' && !rest.length && m === 'POST') {
      const me = await requireUser(req);
      const settings = await communitySettings();
      if (!settings.comments && !STAFF.includes(me.role)) throw new HttpError(403, 'closed', 'التعليقات مغلقة حاليًا.');
      const input = await body(req, 16 * 1024);
      const target = await findTarget(origin, input.type, input.id);
      if (target.allowComments === false) throw new HttpError(403, 'closed', 'التعليقات مغلقة على هذا العنصر.');
      const text = cleanText(input.body, 2000);
      const problem = commentProblem(text);
      if (problem) throw new HttpError(400, 'invalid', problem);
      if (!STAFF.includes(me.role)) {
        await limiter('comment10:' + me.id, 5, 600, 'أرسلت تعليقات كثيرة خلال وقت قصير. انتظر قليلًا.').hit();
        await limiter('commentDay:' + me.id, 40, 86400, 'وصلت إلى حد التعليقات اليومي.').hit();
      }
      const auto = STAFF.includes(me.role) || settings.moderation === 'auto' || (settings.moderation === 'first' && me.trusted);
      const c = { id: shortId('c'), parent: '', body: text, status: auto ? 'approved' : 'pending', at: nowISO(), author: authorCard(me) };
      let parentAuthor = '';
      await (await community()).update(cKey(target.type, target.id), (doc) => {
        doc = doc || { items: [], title: target.title, path: target.path };
        if (input.parent) {
          const p = doc.items.find((x) => x.id === input.parent && x.status === 'approved');
          if (!p) throw new HttpError(404, 'no_parent', 'التعليق الذي ترد عليه غير موجود.');
          c.parent = p.parent || p.id; // one level of replies
          parentAuthor = p.author.uid;
        }
        if (doc.items.length >= 800) throw new HttpError(409, 'full', 'وصل هذا العنصر إلى الحد الأقصى للتعليقات.');
        doc.title = target.title || doc.title; doc.path = target.path || doc.path;
        doc.items.push(c);
        return doc;
      });
      await updateUser(me.id, (u) => { u.activity = [{ type: target.type, id: target.id, cid: c.id, at: c.at, excerpt: text.slice(0, 120), title: target.title, path: target.path }, ...(u.activity || [])].slice(0, 40); });
      if (auto && parentAuthor && parentAuthor !== me.id) {
        await notify(parentAuthor, { kind: 'reply', text: `${me.name} ردّ على تعليقك${target.title ? ` في «${target.title}»` : ''}.`, link: target.path ? `${target.path}#c-${c.id}` : '' });
      }
      return json({ comment: viewComment(c, me), pending: !auto }, 201);
    }

    if (area === 'comments' && rest.length === 3 && m === 'DELETE') {
      const me = await requireUser(req);
      const [type, id, cid] = rest;
      if (!TYPES[type] || !ID_RE.test(id)) throw new HttpError(400, 'bad_target', 'عنصر غير معروف.');
      let found = false;
      await (await community()).update(cKey(type, id), (doc) => {
        const c = doc?.items.find((x) => x.id === cid);
        if (!c) return undefined;
        if (c.author.uid !== me.id && !STAFF.includes(me.role)) throw new HttpError(403, 'forbidden', 'لا يمكنك حذف هذا التعليق.');
        found = true;
        doc.items = doc.items.filter((x) => x.id !== cid && x.parent !== cid);
        return doc;
      });
      if (!found) throw new HttpError(404, 'not_found', 'التعليق غير موجود.');
      await updateUser(me.id, (u) => { u.activity = (u.activity || []).filter((a) => a.cid !== cid); });
      return json({ ok: true });
    }

    /* ================= likes ================= */
    if (area === 'likes' && m === 'POST') {
      const me = await requireUser(req);
      const settings = await communitySettings();
      if (!settings.likes) throw new HttpError(403, 'closed', 'الإعجابات متوقفة حاليًا.');
      const input = await body(req, 2048);
      const target = await findTarget(origin, input.type, input.id);
      await limiter('like:' + me.id, 60, 600).hit();
      let mine = false;
      const doc = await (await community()).update(lKey(target.type, target.id), (cur) => {
        const users = new Set(cur?.users || []);
        if (users.has(me.id)) users.delete(me.id); else users.add(me.id);
        mine = users.has(me.id);
        return { users: [...users], title: target.title, path: target.path };
      });
      return json({ count: doc.users.length, mine });
    }

    /* ================= article submissions ================= */
    if (area === 'submissions' && m === 'GET') {
      const me = await requireUser(req);
      return json({ submissions: (await submissionsOf(me.id)).map((s) => mySubmission(s)) });
    }
    if (area === 'submissions' && m === 'POST') {
      const me = await requireUser(req);
      const settings = await communitySettings();
      if (!settings.submissions && !STAFF.includes(me.role)) throw new HttpError(403, 'closed', 'استقبال المقالات متوقف حاليًا.');
      const input = await body(req, 120 * 1024);
      const s = {
        id: shortId('s'),
        title: cleanText(input.title, 140).replace(/\n/g, ' '),
        summary: cleanText(input.summary, 300).replace(/\n/g, ' '),
        body: cleanText(input.body, 40000),
        tags: (Array.isArray(input.tags) ? input.tags : String(input.tags || '').split(/[,،]/)).map((t) => cleanText(t, 30)).filter(Boolean).slice(0, 6),
        status: 'pending', note: '', at: nowISO(), reviewedAt: '', reviewer: '',
        author: { ...authorCard(me), email: me.email || '' }
      };
      if (s.title.length < 5) throw new HttpError(400, 'invalid', 'العنوان قصير جدًا.');
      if (s.body.length < 200) throw new HttpError(400, 'invalid', 'المقال قصير جدًا (200 حرف على الأقل).');
      if ((s.body.match(LINK_RE) || []).length > 15) throw new HttpError(400, 'invalid', 'المقال يحتوي روابط كثيرة.');
      if (!STAFF.includes(me.role)) await limiter('submit:' + me.id, 3, 86400, 'يمكنك إرسال 3 مقالات في اليوم على الأكثر.').hit();
      await (await community()).set(sKey(s.id), s);
      return json({ submission: mySubmission(s) }, 201);
    }

    /* ================= my account ================= */
    if (area === 'account' && !rest.length && m === 'GET') {
      const me = await requireUser(req);
      const comments = await currentStatuses(me.activity || []);
      return json({ user: publicUser(me), notifications: me.notifications || [], comments, submissions: (await submissionsOf(me.id)).map((s) => mySubmission(s)) });
    }
    if (area === 'account' && !rest.length && m === 'POST') {
      const me = await requireUser(req);
      const input = await body(req, 2048);
      const name = cleanText(input.name, 60).replace(/\n/g, ' ');
      if (name.length < 2) throw new HttpError(400, 'invalid', 'الاسم قصير جدًا.');
      await limiter('profile:' + me.id, 10, 3600).hit();
      const u = await updateUser(me.id, (x) => { x.name = name; });
      return json({ user: publicUser({ ...u, role: effectiveRole(u) }) });
    }
    if (area === 'account' && rest[0] === 'read' && m === 'POST') {
      const me = await requireUser(req);
      await updateUser(me.id, (x) => { (x.notifications || []).forEach((n) => { n.read = true; }); });
      return json({ ok: true });
    }
    if (area === 'account' && !rest.length && m === 'DELETE') {
      const me = await requireUser(req);
      if (adminEmail() && (me.emails || []).includes(adminEmail())) throw new HttpError(400, 'owner', 'لا يمكن حذف حساب صاحب الموقع.');
      await removeAccount(me);
      return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
    }

    /* ================= admin ================= */
    if (area === 'admin') {
      const me = await requireUser(req, STAFF);
      const owner = () => { if (me.role !== 'owner') throw new HttpError(403, 'forbidden', 'هذا القسم لصاحب الموقع فقط.'); };
      const [what, ...args] = rest;

      if (what === 'overview' && m === 'GET') {
        const [comments, subs, users] = await Promise.all([allComments(), allSubmissions(), me.role === 'owner' ? allUsers() : Promise.resolve(null)]);
        const week = Date.now() - 7 * 86400e3;
        return json({
          comments: { total: comments.length, pending: comments.filter((c) => c.status === 'pending').length, week: comments.filter((c) => Date.parse(c.at) > week).length },
          submissions: { total: subs.length, pending: subs.filter((s) => s.status === 'pending').length },
          users: users && { total: users.length, week: users.filter((u) => Date.parse(u.createdAt) > week).length, banned: users.filter((u) => u.status === 'banned').length },
          settings: await communitySettings()
        });
      }

      if (what === 'comments' && !args.length && m === 'GET') {
        const st = url.searchParams.get('status') || 'all';
        const list = (await allComments()).filter((c) => st === 'all' || c.status === st).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 500);
        return json({ comments: list });
      }
      if (what === 'comments' && args.length === 3 && m === 'POST') {
        const [type, id, cid] = args;
        if (!TYPES[type] || !ID_RE.test(id)) throw new HttpError(400, 'bad_target', 'عنصر غير معروف.');
        const input = await body(req, 16 * 1024);
        const act = input.action;
        let c0 = null, doc0 = null;
        if (act === 'reply') {
          const text = cleanText(input.body, 2000);
          if (text.length < 2) throw new HttpError(400, 'invalid', 'اكتب الرد.');
          const reply = { id: shortId('c'), parent: '', body: text, status: 'approved', at: nowISO(), author: authorCard(me) };
          await (await community()).update(cKey(type, id), (doc) => {
            const p = doc?.items.find((x) => x.id === cid);
            if (!p) throw new HttpError(404, 'not_found', 'التعليق غير موجود.');
            if (p.status === 'pending') p.status = 'approved';
            reply.parent = p.parent || p.id; c0 = p; doc0 = doc;
            doc.items.push(reply);
            return doc;
          });
          if (c0.author.uid !== me.id) await notify(c0.author.uid, { kind: 'reply', text: `${me.name} ردّ على تعليقك${doc0.title ? ` في «${doc0.title}»` : ''}.`, link: doc0.path ? `${doc0.path}#c-${reply.id}` : '' });
          await audit(me, 'رد على تعليق', doc0.title || id);
          return json({ ok: true, comment: reply });
        }
        if (!['approve', 'hide', 'delete'].includes(act)) throw new HttpError(400, 'bad_action', 'إجراء غير معروف.');
        await (await community()).update(cKey(type, id), (doc) => {
          const c = doc?.items.find((x) => x.id === cid);
          if (!c) throw new HttpError(404, 'not_found', 'التعليق غير موجود.');
          c0 = { ...c }; doc0 = doc;
          if (act === 'delete') doc.items = doc.items.filter((x) => x.id !== cid && x.parent !== cid);
          else c.status = act === 'approve' ? 'approved' : 'hidden';
          return doc;
        });
        if (act === 'approve' && c0.status !== 'approved') {
          await updateUser(c0.author.uid, (u) => { u.trusted = true; });
          await notify(c0.author.uid, { kind: 'approved', text: `نُشر تعليقك${doc0.title ? ` على «${doc0.title}»` : ''}.`, link: doc0.path ? `${doc0.path}#c-${cid}` : '' });
        }
        await audit(me, { approve: 'نشر تعليق', hide: 'إخفاء تعليق', delete: 'حذف تعليق' }[act], `${c0.author.name}: ${c0.body.slice(0, 60)}`);
        return json({ ok: true });
      }

      if (what === 'submissions' && !args.length && m === 'GET') {
        return json({ submissions: (await allSubmissions()).sort((a, b) => b.at.localeCompare(a.at)) });
      }
      if (what === 'submissions' && args.length === 1 && m === 'POST') {
        const input = await body(req, 8 * 1024);
        const sid = args[0];
        const act = input.action;
        const store = await community();
        if (act === 'delete') {
          const s = await store.get(sKey(sid));
          if (!s) throw new HttpError(404, 'not_found', 'المقال غير موجود.');
          await store.del(sKey(sid));
          await audit(me, 'حذف مقال مقترح', s.title);
          return json({ ok: true });
        }
        if (!['approve', 'reject'].includes(act)) throw new HttpError(400, 'bad_action', 'إجراء غير معروف.');
        const s = await store.update(sKey(sid), (cur) => {
          if (!cur) throw new HttpError(404, 'not_found', 'المقال غير موجود.');
          cur.status = act === 'approve' ? 'approved' : 'rejected';
          cur.note = cleanText(input.note, 500);
          cur.reviewedAt = nowISO(); cur.reviewer = me.name;
          if (input.postSlug) cur.postSlug = String(input.postSlug).slice(0, 120);
          return cur;
        });
        await notify(s.author.uid, act === 'approve'
          ? { kind: 'submission', text: `وافق ${me.name} على مقالك «${s.title}»، وسيظهر في الموقع مع النشر القادم.${s.note ? ` ملاحظة: ${s.note}` : ''}`, link: s.postSlug ? `/articles/${s.postSlug}` : '/account' }
          : { kind: 'submission', text: `لم يُقبل مقالك «${s.title}» هذه المرة.${s.note ? ` السبب: ${s.note}` : ''}`, link: '/account' });
        await audit(me, act === 'approve' ? 'قبول مقال مقترح' : 'رفض مقال مقترح', s.title);
        return json({ submission: s });
      }

      if (what === 'users' && !args.length && m === 'GET') {
        owner();
        const users = await allUsers();
        return json({ users: users.map((u) => ({ ...publicUser(u), role: effectiveRole(u), dbRole: u.role, status: u.status, lastLoginAt: u.lastLoginAt, lastLoginWith: u.lastLoginWith, comments: (u.activity || []).length, envOwner: !!adminEmail() && (u.emails || []).includes(adminEmail()) })).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')) });
      }
      if (what === 'users' && args.length === 1 && (m === 'POST' || m === 'DELETE')) {
        owner();
        const target = await getUser(args[0]);
        if (!target) throw new HttpError(404, 'not_found', 'الحساب غير موجود.');
        if (target.id === me.id) throw new HttpError(400, 'self', 'لا يمكنك تغيير حسابك من هنا.');
        if (adminEmail() && (target.emails || []).includes(adminEmail())) throw new HttpError(400, 'owner', 'هذا حساب صاحب الموقع.');
        if (m === 'DELETE') {
          await removeAccount(target);
          await audit(me, 'حذف حساب', target.name);
          return json({ ok: true });
        }
        const input = await body(req, 2048);
        const u = await updateUser(target.id, (x) => {
          if (input.role && RANK[input.role]) x.role = input.role;
          if (input.status === 'banned' || input.status === 'active') { if (x.status !== input.status) x.sv = (x.sv || 0) + 1; x.status = input.status; }
        });
        await audit(me, 'تعديل حساب', `${u.name}: ${input.role ? 'الدور ← ' + input.role : ''}${input.status ? ' الحالة ← ' + input.status : ''}`);
        return json({ user: { ...publicUser(u), role: effectiveRole(u), dbRole: u.role, status: u.status } });
      }

      if (what === 'settings') {
        owner();
        if (m === 'GET') return json({ settings: await communitySettings() });
        if (m === 'POST') {
          const input = await body(req, 2048);
          const next = {};
          for (const k of ['signup', 'comments', 'likes', 'submissions']) if (k in input) next[k] = !!input[k];
          if (['auto', 'first', 'manual'].includes(input.moderation)) next.moderation = input.moderation;
          const saved = await (await db('meta')).update('community', (cur) => ({ ...COMMUNITY_DEFAULTS, ...(cur || {}), ...next }));
          await audit(me, 'إعدادات المجتمع', Object.entries(next).map(([k, v]) => `${k}=${v}`).join('، '));
          return json({ settings: saved });
        }
      }

      if (what === 'audit' && m === 'GET') {
        owner();
        return json({ items: ((await (await db('meta')).get('audit')) || { items: [] }).items });
      }
    }

    return json({ error: 'not_found' }, 404);
  } catch (e) {
    return errorResponse(e);
  }
};

/* ---------- helpers ---------- */
async function allComments() {
  const store = await community();
  const keys = await store.keys('comments/');
  const docs = await Promise.all(keys.map(async (k) => [k, await store.get(k)]));
  return docs.flatMap(([k, d]) => {
    const [, type, id] = k.split('/');
    return (d?.items || []).map((c) => ({ ...c, type, itemId: id, title: d.title || '', path: d.path || '' }));
  });
}
async function allSubmissions() {
  const store = await community();
  const keys = await store.keys('sub/');
  return (await Promise.all(keys.map((k) => store.get(k)))).filter(Boolean);
}
async function submissionsOf(uid) {
  return (await allSubmissions()).filter((s) => s.author.uid === uid).sort((a, b) => b.at.localeCompare(a.at));
}
const mySubmission = (s) => ({ id: s.id, title: s.title, summary: s.summary, tags: s.tags, status: s.status, note: s.note, at: s.at, reviewedAt: s.reviewedAt, postSlug: s.postSlug || '' });
/** my recent comments with their current status */
async function currentStatuses(activity) {
  const store = await community();
  const docs = new Map();
  for (const a of activity) {
    const k = cKey(a.type, a.id);
    if (!docs.has(k)) docs.set(k, await store.get(k));
  }
  return activity.map((a) => {
    const c = docs.get(cKey(a.type, a.id))?.items.find((x) => x.id === a.cid);
    return c ? { ...a, status: c.status } : null;
  }).filter(Boolean);
}
/** delete an account; its comments stay but lose the name (privacy), pending submissions go */
async function removeAccount(u) {
  const store = await community();
  const targets = new Set((u.activity || []).map((a) => cKey(a.type, a.id)));
  for (const k of targets) {
    await store.update(k, (doc) => {
      if (!doc) return undefined;
      doc.items.forEach((c) => { if (c.author.uid === u.id) c.author = { uid: '', name: 'عضو سابق', avatar: '', role: 'member' }; });
      return doc;
    });
  }
  for (const s of await submissionsOf(u.id)) if (s.status === 'pending') await store.del(sKey(s.id));
  await deleteUser(u);
}

export const config = {
  path: ['/api/comments', '/api/comments/*', '/api/likes', '/api/submissions', '/api/account', '/api/account/*', '/api/admin/*']
};
