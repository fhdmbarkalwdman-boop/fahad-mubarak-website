// Contests and the question of the day. The answer keys stay here (Netlify Blobs, store "play");
// visitors only ever receive questions without answers, and every score is computed on the server.
//
//   GET  /api/play/contests                       published contests (+ my participation)
//   GET  /api/play/contests/<id>                  one contest; after the end: ranking, winners, answers
//   POST /api/play/contests/<id>/start            (signed in) starts my attempt → questions + deadline
//   POST /api/play/contests/<id>/submit { answers }   (signed in) graded here, once
//   GET  /api/play/daily                          the open question of the day (+ my answer), and the last closed one
//   GET  /api/play/daily/history                  closed questions with answers, statistics, winners
//   POST /api/play/daily/<id>/answer { choice }   (signed in) one answer per account
//
//   staff (owner, editor):
//   GET    /api/play/admin/contests               POST /api/play/admin/contests { contest }
//   DELETE /api/play/admin/contests/<id>
//   GET    /api/play/admin/contests/<id>/entries  POST /api/play/admin/contests/<id>/winners { uids } | { top }
//   DELETE /api/play/admin/contests/<id>/entries/<uid>
//   GET    /api/play/admin/daily                  POST /api/play/admin/daily { question }
//   DELETE /api/play/admin/daily/<id>             GET /api/play/admin/daily/<id>/answers
//   POST   /api/play/admin/daily/<id>/status { status }
//   POST   /api/play/admin/daily/<id>/draw { redraw? }     random winner among the correct answers
//   GET    /api/play/admin/winners                the winners log
import { randomInt } from 'node:crypto';
import { db } from '../lib/db.mjs';
import { json, errorResponse, HttpError, body, requireSameOrigin, limiter, audit, nowISO } from '../lib/core.mjs';
import { getSession, requireUser, requireStaff, notify, getUser } from '../lib/users.mjs';
import {
  RuleError, cleanContest, publicContest, contestState, gradeContest, deadlineOf, GRACE_MS, rankEntries, publicQuestion,
  cleanDaily, dailyState, currentDaily, publicDaily, cleanAnswer, isRight, drawWinner, dailyStats, DAILY_STATUS
} from '../../js/core/playlogic.js';

const ID_RE = /^[\w-]{3,60}$/;
const play = () => db('play');
const cK = (id) => 'contest/' + id, eK = (id) => 'entries/' + id, dK = (id) => 'daily/' + id, aK = (id) => 'dans/' + id;
const wrap = (e) => (e instanceof RuleError ? new HttpError(e.status, e.code, e.message) : e);

async function all(prefix) {
  const s = await play();
  return (await Promise.all((await s.keys(prefix)).map((k) => s.get(k)))).filter(Boolean);
}
const entriesOf = async (id) => ((await (await play()).get(eK(id))) || { items: [] }).items;
const answersOf = async (id) => ((await (await play()).get(aK(id))) || { items: [] }).items;
async function logWinner(w) {
  await (await play()).update('winners', (cur) => ({ items: [{ at: nowISO(), ...w }, ...(cur?.items || [])].slice(0, 500) }));
}
async function contestOr404(id, { published = true } = {}) {
  if (!ID_RE.test(id || '')) throw new HttpError(404, 'not_found', 'المسابقة غير موجودة.');
  const c = await (await play()).get(cK(id));
  if (!c || (published && !c.published)) throw new HttpError(404, 'not_found', 'المسابقة غير موجودة.');
  return c;
}
async function dailyOr404(id) {
  if (!ID_RE.test(id || '')) throw new HttpError(404, 'not_found', 'السؤال غير موجود.');
  const q = await (await play()).get(dK(id));
  if (!q) throw new HttpError(404, 'not_found', 'السؤال غير موجود.');
  return q;
}

export default async (req, context) => {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/play\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [area, id, act, sub] = parts;
  const method = req.method;
  try {
    if (method !== 'GET') requireSameOrigin(req);

    /* ================= contests (public) ================= */
    if (area === 'contests') {
      const me = await getSession(req);
      if (!id && method === 'GET') {
        const list = (await all('contest/')).filter((c) => c.published);
        const out = await Promise.all(list.map(async (c) => publicContest(c, { entries: c.kind === 'internal' ? await entriesOf(c.id) : null, me: me?.id })));
        const order = { active: 0, upcoming: 1, ended: 2 };
        out.sort((a, b) => (order[a.state] - order[b.state]) || String(b.startAt || b.updatedAt).localeCompare(String(a.startAt || a.updatedAt)));
        return json({ contests: out.map(({ board, questions, winners, ...x }) => x) });
      }
      const c = await contestOr404(id);
      if (!act && method === 'GET') return json({ contest: publicContest(c, { entries: c.kind === 'internal' ? await entriesOf(c.id) : null, me: me?.id }) });
      if (c.kind !== 'internal') throw new HttpError(400, 'external', 'هذه مسابقة خارجية؛ المشاركة من رابطها.');
      const u = await requireUser(req);
      if (act === 'start' && method === 'POST') {
        if (contestState(c) !== 'active') throw new HttpError(409, 'not_active', contestState(c) === 'upcoming' ? 'المسابقة لم تبدأ بعد.' : 'انتهت المسابقة.');
        await limiter('play-start:' + u.id, 20, 600).hit();
        let entry;
        await (await play()).update(eK(c.id), (cur) => {
          const items = cur?.items || [];
          entry = items.find((e) => e.uid === u.id);
          if (entry) return undefined;
          entry = { uid: u.id, name: u.name, startedAt: nowISO(), submittedAt: '', score: 0, max: 0, seconds: null, answers: null };
          return { items: [...items, entry] };
        });
        if (entry.submittedAt) throw new HttpError(409, 'already', 'شاركت في هذه المسابقة من قبل.');
        const deadline = deadlineOf(c, entry.startedAt);
        if (deadline && Date.now() > deadline + GRACE_MS) throw new HttpError(409, 'time_up', 'انتهى الوقت المسموح لمحاولتك.');
        return json({ startedAt: entry.startedAt, deadline: deadline ? new Date(deadline).toISOString() : '', now: nowISO(), questions: c.questions.map((q) => publicQuestion(q)) });
      }
      if (act === 'submit' && method === 'POST') {
        const { answers = {} } = await body(req, 64 * 1024);
        if (typeof answers !== 'object' || Array.isArray(answers)) throw new HttpError(400, 'invalid', 'إجابات غير صالحة.');
        let result, late = false, again = false;
        await (await play()).update(eK(c.id), (cur) => {
          const items = cur?.items || [];
          const e = items.find((x) => x.uid === u.id);
          if (!e) throw new HttpError(409, 'not_started', 'ابدأ المسابقة أولًا.');
          if (e.submittedAt) { again = true; return undefined; }
          const deadline = deadlineOf(c, e.startedAt);
          if (deadline && Date.now() > deadline + GRACE_MS) late = true;
          const g = gradeContest(c, late ? {} : answers);
          result = g;
          Object.assign(e, { submittedAt: nowISO(), score: g.score, max: g.max, seconds: Math.max(0, Math.round((Date.now() - Date.parse(e.startedAt)) / 1000)), answers: Object.fromEntries(Object.entries(g.detail).map(([k, v]) => [k, v.answer])), late });
          return { items };
        });
        if (again) throw new HttpError(409, 'already', 'أرسلت إجاباتك من قبل.');
        return json({ ok: true, late, ...(c.showScore ? { score: result.score, max: result.max, right: result.right } : {}), showResultsAfterEnd: !!c.showResults, endAt: c.endAt });
      }
    }

    /* ================= question of the day (public) ================= */
    if (area === 'daily') {
      const me = await getSession(req);
      if (!id && method === 'GET') {
        const list = await all('daily/');
        const cur = currentDaily(list);
        const closed = list.filter((q) => dailyState(q) === 'closed').sort((a, b) => String(b.closeAt || b.updatedAt).localeCompare(String(a.closeAt || a.updatedAt)))[0];
        return json({
          current: cur ? publicDaily(cur, { answers: await answersOf(cur.id), me: me?.id }) : null,
          last: closed ? publicDaily(closed, { answers: await answersOf(closed.id), me: me?.id }) : null
        });
      }
      if (id === 'history' && method === 'GET') {
        const list = (await all('daily/')).filter((q) => dailyState(q) === 'closed').sort((a, b) => String(b.publishAt).localeCompare(String(a.publishAt))).slice(0, 30);
        return json({ items: await Promise.all(list.map(async (q) => publicDaily(q, { answers: await answersOf(q.id), me: me?.id }))) });
      }
      if (act === 'answer' && method === 'POST') {
        const u = await requireUser(req);
        const q = await dailyOr404(id);
        if (dailyState(q) !== 'open') throw new HttpError(409, 'closed', 'هذا السؤال غير متاح للإجابة الآن.');
        await limiter('daily:' + u.id, 30, 600).hit();
        const { choice } = await body(req, 4096);
        const pick = cleanAnswer(q, choice);
        if (!pick.length) throw new HttpError(400, 'invalid', 'اختر إجابة.');
        let dup = false;
        await (await play()).update(aK(q.id), (cur) => {
          const items = cur?.items || [];
          if (items.some((a) => a.uid === u.id)) { dup = true; return undefined; }
          return { items: [...items, { uid: u.id, name: u.name, choice: pick, correct: isRight(q, pick), at: nowISO() }] };
        });
        if (dup) throw new HttpError(409, 'already', 'أجبت عن هذا السؤال من قبل.');
        return json({ ok: true, choice: pick });
      }
    }

    /* ================= control panel ================= */
    if (area === 'admin') {
      const staff = await requireStaff(req);
      const [, what, xid, xact, xsub] = parts;
      const s = await play();
      if (what === 'contests') {
        if (!xid && method === 'GET') {
          const list = await all('contest/');
          const out = await Promise.all(list.map(async (c) => { const items = c.kind === 'internal' ? await entriesOf(c.id) : []; return { ...c, stateNow: contestState(c), entries: items.filter((e) => e.submittedAt).length, started: items.length }; }));
          return json({ contests: out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) });
        }
        if (!xid && method === 'POST') {
          const { contest = {} } = await body(req, 256 * 1024);
          const prev = contest.id && ID_RE.test(contest.id) ? await s.get(cK(contest.id)) : null;
          const c = cleanContest(contest, prev);
          await s.set(cK(c.id), c);
          await audit(staff, prev ? 'تعديل مسابقة' : 'إنشاء مسابقة', c.title);
          return json({ contest: { ...c, stateNow: contestState(c) } });
        }
        const c = await contestOr404(xid, { published: false });
        if (!xact && method === 'DELETE') {
          await s.del(cK(c.id)); await s.del(eK(c.id));
          await audit(staff, 'حذف مسابقة', c.title);
          return json({ ok: true });
        }
        if (xact === 'entries' && !xsub && method === 'GET') {
          const users = await Promise.all((await entriesOf(c.id)).map(async (e) => ({ e, u: await getUser(e.uid) })));
          const ranked = rankEntries(users.map(({ e }) => e));
          const email = Object.fromEntries(users.map(({ e, u }) => [e.uid, staff.role === 'owner' ? u?.email || '' : ''])); // e-mails: the owner only
          return json({
            contest: { ...c, stateNow: contestState(c) },
            entries: ranked.map((e) => ({ uid: e.uid, name: e.name, email: email[e.uid], score: e.score, max: e.max, seconds: e.seconds, startedAt: e.startedAt, submittedAt: e.submittedAt, rank: e.rank, late: !!e.late, winner: c.winners.includes(e.uid) })),
            unfinished: users.filter(({ e }) => !e.submittedAt).map(({ e }) => ({ uid: e.uid, name: e.name, startedAt: e.startedAt }))
          });
        }
        if (xact === 'entries' && xsub && method === 'DELETE') {
          await s.update(eK(c.id), (cur) => ({ items: (cur?.items || []).filter((e) => e.uid !== xsub) }));
          if (c.winners.includes(xsub)) { c.winners = c.winners.filter((w) => w !== xsub); await s.set(cK(c.id), c); }
          await audit(staff, 'حذف مشاركة من مسابقة', c.title);
          return json({ ok: true });
        }
        if (xact === 'winners' && method === 'POST') {
          const { uids, top } = await body(req, 16 * 1024);
          const ranked = rankEntries(await entriesOf(c.id));
          let pick;
          if (Array.isArray(uids)) pick = [...new Set(uids.map(String))].filter((u) => ranked.some((e) => e.uid === u)).slice(0, 50);
          else { const n = Math.max(0, Math.min(50, Number(top) || c.winnersCount || 0)); pick = ranked.filter((e) => e.rank <= n && e.score > 0).map((e) => e.uid); }
          const added = pick.filter((u) => !c.winners.includes(u));
          c.winners = pick; c.updatedAt = nowISO();
          await s.set(cK(c.id), c);
          for (const uid of added) {
            const e = ranked.find((x) => x.uid === uid);
            await logWinner({ type: 'contest', refId: c.id, title: c.title, uid, name: e.name, detail: `المركز ${e.rank} · ${e.score} من ${e.max}`, by: staff.name });
            await notify(uid, { kind: 'win', text: `مبروك! فزت في مسابقة «${c.title}».`, link: `/contests/${c.id}` });
          }
          await audit(staff, 'تحديد الفائزين', `${c.title} (${pick.length})`);
          return json({ winners: c.winners });
        }
      }
      if (what === 'daily') {
        if (!xid && method === 'GET') {
          const list = await all('daily/');
          const out = await Promise.all(list.map(async (q) => { const ans = await answersOf(q.id); return { ...q, stateNow: dailyState(q), stats: dailyStats(q, ans) }; }));
          return json({ questions: out.sort((a, b) => String(b.publishAt).localeCompare(String(a.publishAt))) });
        }
        if (!xid && method === 'POST') {
          const { question = {} } = await body(req, 64 * 1024);
          const prev = question.id && ID_RE.test(question.id) ? await s.get(dK(question.id)) : null;
          if (prev && (await answersOf(prev.id)).length) {
            // answers exist: the options and the right answer can no longer change (it would be unfair)
            const same = JSON.stringify(prev.options) === JSON.stringify(question.options || prev.options) && JSON.stringify(prev.correct) === JSON.stringify((question.correct || prev.correct).map(Number).sort((a, b) => a - b));
            if (!same) throw new HttpError(409, 'locked', 'وصلت إجابات على هذا السؤال؛ لا يمكن تغيير الخيارات أو الإجابة الصحيحة الآن.');
          }
          const q = cleanDaily(question, prev);
          await s.set(dK(q.id), q);
          await audit(staff, prev ? 'تعديل سؤال اليوم' : 'إضافة سؤال اليوم', q.text.slice(0, 80));
          return json({ question: { ...q, stateNow: dailyState(q) } });
        }
        const q = await dailyOr404(xid);
        if (!xact && method === 'DELETE') {
          await s.del(dK(q.id)); await s.del(aK(q.id));
          await audit(staff, 'حذف سؤال اليوم', q.text.slice(0, 80));
          return json({ ok: true });
        }
        if (xact === 'answers' && method === 'GET') {
          const ans = await answersOf(q.id);
          const withMail = await Promise.all(ans.map(async (a) => ({ ...a, email: staff.role === 'owner' ? (await getUser(a.uid))?.email || '' : '' })));
          return json({ question: { ...q, stateNow: dailyState(q) }, answers: withMail, stats: dailyStats(q, ans) });
        }
        if (xact === 'status' && method === 'POST') {
          const { status } = await body(req, 1024);
          if (!DAILY_STATUS.includes(status)) throw new HttpError(400, 'invalid', 'حالة غير معروفة.');
          q.status = status; q.updatedAt = nowISO();
          if (status === 'closed' && !q.closeAt) q.closeAt = nowISO();
          if (status === 'active' && q.closeAt && Date.parse(q.closeAt) <= Date.now()) q.closeAt = '';
          await s.set(dK(q.id), q);
          await audit(staff, 'تغيير حالة سؤال اليوم', `${status}: ${q.text.slice(0, 60)}`);
          return json({ question: { ...q, stateNow: dailyState(q) } });
        }
        if (xact === 'draw' && method === 'POST') {
          const { redraw = false } = await body(req, 1024);
          if (dailyState(q) !== 'closed') throw new HttpError(409, 'open', 'أغلق السؤال أولًا، ثم اسحب الفائز من الإجابات الصحيحة.');
          if (q.winner && !redraw) throw new HttpError(409, 'drawn', 'سُحب فائز لهذا السؤال من قبل.');
          const w = drawWinner(await answersOf(q.id), (n) => randomInt(n));
          if (!w) return json({ winner: null, message: 'لا توجد إجابات صحيحة؛ لا يوجد فائز لهذا السؤال.' });
          const prevWinner = q.winner;
          q.winner = { uid: w.uid, name: w.name, at: nowISO(), pool: w.pool, by: staff.name };
          q.updatedAt = nowISO();
          await s.set(dK(q.id), q);
          await logWinner({ type: 'daily', refId: q.id, title: q.text.slice(0, 140), uid: w.uid, name: w.name, detail: `سحب عشوائي من ${w.pool} إجابة صحيحة${prevWinner ? ` (إعادة سحب بدل ${prevWinner.name})` : ''}`, by: staff.name });
          await notify(w.uid, { kind: 'win', text: 'مبروك! فزت في سحب سؤال اليوم.', link: '/daily' });
          await audit(staff, prevWinner ? 'إعادة سحب فائز سؤال اليوم' : 'سحب فائز سؤال اليوم', `${w.name} من ${w.pool}`);
          return json({ winner: q.winner });
        }
      }
      if (what === 'winners' && method === 'GET') return json({ items: ((await s.get('winners')) || { items: [] }).items });
    }
    throw new HttpError(404, 'not_found', 'غير موجود.');
  } catch (e) { return errorResponse(wrap(e)); }
};

export const config = { path: ['/api/play', '/api/play/*'] };
