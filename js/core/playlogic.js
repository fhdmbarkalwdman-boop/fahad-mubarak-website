/* playlogic.js — the rules of contests, the question of the day and store orders, shared by the
 * Netlify Functions (the real referee: answer keys never leave the server) and device mode (the
 * single HTML file). Pure functions only: no storage, no DOM, no network. */

export const QTYPES = ['single', 'multi', 'truefalse', 'text'];
export const MAX_QUESTIONS = 50;

export class RuleError extends Error {
  constructor(message, status = 400, code = 'invalid') { super(message); this.status = status; this.code = code; }
}
const bad = (m) => new RuleError(m);

export const clean = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F‎‏‪-‮]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const line = (s, max) => clean(s, max).replace(/\n+/g, ' ');
const ISO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
export const okDate = (v) => (ISO.test(String(v || '')) && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : '');
export const okUrl = (v) => (/^https:\/\/[^\s<>"'`]{3,500}$/i.test(String(v || '').trim()) ? String(v).trim() : '');
/** an image the site can show: https, a site path (/m/…, /media/…) or a local idb: reference in device mode */
export const okImg = (v) => {
  const s = String(v || '').trim();
  return /^https:\/\/[^\s<>"'`]{3,500}$/i.test(s) || /^\/[\w\-./%]{1,300}$/.test(s) || /^idb:[\w-]{4,80}$/.test(s) ? s : '';
};
export const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const int = (v, min, max, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

/** forgiving comparison for short written answers: case, spaces, Arabic diacritics and letter forms */
export const normAnswer = (s) => String(s ?? '').normalize('NFKC').trim().toLowerCase()
  .replace(/[ً-ْٰـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[.,،؛;!؟?"'«»()]/g, '').replace(/\s+/g, ' ');

/* =====================================================================
   questions (used by contests and by the question of the day)
   ===================================================================== */
export function cleanQuestion(q = {}, i = 0, { points = true } = {}) {
  const n = i + 1;
  const type = QTYPES.includes(q.type) ? q.type : 'single';
  const text = clean(q.text, 600);
  if (!text) throw bad(`اكتب نص السؤال ${n}.`);
  const out = { id: /^[\w-]{1,40}$/.test(q.id || '') ? q.id : newId('q'), type, text, image: okImg(q.image) };
  if (type === 'text') {
    const accepted = [...new Set((Array.isArray(q.accepted) ? q.accepted : String(q.accepted || '').split('\n')).map((x) => line(x, 120)).filter(Boolean))].slice(0, 10);
    if (!accepted.length) throw bad(`السؤال ${n}: اكتب إجابة صحيحة واحدة على الأقل.`);
    Object.assign(out, { options: [], correct: [], accepted });
  } else if (type === 'truefalse') {
    const c = Number(Array.isArray(q.correct) ? q.correct[0] : q.correct);
    if (c !== 0 && c !== 1) throw bad(`السؤال ${n}: حدّد هل الإجابة «صح» أم «خطأ».`);
    Object.assign(out, { options: ['صح', 'خطأ'], correct: [c], accepted: [] });
  } else {
    const options = (Array.isArray(q.options) ? q.options : []).map((x) => line(x, 200));
    if (options.length < 2 || options.length > 8 || options.some((x) => !x)) throw bad(`السؤال ${n}: أضف من خيارين إلى ثمانية خيارات، ولا تترك خيارًا فارغًا.`);
    if (new Set(options.map(normAnswer)).size !== options.length) throw bad(`السؤال ${n}: لا تكرر الخيار نفسه.`);
    const correct = [...new Set((Array.isArray(q.correct) ? q.correct : [q.correct]).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x < options.length))].sort((a, b) => a - b);
    if (!correct.length) throw bad(`السؤال ${n}: حدّد الإجابة الصحيحة.`);
    if (type === 'single' && correct.length !== 1) throw bad(`السؤال ${n}: اختيار واحد فقط يكون صحيحًا في هذا النوع.`);
    Object.assign(out, { options, correct, accepted: [] });
  }
  if (points) out.points = int(q.points, 0, 100, 1);
  out.explanation = clean(q.explanation, 600);
  return out;
}
/** the question without its answer (what visitors receive) */
export const publicQuestion = (q, reveal = false) => ({
  id: q.id, type: q.type, text: q.text, image: q.image || '', options: q.type === 'text' ? [] : q.options, points: q.points,
  ...(reveal ? { correct: q.correct, accepted: q.accepted, explanation: q.explanation || '' } : {})
});
/** was this answer right? answer: [indices] for choices, a string for text */
export function isRight(q, answer) {
  if (q.type === 'text') { const a = normAnswer(answer); return !!a && q.accepted.some((x) => normAnswer(x) === a); }
  const picked = [...new Set((Array.isArray(answer) ? answer : [answer]).map(Number).filter(Number.isInteger))].sort((a, b) => a - b);
  return picked.length === q.correct.length && picked.every((v, k) => v === q.correct[k]);
}
/** an answer as the visitor sent it, reduced to what the question allows */
export function cleanAnswer(q, answer) {
  if (q.type === 'text') return line(answer, 120);
  const max = q.options.length;
  const arr = [...new Set((Array.isArray(answer) ? answer : [answer]).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x < max))];
  return q.type === 'multi' ? arr.sort((a, b) => a - b) : arr.slice(0, 1);
}

/* =====================================================================
   contests
   ===================================================================== */
export const CONTEST_STATES = ['upcoming', 'active', 'ended'];
export function contestState(c, now = Date.now()) {
  if (CONTEST_STATES.includes(c.state)) return c.state; // set by hand in the control panel
  const s = c.startAt ? Date.parse(c.startAt) : NaN, e = c.endAt ? Date.parse(c.endAt) : NaN;
  if (Number.isFinite(s) && now < s) return 'upcoming';
  if (Number.isFinite(e) && now >= e) return 'ended';
  return 'active';
}

export function cleanContest(input = {}, prev = null) {
  const kind = input.kind === 'external' ? 'external' : 'internal';
  const title = line(input.title, 140);
  if (title.length < 3) throw bad('اكتب عنوان المسابقة.');
  const startAt = okDate(input.startAt), endAt = okDate(input.endAt);
  if (input.startAt && !startAt) throw bad('تاريخ البداية غير صالح.');
  if (input.endAt && !endAt) throw bad('تاريخ النهاية غير صالح.');
  if (startAt && endAt && Date.parse(endAt) <= Date.parse(startAt)) throw bad('تاريخ النهاية يجب أن يكون بعد تاريخ البداية.');
  const c = {
    id: prev?.id || (/^[\w-]{4,40}$/.test(input.id || '') ? input.id : newId('c')),
    kind, title, description: clean(input.description, 3000), image: okImg(input.image), conditions: clean(input.conditions, 2000),
    startAt, endAt, state: ['auto', ...CONTEST_STATES].includes(input.state) ? input.state : 'auto',
    published: input.published !== false,
    createdAt: prev?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString()
  };
  if (kind === 'external') {
    c.url = okUrl(input.url);
    if (!c.url) throw bad('أضف رابط المشاركة الخارجي (يبدأ بـ https://).');
    c.buttonLabel = line(input.buttonLabel, 40) || 'المشاركة في المسابقة';
    c.questions = [];
  } else {
    const qs = Array.isArray(input.questions) ? input.questions : [];
    if (!qs.length) throw bad('أضف سؤالًا واحدًا على الأقل.');
    if (qs.length > MAX_QUESTIONS) throw bad(`الحد الأقصى ${MAX_QUESTIONS} سؤالًا.`);
    c.questions = qs.map((q, i) => cleanQuestion(q, i));
    if (!c.questions.some((q) => q.points > 0)) throw bad('اجعل لسؤال واحد على الأقل درجة أكبر من صفر.');
    c.timeLimit = int(input.timeLimit, 0, 600, 0); // minutes, 0 = no limit
    c.showScore = input.showScore !== false; // the participant sees the score right after submitting
    c.showResults = input.showResults !== false; // ranking, winners and answers after the end
    c.winnersCount = int(input.winnersCount, 0, 50, 3);
    c.requireName = true;
  }
  c.winners = Array.isArray(prev?.winners) ? prev.winners : [];
  return c;
}

/** what a visitor may see of a contest */
export function publicContest(c, { now = Date.now(), entries = null, me = null } = {}) {
  const state = contestState(c, now);
  const ended = state === 'ended';
  const out = {
    id: c.id, kind: c.kind, title: c.title, description: c.description, image: c.image, conditions: c.conditions,
    startAt: c.startAt, endAt: c.endAt, state, updatedAt: c.updatedAt
  };
  if (c.kind === 'external') return { ...out, url: c.url, buttonLabel: c.buttonLabel };
  out.questionCount = c.questions.length;
  out.maxScore = c.questions.reduce((n, q) => n + (q.points || 0), 0);
  out.timeLimit = c.timeLimit || 0;
  out.showResults = !!c.showResults;
  if (entries) {
    const done = entries.filter((e) => e.submittedAt);
    out.participants = done.length;
    const mine = me ? entries.find((e) => e.uid === me) : null;
    if (mine) out.mine = { startedAt: mine.startedAt, submittedAt: mine.submittedAt || '', ...(mine.submittedAt && (c.showScore || (ended && c.showResults)) ? { score: mine.score, max: mine.max } : {}) };
    if (ended && c.showResults) {
      out.board = rankEntries(done).slice(0, 100).map((e) => ({ rank: e.rank, name: e.name, score: e.score, max: e.max, seconds: e.seconds, winner: c.winners.includes(e.uid), mine: e.uid === me }));
      out.winners = rankEntries(done).filter((e) => c.winners.includes(e.uid)).map((e) => ({ name: e.name, score: e.score, rank: e.rank }));
      out.questions = c.questions.map((q) => publicQuestion(q, true));
      if (mine?.answers) out.mine.answers = mine.answers;
    }
  }
  return out;
}

/** grade a whole contest: answers = { questionId: answer } */
export function gradeContest(c, answers = {}) {
  let score = 0, max = 0, right = 0;
  const detail = {};
  for (const q of c.questions) {
    max += q.points || 0;
    const a = cleanAnswer(q, answers?.[q.id]);
    const ok = (Array.isArray(a) ? a.length > 0 : !!a) && isRight(q, a);
    detail[q.id] = { answer: a, ok };
    if (ok) { score += q.points || 0; right++; }
  }
  return { score, max, right, detail };
}

/** the deadline of one participant: the time limit from the start, and never after the contest ends */
export function deadlineOf(c, startedAt) {
  const limits = [];
  if (c.timeLimit) limits.push(Date.parse(startedAt) + c.timeLimit * 60_000);
  if (c.endAt) limits.push(Date.parse(c.endAt));
  return limits.length ? Math.min(...limits) : null;
}
export const GRACE_MS = 30_000; // network delay allowance when submitting

/** ranking: higher score first, then less time taken, then earlier submission */
export function rankEntries(entries) {
  const sorted = entries.filter((e) => e.submittedAt).slice().sort((a, b) => (b.score - a.score) || ((a.seconds ?? 1e9) - (b.seconds ?? 1e9)) || String(a.submittedAt).localeCompare(String(b.submittedAt)));
  let rank = 0, prev = null;
  return sorted.map((e, i) => {
    if (!prev || prev.score !== e.score || prev.seconds !== e.seconds) rank = i + 1;
    prev = e;
    return { ...e, rank };
  });
}

/* =====================================================================
   question of the day
   ===================================================================== */
export const DAILY_STATUS = ['active', 'paused', 'hidden', 'closed'];
export function cleanDaily(input = {}, prev = null) {
  const q = cleanQuestion({ ...input, type: input.type === 'text' ? 'single' : input.type }, 0, { points: false });
  const publishAt = okDate(input.publishAt) || prev?.publishAt || new Date().toISOString();
  const closeAt = okDate(input.closeAt);
  if (input.closeAt && !closeAt) throw bad('تاريخ إغلاق السؤال غير صالح.');
  if (closeAt && Date.parse(closeAt) <= Date.parse(publishAt)) throw bad('تاريخ الإغلاق يجب أن يكون بعد تاريخ النشر.');
  return {
    ...q, id: prev?.id || q.id.replace(/^q/, 'd'), publishAt, closeAt,
    status: DAILY_STATUS.includes(input.status) ? input.status : (prev?.status || 'active'),
    showResults: input.showResults !== false, showWinner: input.showWinner !== false,
    winner: prev?.winner || null, createdAt: prev?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString()
  };
}
/** scheduled · open · closed · paused · hidden */
export function dailyState(q, now = Date.now()) {
  if (q.status === 'hidden') return 'hidden';
  if (q.status === 'closed') return 'closed';
  if (q.closeAt && now >= Date.parse(q.closeAt)) return 'closed';
  if (q.status === 'paused') return 'paused';
  if (q.publishAt && now < Date.parse(q.publishAt)) return 'scheduled';
  return 'open';
}
/** the question visitors see now: the newest open one (none if nothing is open) */
export const currentDaily = (list, now = Date.now()) => list.filter((q) => dailyState(q, now) === 'open').sort((a, b) => String(b.publishAt).localeCompare(String(a.publishAt)))[0] || null;

export function dailyStats(q, answers) {
  const counts = q.options.map(() => 0);
  for (const a of answers) for (const i of a.choice || []) if (counts[i] != null) counts[i]++;
  const right = answers.filter((a) => a.correct).length;
  return { total: answers.length, right, counts };
}
export function publicDaily(q, { now = Date.now(), answers = [], me = null } = {}) {
  const state = dailyState(q, now);
  const closed = state === 'closed';
  const mine = me ? answers.find((a) => a.uid === me) : null;
  return {
    id: q.id, type: q.type, text: q.text, image: q.image, options: q.options, publishAt: q.publishAt, closeAt: q.closeAt, state,
    answered: !!mine, ...(mine ? { myChoice: mine.choice } : {}),
    ...(closed ? { correct: q.correct, explanation: q.explanation, ...(mine ? { myCorrect: mine.correct } : {}) } : {}),
    ...(closed && q.showResults ? { stats: dailyStats(q, answers) } : {}),
    ...(closed && q.showWinner && q.winner ? { winner: { name: q.winner.name, at: q.winner.at } } : {})
  };
}
/**
 * a fair draw: one entry per account, only correct answers, uniform choice.
 * randomInt(n) must return an integer in [0, n) from a secure source (crypto).
 */
export function drawWinner(answers, randomInt) {
  const seen = new Set();
  const pool = answers.filter((a) => a.correct && !seen.has(a.uid) && seen.add(a.uid));
  if (!pool.length) return null;
  const k = randomInt(pool.length);
  if (!Number.isInteger(k) || k < 0 || k >= pool.length) throw new RuleError('تعذر إجراء السحب.', 500, 'draw');
  return { uid: pool[k].uid, name: pool[k].name, pool: pool.length };
}

/* =====================================================================
   store orders
   ===================================================================== */
export const ORDER_STATUSES = ['new', 'contacted', 'in_progress', 'done', 'cancelled'];
export function cleanOrder(input = {}) {
  const name = line(input.name, 80);
  const phone = String(input.phone || '').replace(/[^\d+]/g, '').slice(0, 16);
  const email = String(input.email || '').trim().toLowerCase().slice(0, 120);
  const details = clean(input.details, 2000);
  if (name.length < 2) throw bad('اكتب اسمك.');
  if (!phone && !email) throw bad('اكتب رقم جوالك أو بريدك الإلكتروني لنتواصل معك.');
  if (phone && !/^\+?\d{8,15}$/.test(phone)) throw bad('رقم الجوال غير صحيح.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw bad('البريد الإلكتروني غير صحيح.');
  if (details.length < 10) throw bad('اكتب تفاصيل طلبك (10 أحرف على الأقل).');
  if ((details.match(/https?:\/\//g) || []).length > 3) throw bad('التفاصيل تحتوي روابط كثيرة.');
  return {
    serviceId: line(input.serviceId, 60), serviceTitle: line(input.serviceTitle, 140), name, phone, email, details,
    contactBy: ['whatsapp', 'phone', 'email'].includes(input.contactBy) ? input.contactBy : (phone ? 'whatsapp' : 'email')
  };
}
/** the WhatsApp message for an order (also used by the order form's WhatsApp button) */
export function whatsappText(o) {
  const head = [`طلب خدمة من الموقع: ${o.serviceTitle || 'خدمة'}`, `الاسم: ${o.name}`, o.phone ? `الجوال: ${o.phone}` : '', o.email ? `البريد: ${o.email}` : ''].filter(Boolean);
  return head.join('\n') + (o.details ? '\n\n' + o.details : '');
}
/** a Saudi mobile written locally (05xxxxxxxx) → the international form WhatsApp needs (9665xxxxxxxx) */
export function waNumber(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (/^05\d{8}$/.test(d)) d = '966' + d.slice(1);
  if (/^5\d{8}$/.test(d)) d = '966' + d;
  return /^\d{8,15}$/.test(d) ? d : '';
}
