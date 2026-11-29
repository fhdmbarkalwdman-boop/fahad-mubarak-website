/* play.js — المسابقات وسؤال اليوم (public pages).
 * Everything here talks to the site's own API (/api/play/…): the server keeps the answer keys and
 * computes every score; in the single HTML file the same calls are answered on the device. */
import { $, $$, esc, icon, fmtNum, fmtDateTime } from '../core/util.js';
import { store, safeSS } from '../core/store.js';
import { account, api } from '../core/account.js';
import { pageHead, badge, empty, media } from '../core/components.js';
import { toast, busy, confirmDialog } from '../core/ui.js';
import { askToSignIn } from '../core/authui.js';
import { router } from '../core/router.js';
import { CONTEST_STATE, CONTEST_KIND, QUESTION_TYPE } from '../core/labels.js';

const fmtDT = fmtDateTime;
const stateBadge = (s) => { const x = CONTEST_STATE[s] || CONTEST_STATE.active; return badge(x.label, x.tone, s === 'active' ? 'bolt' : s === 'upcoming' ? 'clock' : 'check'); };
const loadingBox = () => '<div class="play-loading" aria-busy="true"><span class="skel"></span><span class="skel"></span><span class="skel"></span></div>';
const failBox = (e, retry = true) => `<div class="form-status err">${icon('alert')}<span>${esc(e.message || 'تعذر التحميل.')}</span>${retry ? ' <button type="button" class="link-btn" data-retry>إعادة المحاولة</button>' : ''}</div>`;
const localNote = () => (account.device ? `<p class="play-strip">${icon('info')}<span>نسخة تعمل دون خادم: المشاركات هنا تُحفظ في هذا المتصفح فقط. في الموقع المنشور يشارك الجميع بحساباتهم.</span></p>` : '');
const notReady = () => `<section class="panel play-off">${icon('info')}<div><h2>هذا القسم يعمل في الموقع المنشور</h2><p class="muted">المسابقات وسؤال اليوم تحتاج قاعدة بيانات الموقع لتسجيل الإجابات واحتساب النتائج بعدل.</p></div></section>`;
const when = (c) => [c.startAt ? `${icon('calendar')} تبدأ ${esc(fmtDT(c.startAt))}` : '', c.endAt ? `${icon('clock')} تنتهي ${esc(fmtDT(c.endAt))}` : ''].filter(Boolean).map((x) => `<span>${x}</span>`).join('');

/* =====================================================================
   /contests — the list
   ===================================================================== */
function contestCard(c) {
  const href = `/contests/${encodeURIComponent(c.id)}`;
  const ext = c.kind === 'external';
  const action = ext
    ? (c.state === 'active' ? `<a class="btn btn-primary btn-sm" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" data-native>${icon('external')} ${esc(c.buttonLabel || 'المشاركة في المسابقة')}</a>` : `<a class="btn btn-outline btn-sm" href="${href}">التفاصيل</a>`)
    : `<a class="btn ${c.state === 'active' && !c.mine?.submittedAt ? 'btn-primary' : 'btn-outline'} btn-sm" href="${href}">${c.mine?.submittedAt ? `${icon('check')} شاركت` : c.state === 'active' ? `${icon('bolt')} شارك الآن` : c.state === 'ended' ? 'النتائج' : 'التفاصيل'}</a>`;
  return `<article class="contest-card is-${esc(c.state)}" data-ckind="${esc(c.kind)}" data-cstate="${esc(c.state)}">
    <a class="contest-media" href="${href}" tabindex="-1" aria-hidden="true">${media(c.image, { seed: c.id, label: c.title, kind: CONTEST_KIND[c.kind] })}</a>
    <div class="contest-body">
      <div class="card-meta">${stateBadge(c.state)}<span class="muted small">${esc(CONTEST_KIND[c.kind])}</span></div>
      <h2><a href="${href}">${esc(c.title)}</a></h2>
      ${c.description ? `<p>${esc(c.description.slice(0, 180))}${c.description.length > 180 ? '…' : ''}</p>` : ''}
      <div class="contest-when muted small">${when(c)}</div>
      <div class="contest-foot">
        ${!ext ? `<span class="muted small">${icon('list')} ${fmtNum(c.questionCount)} سؤال${c.timeLimit ? ` · ${icon('clock')} ${fmtNum(c.timeLimit)} دقيقة` : ''}${c.participants ? ` · ${icon('users')} ${fmtNum(c.participants)} مشارك` : ''}</span>` : '<span></span>'}
        ${action}
      </div>
    </div>
  </article>`;
}

export function contestsView({ query }) {
  const state = { kind: query.get('kind') || 'all', st: query.get('state') || 'all', list: null };
  return {
    title: 'المسابقات',
    description: 'مسابقات داخلية تشارك فيها بحسابك وتُحتسب نتائجها تلقائيًا، ومسابقات خارجية بروابط المشاركة.',
    html: `${pageHead({ eyebrow: 'التفاعل', title: 'المسابقات', desc: 'شارك في المسابقات الداخلية بحسابك وتظهر النتائج والفائزون بعد انتهائها، أو انتقل للمسابقات الخارجية من رابطها.' })}
    <section class="section-tight"><div class="container stack-lg">
      <div class="toolbar">
        <div class="chips" role="group" aria-label="النوع">${[['all', 'الكل'], ['internal', 'داخلية'], ['external', 'خارجية']].map(([k, l]) => `<button type="button" class="chip${state.kind === k ? ' is-active' : ''}" data-kind="${k}" aria-pressed="${state.kind === k}">${l}</button>`).join('')}</div>
        <div class="chips" role="group" aria-label="الحالة">${[['all', 'كل الحالات'], ['active', 'نشطة'], ['upcoming', 'قادمة'], ['ended', 'منتهية']].map(([k, l]) => `<button type="button" class="chip${state.st === k ? ' is-active' : ''}" data-st="${k}" aria-pressed="${state.st === k}">${l}</button>`).join('')}</div>
      </div>
      <div data-list>${loadingBox()}</div>
    </div></section>`,
    async mount(root) {
      const box = $('[data-list]', root);
      const draw = () => {
        const list = state.list.filter((c) => (state.kind === 'all' || c.kind === state.kind) && (state.st === 'all' || c.state === state.st));
        box.innerHTML = localNote() + (list.length ? `<div class="contest-grid">${list.map(contestCard).join('')}</div>`
          : empty({ title: state.list.length ? 'لا توجد مسابقات بهذه التصفية' : 'لا توجد مسابقات حاليًا', text: state.list.length ? '' : 'تابعنا؛ تُعلن المسابقات الجديدة هنا وفي الصفحة الرئيسية.', ic: 'award' }));
      };
      const load = async () => {
        box.innerHTML = loadingBox();
        await account.load();
        if (!account.live) { box.innerHTML = notReady(); return; }
        try { state.list = (await api('/api/play/contests')).contests; draw(); }
        catch (e) { box.innerHTML = failBox(e); }
      };
      root.addEventListener('click', (e) => {
        if (e.target.closest('[data-retry]')) { load(); return; }
        const k = e.target.closest('[data-kind]'), s = e.target.closest('[data-st]');
        if (!k && !s) return;
        if (k) state.kind = k.dataset.kind; else state.st = s.dataset.st;
        $$(k ? '[data-kind]' : '[data-st]', root).forEach((b) => { const on = b === (k || s); b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
        router.setQuery({ kind: state.kind === 'all' ? '' : state.kind, state: state.st === 'all' ? '' : state.st });
        if (state.list) draw();
      });
      load();
    }
  };
}

/* =====================================================================
   /contests/<id> — details, taking part, results
   ===================================================================== */
const ansKey = (id) => 'fm:contest-ans:' + id;
function questionInput(q, i, value) {
  const name = `q-${q.id}`;
  if (q.type === 'text') return `<input class="input" name="${esc(name)}" maxlength="120" autocomplete="off" value="${esc(value || '')}" placeholder="اكتب إجابتك">`;
  const multi = q.type === 'multi';
  const picked = Array.isArray(value) ? value : [];
  return `<div class="q-options" role="${multi ? 'group' : 'radiogroup'}" aria-labelledby="qt-${esc(q.id)}">${q.options.map((o, k) => `<label class="q-option"><input type="${multi ? 'checkbox' : 'radio'}" name="${esc(name)}" value="${k}"${picked.includes(k) ? ' checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div>`;
}
export function quizHTML(c, run, saved = {}) {
  return `<form class="quiz" data-quiz novalidate>
    <div class="quiz-bar" data-quiz-bar>
      <span class="quiz-progress"><b data-done>0</b> من ${fmtNum(run.questions.length)} مُجابة</span>
      ${run.deadline ? `<span class="quiz-timer" data-timer aria-live="off">${icon('clock')} <b>--:--</b></span>` : ''}
    </div>
    <ol class="quiz-list">${run.questions.map((q, i) => `<li class="quiz-q panel" data-q="${esc(q.id)}">
      <div class="quiz-q-head"><span class="quiz-n">${fmtNum(i + 1)}</span><span class="muted small">${esc(QUESTION_TYPE[q.type])}${q.points ? ` · ${fmtNum(q.points)} ${q.points === 1 ? 'درجة' : 'درجات'}` : ''}</span></div>
      <h3 id="qt-${esc(q.id)}">${esc(q.text)}</h3>
      ${q.image ? `<div class="quiz-img">${media(q.image, { seed: q.id, label: q.text, fit: 'contain' })}</div>` : ''}
      ${questionInput(q, i, saved[q.id])}
    </li>`).join('')}</ol>
    <div class="quiz-submit"><span class="err" data-err role="alert"></span><button class="btn btn-primary btn-lg" type="submit">${icon('send')} إرسال الإجابات</button></div>
  </form>`;
}
function resultsHTML(c) {
  if (!c.board) return '';
  const answers = c.mine?.answers || null;
  return `<section class="panel"><h2>${icon('award')} النتائج والترتيب</h2>
    ${c.winners?.length ? `<div class="winners-row">${c.winners.map((w) => `<span class="winner-chip">${icon('star')} ${esc(w.name)} <small>المركز ${fmtNum(w.rank)}</small></span>`).join('')}</div>` : '<p class="muted small">لم يُعلن الفائزون بعد.</p>'}
    ${c.board.length ? `<div class="table-wrap"><table class="board"><thead><tr><th>#</th><th>المشارك</th><th>الدرجة</th><th>الوقت</th></tr></thead><tbody>${c.board.map((b) => `<tr class="${b.mine ? 'is-mine' : ''}${b.winner ? ' is-winner' : ''}"><td>${fmtNum(b.rank)}</td><td>${esc(b.name)}${b.winner ? ` ${icon('award')}` : ''}${b.mine ? ' <small>(أنت)</small>' : ''}</td><td>${fmtNum(b.score)} / ${fmtNum(b.max)}</td><td>${b.seconds != null ? `${fmtNum(Math.floor(b.seconds / 60))}:${String(b.seconds % 60).padStart(2, '0')}` : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">لم يشارك أحد في هذه المسابقة.</p>'}
  </section>
  ${c.questions ? `<section class="panel"><h2>${icon('check')} الإجابات الصحيحة</h2><ol class="answer-key">${c.questions.map((q) => {
    const right = q.type === 'text' ? (q.accepted || []).join(' / ') : (q.correct || []).map((k) => q.options[k]).join('، ');
    const mine = answers ? answers[q.id] : undefined;
    const mineText = mine === undefined ? '' : q.type === 'text' ? (mine || '—') : (mine || []).map((k) => q.options[k]).join('، ') || '—';
    return `<li><b>${esc(q.text)}</b><span class="ak-right">${icon('check')} ${esc(right)}</span>${answers ? `<span class="ak-mine muted small">إجابتك: ${esc(mineText)}</span>` : ''}${q.explanation ? `<small class="muted">${esc(q.explanation)}</small>` : ''}</li>`;
  }).join('')}</ol></section>` : ''}`;
}

export function contestView({ params }) {
  const id = params.id;
  let timer = null;
  return {
    title: 'مسابقة',
    noindex: false,
    html: `<section class="section-tight"><div class="container" data-contest>${loadingBox()}</div></section>`,
    async mount(root) {
      const box = $('[data-contest]', root);
      await account.load();
      if (!account.live) { box.innerHTML = notReady(); return; }
      let c;
      const head = () => `${pageHead({ eyebrow: CONTEST_KIND[c.kind], title: c.title, crumbs: [['/contests', 'المسابقات'], ['', c.title]], meta: `${stateBadge(c.state)}${when(c)}` })}`;
      const info = () => `<div class="contest-detail">
        ${c.image ? `<div class="contest-hero">${media(c.image, { seed: c.id, label: c.title, eager: true })}</div>` : ''}
        ${c.description ? `<div class="panel prose"><p>${esc(c.description).replace(/\n/g, '<br>')}</p></div>` : ''}
        ${c.kind === 'internal' ? `<ul class="contest-facts">
          <li>${icon('list')}<span>عدد الأسئلة</span><b>${fmtNum(c.questionCount)}</b></li>
          <li>${icon('target')}<span>الدرجة الكاملة</span><b>${fmtNum(c.maxScore)}</b></li>
          <li>${icon('clock')}<span>الوقت</span><b>${c.timeLimit ? `${fmtNum(c.timeLimit)} دقيقة` : 'غير محدد'}</b></li>
          <li>${icon('users')}<span>المشاركون</span><b>${fmtNum(c.participants || 0)}</b></li>
        </ul>` : ''}
        ${c.conditions ? `<section class="panel"><h2>${icon('shield')} شروط المشاركة</h2><p>${esc(c.conditions).replace(/\n/g, '<br>')}</p></section>` : ''}
      </div>`;
      const actionBox = () => {
        if (c.kind === 'external') {
          return c.state === 'active'
            ? `<div class="contest-cta"><a class="btn btn-primary btn-lg" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" data-native>${icon('external')} ${esc(c.buttonLabel || 'المشاركة في المسابقة')}</a><small class="muted">تنتقل إلى موقع المسابقة الخارجي.</small></div>`
            : `<div class="contest-cta"><p class="muted">${c.state === 'upcoming' ? 'لم تبدأ المسابقة بعد؛ يظهر زر المشاركة عند بدايتها.' : 'انتهت هذه المسابقة.'}</p></div>`;
        }
        if (c.mine?.submittedAt) {
          return `<div class="contest-cta done">${icon('check')}<div><b>شاركت في هذه المسابقة</b>${c.mine.score != null ? `<p>درجتك: <b>${fmtNum(c.mine.score)}</b> من ${fmtNum(c.mine.max)}</p>` : ''}${c.state !== 'ended' && c.showResults ? '<p class="muted small">يظهر الترتيب والفائزون والإجابات الصحيحة بعد انتهاء المسابقة.</p>' : ''}</div></div>`;
        }
        if (c.state === 'upcoming') return `<div class="contest-cta"><p class="muted">${icon('clock')} لم تبدأ المسابقة بعد${c.startAt ? ` — تبدأ ${esc(fmtDT(c.startAt))}` : ''}.</p></div>`;
        if (c.state === 'ended') return c.board ? '' : '<div class="contest-cta"><p class="muted">انتهت هذه المسابقة.</p></div>';
        if (!account.user) return `<div class="contest-cta"><button type="button" class="btn btn-primary btn-lg" data-signin-play>${icon('user')} سجّل الدخول للمشاركة</button><small class="muted">مشاركة واحدة لكل حساب.</small></div>`;
        return `<div class="contest-cta"><button type="button" class="btn btn-primary btn-lg" data-start>${icon('bolt')} ${c.mine?.startedAt ? 'أكمل المسابقة' : 'ابدأ المسابقة'}</button><small class="muted">مشاركة واحدة لكل حساب${c.timeLimit ? `، ولديك ${fmtNum(c.timeLimit)} دقيقة من لحظة البدء` : ''}.</small></div>`;
      };
      const paint = () => { box.innerHTML = `${head()}${info()}<div data-action>${actionBox()}</div>${resultsHTML(c)}`; document.title = `${c.title} | ${store.settings.siteName}`; };
      const load = async () => {
        try { c = (await api(`/api/play/contests/${encodeURIComponent(id)}`)).contest; paint(); }
        catch (e) {
          if (e.status !== 404) { box.innerHTML = failBox(e); return; }
          box.innerHTML = `${pageHead({ eyebrow: 'المسابقات', title: 'المسابقة غير موجودة', crumbs: [['/contests', 'المسابقات'], ['', 'غير موجودة']] })}${empty({ title: 'لا توجد مسابقة بهذا الرابط', text: 'ربما حُذفت أو لم تُنشر بعد.', ic: 'award', action: '<a class="btn btn-outline" href="/contests">كل المسابقات</a>' })}`;
          document.title = `المسابقة غير موجودة | ${store.settings.siteName}`;
          document.querySelector('meta[name="robots"]')?.setAttribute('content', 'noindex, follow');
        }
      };
      const run = async () => {
        let r;
        try { r = await api(`/api/play/contests/${encodeURIComponent(id)}/start`, { method: 'POST', body: {} }); }
        catch (e) { toast(e.message, 'error'); await load(); return; }
        let saved = {};
        try { saved = JSON.parse(safeSS.get(ansKey(id)) || '{}'); } catch { saved = {}; }
        const act = $('[data-action]', box);
        act.innerHTML = quizHTML(c, r, saved);
        const form = $('[data-quiz]', act);
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const collect = () => Object.fromEntries(r.questions.map((q) => {
          const els = $$(`[name="q-${CSS.escape(q.id)}"]`, form);
          if (q.type === 'text') return [q.id, els[0]?.value.trim() || ''];
          return [q.id, els.filter((x) => x.checked).map((x) => Number(x.value))];
        }));
        const count = () => { const a = collect(); const n = Object.values(a).filter((v) => (Array.isArray(v) ? v.length : !!v)).length; $('[data-done]', form).textContent = fmtNum(n); return n; };
        form.addEventListener('input', () => { safeSS.set(ansKey(id), JSON.stringify(collect())); count(); });
        count();
        let sent = false;
        const send = async (auto = false) => {
          if (sent) return; sent = true;
          clearInterval(timer);
          const btn = form.querySelector('[type=submit]');
          btn.disabled = true;
          try {
            const res = await api(`/api/play/contests/${encodeURIComponent(id)}/submit`, { method: 'POST', body: { answers: collect() } });
            safeSS.remove(ansKey(id));
            toast(res.late ? 'انتهى الوقت قبل وصول الإجابات.' : auto ? 'انتهى الوقت وأُرسلت إجاباتك.' : 'أُرسلت إجاباتك. بالتوفيق!', res.late ? 'error' : 'success');
          } catch (e) { toast(e.message, 'error'); sent = false; btn.disabled = false; return; }
          await load();
        };
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const n = count();
          if (n < r.questions.length && !(await confirmDialog({ title: 'إرسال الإجابات', message: `أجبت عن ${n} من ${r.questions.length} سؤالًا. لا يمكن التعديل بعد الإرسال. هل تريد الإرسال؟`, confirmLabel: 'إرسال' }))) return;
          send();
        });
        if (r.deadline) {
          const skew = Date.parse(r.now) - Date.now(); // the server's clock decides
          const end = Date.parse(r.deadline);
          const t = $('[data-timer] b', form);
          const tick = () => {
            const left = Math.max(0, end - (Date.now() + skew));
            t.textContent = `${String(Math.floor(left / 60000)).padStart(2, '0')}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
            t.parentElement.classList.toggle('is-low', left < 60_000);
            if (left <= 0) send(true);
          };
          tick(); timer = setInterval(tick, 1000);
        }
      };
      box.addEventListener('click', async (e) => {
        if (e.target.closest('[data-retry]')) { load(); return; }
        if (e.target.closest('[data-signin-play]')) { const u = await askToSignIn('سجّل الدخول لتشارك في المسابقة؛ مشاركة واحدة لكل حساب.'); if (u) await load(); return; }
        const st = e.target.closest('[data-start]');
        if (st) {
          if (!c.mine?.startedAt && c.timeLimit && !(await confirmDialog({ title: 'ابدأ المسابقة', message: `لديك ${c.timeLimit} دقيقة من لحظة البدء، ولا يمكن إعادة المحاولة. هل أنت جاهز؟`, confirmLabel: 'ابدأ' }))) return;
          busy(st, run);
        }
      });
      await load();
    },
    unmount() { clearInterval(timer); }
  };
}

/* =====================================================================
   سؤال اليوم — card (page and pop-up)
   ===================================================================== */
export function dailyCardHTML(q, { compact = false } = {}) {
  if (!q) return '';
  const closed = q.state === 'closed';
  const multi = q.type === 'multi';
  const total = q.stats?.total || 0;
  return `<article class="daily-card${compact ? ' is-compact' : ''}" data-daily="${esc(q.id)}">
    ${q.image ? `<div class="daily-img">${media(q.image, { seed: q.id, label: q.text, fit: 'contain' })}</div>` : ''}
    <h3 class="daily-q">${esc(q.text)}</h3>
    <div class="daily-options" role="${multi ? 'group' : 'radiogroup'}" aria-label="الخيارات">${q.options.map((o, k) => {
      const right = closed && (q.correct || []).includes(k), mine = (q.myChoice || []).includes(k);
      const pct = closed && q.stats && total ? Math.round((q.stats.counts[k] / total) * 100) : null;
      return closed || q.answered
        ? `<div class="daily-opt is-static${right ? ' is-right' : ''}${mine ? ' is-mine' : ''}">${pct != null ? `<i style="width:${pct}%"></i>` : ''}<span>${esc(o)}</span>${right ? icon('check') : ''}${mine ? '<small>إجابتك</small>' : ''}${pct != null ? `<b>${pct}٪</b>` : ''}</div>`
        : `<label class="daily-opt"><input type="${multi ? 'checkbox' : 'radio'}" name="d-${esc(q.id)}" value="${k}"><span>${esc(o)}</span></label>`;
    }).join('')}</div>
    ${closed ? `${q.explanation ? `<p class="daily-exp">${icon('info')} ${esc(q.explanation)}</p>` : ''}
      ${q.answered ? `<p class="daily-result ${q.myCorrect ? 'ok' : 'no'}">${q.myCorrect ? `${icon('check')} إجابتك صحيحة` : `${icon('close')} إجابتك غير صحيحة`}</p>` : ''}
      ${q.stats ? `<p class="muted small">${fmtNum(total)} مشاركة · ${fmtNum(q.stats.right)} إجابة صحيحة</p>` : ''}
      ${q.winner ? `<p class="daily-winner">${icon('award')} الفائز بالسحب: <b>${esc(q.winner.name)}</b></p>` : ''}`
    : q.answered ? `<p class="daily-result wait">${icon('check')} سُجّلت إجابتك. تظهر الإجابة الصحيحة والنتائج بعد إغلاق السؤال.</p>`
      : `<div class="daily-actions"><span class="err" data-err role="alert"></span><button type="button" class="btn btn-primary" data-daily-send>${icon('send')} إرسال إجابتي</button>${account.user ? '' : '<small class="muted">تحتاج تسجيل الدخول؛ إجابة واحدة لكل حساب.</small>'}</div>`}
  </article>`;
}
/** wire answer buttons inside root; onDone() after a successful answer */
export function mountDaily(root, q, onDone) {
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-daily-send]');
    if (!b) return;
    const card = b.closest('[data-daily]');
    const err = $('[data-err]', card);
    const choice = $$(`input[name="d-${CSS.escape(card.dataset.daily)}"]:checked`, card).map((x) => Number(x.value));
    if (!choice.length) { err.textContent = 'اختر إجابة أولًا.'; return; }
    err.textContent = '';
    if (!account.user) {
      const u = await askToSignIn('سجّل الدخول لترسل إجابتك عن سؤال اليوم؛ إجابة واحدة لكل حساب.');
      if (!u) return;
    }
    busy(b, async () => {
      try {
        await api(`/api/play/daily/${encodeURIComponent(card.dataset.daily)}/answer`, { method: 'POST', body: { choice } });
        toast('سُجّلت إجابتك. تظهر النتيجة بعد إغلاق السؤال.', 'success');
        onDone?.();
      } catch (ex) { err.textContent = ex.message; if (ex.code === 'already') onDone?.(); }
    });
  });
}

export function dailyView() {
  return {
    title: 'سؤال اليوم',
    description: 'سؤال جديد يُنشر من وقت لآخر: أجب بحسابك، وبعد إغلاقه تظهر الإجابة الصحيحة والإحصائيات والفائز بالسحب العشوائي.',
    html: `${pageHead({ eyebrow: 'التفاعل', title: 'سؤال اليوم', desc: 'أجب بحسابك مرة واحدة. بعد إغلاق السؤال تظهر الإجابة الصحيحة والإحصائيات، ويُسحب فائز عشوائيًا من أصحاب الإجابات الصحيحة.' })}
    <section class="section-tight"><div class="container daily-page" data-dailypage>${loadingBox()}</div></section>`,
    async mount(root) {
      const box = $('[data-dailypage]', root);
      let wired = false;
      const load = async () => {
        await account.load();
        if (!account.live) { box.innerHTML = notReady(); return; }
        try {
          const [{ current, last }, { items }] = await Promise.all([api('/api/play/daily'), api('/api/play/daily/history')]);
          const older = items.filter((q) => q.id !== last?.id);
          box.innerHTML = `${localNote()}<section class="daily-now">
              <h2 class="section-title">${icon('bolt')} السؤال الحالي</h2>
              ${current ? dailyCardHTML(current) : empty({ title: 'لا يوجد سؤال مفتوح الآن', text: 'يُنشر سؤال جديد من وقت لآخر؛ عُد لاحقًا.', ic: 'message' })}
            </section>
            ${last ? `<section class="daily-last"><h2 class="section-title">${icon('check')} نتيجة آخر سؤال</h2>${dailyCardHTML(last)}${last.closeAt ? `<p class="muted small daily-date">${icon('calendar')} أُغلق ${esc(fmtDT(last.closeAt))}</p>` : ''}</section>` : ''}
            ${older.length ? `<section class="daily-history"><h2 class="section-title">${icon('archive')} أسئلة سابقة</h2><div class="daily-grid">${older.map((q) => `<div>${dailyCardHTML(q, { compact: true })}<p class="muted small daily-date">${icon('calendar')} ${esc(fmtDT(q.publishAt))}</p></div>`).join('')}</div></section>` : ''}`;
          if (!wired) { mountDaily(box, current, load); wired = true; }
          if (current) safeSS.set('fm:daily-seen:' + current.id, '1');
        } catch (e) { box.innerHTML = failBox(e); }
      };
      box.addEventListener('click', (e) => { if (e.target.closest('[data-retry]')) load(); });
      await load();
    }
  };
}

export const views = {
  contests: contestsView,
  contest: contestView,
  daily: dailyView
};
