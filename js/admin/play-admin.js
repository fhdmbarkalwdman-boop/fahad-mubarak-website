/* play-admin.js — control-panel sections added in 2.03:
 *   orders    الطلبات: orders sent from the store's form (owner)
 *   contests  المسابقات: internal (question builder, entries, ranking, winners) and external
 *   daily     سؤال اليوم: questions, status, answers and statistics, the fair draw
 *   winners   سجل الفائزين
 * Everything is kept on the server (Netlify Blobs) through /api/shop and /api/play; the answer keys
 * never reach visitors. In the single file the same calls are answered on this device. */
import { $, $$, esc, icon, fmtNum, fmtDateTime, relTime } from '../core/util.js';
import { api, account } from '../core/account.js';
import { modal, confirmDialog, toast, busy } from '../core/ui.js';
import { badge, media as mediaHTML } from '../core/components.js';
import { media } from '../core/media.js';
import { router } from '../core/router.js';
import { ORDER_STATUS, CONTEST_STATE, CONTEST_KIND, QUESTION_TYPE } from '../core/labels.js';
import { waNumber } from '../core/playlogic.js';
import { serverImage } from './publish.js';
import { quizHTML } from '../pages/play.js';

const head = (title, desc = '', actions = '') => `<header class="adm-head"><div><h1>${esc(title)}</h1>${desc ? `<p class="muted">${esc(desc)}</p>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</header>`;
const loading = () => '<div class="adm-loading" aria-busy="true"><span class="skel"></span><span class="skel"></span><span class="skel"></span></div>';
const failBox = (e) => `<div class="form-status err">${icon('alert')}<span>${esc(e.message || 'تعذر التحميل.')}</span></div>`;
const usable = (st) => st.mode === 'server' || st.mode === 'device';
const deviceStrip = (st) => (st.mode === 'device' ? `<div class="adm-strip">${icon('info')}<span>هذه نسخة تعمل دون خادم: المسابقات والأسئلة والطلبات هنا محفوظة على هذا الجهاز فقط. في الموقع المنشور تُحفظ في قاعدة بيانات الموقع ويشارك فيها الزوار بحساباتهم.</span></div>` : '');
const notLive = (what) => `<section class="panel adm-notlive">${icon('info')}<div><h2>${esc(what)} يعمل في الموقع المنشور</h2><p class="muted">يحتاج هذا القسم دوال الخادم وقاعدة البيانات (Netlify Functions وNetlify Blobs)، وهي تعمل عند النشر من GitHub.</p></div></section>`;
const chipsHTML = (list, cur, attr = 'data-st') => `<div class="chips" role="group">${list.map(([k, l]) => `<button type="button" class="chip${k === cur ? ' is-active' : ''}" ${attr}="${k}" aria-pressed="${k === cur}">${esc(l)}</button>`).join('')}</div>`;
const pickChip = (root, chip, attr = 'data-st') => $$(`[${attr}]`, root).forEach((b) => { b.classList.toggle('is-active', b === chip); b.setAttribute('aria-pressed', String(b === chip)); });

/* <input type="datetime-local"> works in local time; the server keeps ISO (UTC) */
const toLocal = (iso) => { const d = iso ? new Date(iso) : null; if (!d || isNaN(d)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const fromLocal = (v) => { if (!v) return ''; const d = new Date(v); return isNaN(d) ? 'bad' : d.toISOString(); };

/* an image picker for data kept on the server: uploads straight to the site (or keeps it on this device) */
const imgPicker = (name, value) => `<div class="q-img" data-qimg>
  <input type="hidden" name="${esc(name)}" value="${esc(value || '')}">
  <div class="q-img-prev" data-prev>${value ? mediaHTML(value, { fit: 'contain', ratio: '16/9' }) : `<span class="muted small">${icon('image')} بدون صورة</span>`}</div>
  <div class="actions"><label class="btn btn-outline btn-sm">${icon('upload')} رفع صورة<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden data-qimg-file></label><button type="button" class="btn btn-ghost btn-sm" data-qimg-clear${value ? '' : ' hidden'}>${icon('trash')} إزالة</button></div>
</div>`;
function wireImgPickers(root) {
  root.addEventListener('change', async (e) => {
    const inp = e.target.closest('[data-qimg-file]');
    if (!inp || !inp.files?.[0]) return;
    const box = inp.closest('[data-qimg]');
    const prev = $('[data-prev]', box);
    prev.innerHTML = `<span class="muted small">${icon('upload')} جارٍ الرفع…</span>`;
    try {
      let ref = await media.addImage(inp.files[0]);
      if (account.mode === 'server') ref = await serverImage(ref);
      $('input[type=hidden]', box).value = ref;
      prev.innerHTML = mediaHTML(ref, { fit: 'contain', ratio: '16/9' });
      media.hydrate(prev);
      $('[data-qimg-clear]', box).hidden = false;
    } catch (ex) { prev.innerHTML = `<span class="err small">${esc(ex.message)}</span>`; }
    inp.value = '';
  });
  root.addEventListener('click', (e) => {
    const c = e.target.closest('[data-qimg-clear]');
    if (!c) return;
    const box = c.closest('[data-qimg]');
    $('input[type=hidden]', box).value = '';
    $('[data-prev]', box).innerHTML = `<span class="muted small">${icon('image')} بدون صورة</span>`;
    c.hidden = true;
  });
}
const csv = (rows) => '﻿' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
function downloadCSV(name, rows) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const PLAY_TABS = {};

/* =====================================================================
   الطلبات
   ===================================================================== */
PLAY_TABS.orders = ({ st, query }) => {
  if (!usable(st)) return { html: `${head('الطلبات')}${notLive('قسم الطلبات')}` };
  let status = query.get('status') || 'open';
  const FILTERS = [['open', 'الحالية'], ...Object.entries(ORDER_STATUS).map(([k, v]) => [k, v.label]), ['all', 'الكل']];
  return {
    html: `${head('الطلبات', 'طلبات الخدمات المرسلة من نموذج المتجر. طلبات واتساب تصلك على واتساب مباشرة ولا تظهر هنا.', `<a class="btn btn-outline" href="/admin/settings#set-shop">${icon('settings')} إعدادات المتجر</a>`)}${deviceStrip(st)}
      ${chipsHTML(FILTERS, status)}
      <div data-list>${loading()}</div>`,
    mount(root) {
      const box = $('[data-list]', root);
      let all = [];
      const draw = () => {
        const list = all.filter((o) => status === 'all' || (status === 'open' ? ['new', 'contacted', 'in_progress'].includes(o.status) : o.status === status));
        box.innerHTML = list.length ? `<ul class="mod-list">${list.map((o) => {
          const wa = waNumber(o.phone);
          const s = ORDER_STATUS[o.status] || ORDER_STATUS.new;
          return `<li class="mod-item order-item" data-id="${esc(o.id)}">
            <div class="mod-head"><span class="order-ref" dir="ltr">#${esc(o.ref)}</span><span><b>${esc(o.serviceTitle || 'طلب عام')}</b><small>${esc(o.name)} · ${esc(relTime(o.at))}${o.uid ? ' · عضو مسجل' : ''}</small></span>${badge(s.label, s.tone)}</div>
            <p class="mod-body">${esc(o.details)}</p>
            <p class="order-contact small">${o.phone ? `<a href="tel:${esc(o.phone)}" dir="ltr">${icon('phone')} ${esc(o.phone)}</a>` : ''}${wa ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener noreferrer" data-native>${icon('message')} واتساب</a>` : ''}${o.email ? `<a href="mailto:${esc(o.email)}" dir="ltr">${icon('mail')} ${esc(o.email)}</a>` : ''}</p>
            ${o.note ? `<p class="muted small">${icon('edit')} ملاحظتك: ${esc(o.note)}</p>` : ''}
            <div class="mod-actions">
              <label class="order-status"><span class="sr-only">الحالة</span><select class="input input-sm" data-status>${Object.entries(ORDER_STATUS).map(([k, v]) => `<option value="${k}"${k === o.status ? ' selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
              <button type="button" class="btn btn-sm btn-outline" data-note>${icon('edit')} ملاحظة</button>
              <button type="button" class="btn btn-sm btn-ghost danger" data-del>${icon('trash')} حذف</button>
            </div></li>`;
        }).join('')}</ul>` : `<div class="empty empty-sm">${icon('target')}<p>${status === 'open' ? 'لا توجد طلبات حالية.' : 'لا توجد طلبات هنا.'}</p></div>`;
      };
      const load = async () => {
        box.innerHTML = loading();
        try { all = (await api('/api/shop/admin/orders')).orders; draw(); } catch (e) { box.innerHTML = failBox(e); }
      };
      const save = async (id, body, msg) => {
        try { const { order } = await api(`/api/shop/admin/orders/${encodeURIComponent(id)}`, { method: 'POST', body }); all = all.map((o) => (o.id === id ? order : o)); toast(msg); draw(); }
        catch (e) { toast(e.message, 'error'); }
      };
      root.addEventListener('change', (e) => {
        const sel = e.target.closest('[data-status]');
        if (sel) save(sel.closest('[data-id]').dataset.id, { status: sel.value }, 'حُدّثت حالة الطلب' + (all.find((o) => o.id === sel.closest('[data-id]').dataset.id)?.uid ? '، وأُبلغ العضو.' : '.'));
      });
      root.addEventListener('click', async (e) => {
        const chip = e.target.closest('[data-st]');
        if (chip) { status = chip.dataset.st; pickChip(root, chip); router.setQuery({ status: status === 'open' ? '' : status }); draw(); return; }
        const li = e.target.closest('[data-id]');
        if (!li) return;
        const id = li.dataset.id;
        if (e.target.closest('[data-note]')) {
          const cur = all.find((o) => o.id === id);
          const m = modal({ title: 'ملاحظة على الطلب', body: `<label class="field"><span>ملاحظة داخلية (لا يراها العميل)</span><textarea class="input" rows="4" maxlength="1000" data-text>${esc(cur?.note || '')}</textarea></label>`, actions: [{ label: 'إلغاء' }, { label: 'حفظ', kind: 'btn-primary', onClick: (a) => $('[data-text]', a.el).value.trim() }] });
          const v = await m.result;
          if (v !== undefined) save(id, { note: v }, 'حُفظت الملاحظة.');
          return;
        }
        const d = e.target.closest('[data-del]');
        if (d) {
          if (!(await confirmDialog({ title: 'حذف الطلب', message: 'سيُحذف الطلب نهائيًا ولا يمكن استرجاعه.', confirmLabel: 'حذف', danger: true }))) return;
          busy(d, async () => { try { await api(`/api/shop/admin/orders/${encodeURIComponent(id)}`, { method: 'DELETE' }); all = all.filter((o) => o.id !== id); toast('حُذف الطلب.'); draw(); } catch (ex) { toast(ex.message, 'error'); } });
        }
      });
      load();
    }
  };
};

/* =====================================================================
   المسابقات
   ===================================================================== */
const stateBadge = (s) => { const x = CONTEST_STATE[s] || CONTEST_STATE.active; return badge(x.label, x.tone); };
const blankQ = (type = 'single') => ({ type, text: '', image: '', options: type === 'truefalse' ? ['صح', 'خطأ'] : ['', ''], correct: [], accepted: [], points: 1, explanation: '' });

function questionEditor(q, i, { points = true, types = Object.keys(QUESTION_TYPE), total = 1 } = {}) {
  const multi = q.type === 'multi';
  const opts = q.type === 'truefalse' ? ['صح', 'خطأ'] : (q.options?.length ? q.options : ['', '']);
  return `<fieldset class="qe panel" data-qe="${i}" data-type="${esc(q.type)}" data-qid="${esc(q.id || '')}">
    <legend><span class="quiz-n">${fmtNum(i + 1)}</span> السؤال</legend>
    <div class="qe-tools">
      <select class="input input-sm" data-qtype aria-label="نوع السؤال">${types.map((t) => `<option value="${t}"${t === q.type ? ' selected' : ''}>${esc(QUESTION_TYPE[t])}</option>`).join('')}</select>
      ${total > 1 ? `<button type="button" class="icon-btn" data-qmove="-1" aria-label="تحريك للأعلى"${i === 0 ? ' disabled' : ''}>${icon('chevron-up')}</button><button type="button" class="icon-btn" data-qmove="1" aria-label="تحريك للأسفل"${i === total - 1 ? ' disabled' : ''}>${icon('chevron-down')}</button><button type="button" class="icon-btn danger" data-qdel aria-label="حذف السؤال">${icon('trash')}</button>` : ''}
    </div>
    <label class="field full"><span>نص السؤال <span class="req">*</span></span><textarea class="input" rows="2" maxlength="600" data-qtext>${esc(q.text || '')}</textarea></label>
    <div class="field full"><span>صورة (اختياري)</span>${imgPicker(`qimg-${i}`, q.image)}</div>
    ${q.type === 'text' ? `<label class="field full"><span>الإجابات المقبولة <span class="req">*</span></span><textarea class="input" rows="3" data-qaccepted placeholder="إجابة في كل سطر؛ لا يهم الهمزات والتشكيل وحالة الأحرف">${esc((q.accepted || []).join('\n'))}</textarea></label>`
      : `<div class="field full"><span>الخيارات — حدّد ${multi ? 'الإجابات الصحيحة' : 'الإجابة الصحيحة'} <span class="req">*</span></span>
        <ol class="qe-opts" data-qopts>${opts.map((o, k) => `<li><label class="qe-right" title="إجابة صحيحة"><input type="${multi ? 'checkbox' : 'radio'}" name="right-${i}" value="${k}"${(q.correct || []).includes(k) ? ' checked' : ''}><span class="sr-only">صحيحة</span></label>${q.type === 'truefalse' ? `<span class="qe-fixed">${esc(o)}</span>` : `<input class="input" maxlength="200" value="${esc(o)}" data-qopt placeholder="الخيار ${fmtNum(k + 1)}"><button type="button" class="icon-btn" data-optdel aria-label="حذف الخيار"${opts.length <= 2 ? ' disabled' : ''}>${icon('close')}</button>`}</li>`).join('')}</ol>
        ${q.type === 'truefalse' ? '' : `<button type="button" class="btn btn-ghost btn-sm" data-optadd${opts.length >= 8 ? ' disabled' : ''}>${icon('plus')} خيار</button>`}</div>`}
    <div class="form-grid">
      ${points ? `<label class="field"><span>الدرجة</span><input class="input" type="number" min="0" max="100" step="1" value="${esc(q.points ?? 1)}" data-qpoints dir="ltr"></label>` : ''}
      <label class="field${points ? '' : ' full'}"><span>شرح الإجابة (اختياري، يظهر بعد النهاية)</span><input class="input" maxlength="600" value="${esc(q.explanation || '')}" data-qexp></label>
    </div>
  </fieldset>`;
}
/** read one question block back (validation happens on the server with the same rules) */
function readQuestion(fs) {
  const type = $('[data-qtype]', fs).value;
  const q = { id: fs.dataset.qid || undefined, type, text: $('[data-qtext]', fs).value.trim(), image: $('[data-qimg] input[type=hidden]', fs).value, explanation: $('[data-qexp]', fs).value.trim() };
  const pts = $('[data-qpoints]', fs);
  if (pts) q.points = Number(pts.value || 0);
  if (type === 'text') q.accepted = $('[data-qaccepted]', fs).value.split('\n').map((x) => x.trim()).filter(Boolean);
  else {
    q.options = type === 'truefalse' ? ['صح', 'خطأ'] : $$('[data-qopt]', fs).map((x) => x.value.trim());
    q.correct = $$('.qe-right input:checked', fs).map((x) => Number(x.value));
  }
  return q;
}
/** a list of question editors that can grow, shrink, reorder and change type */
function mountQuestions(box, list, opt) {
  const draw = () => { box.innerHTML = list.map((q, i) => questionEditor(q, i, { ...opt, total: list.length })).join(''); media.hydrate(box); };
  const sync = () => { list.splice(0, list.length, ...$$('[data-qe]', box).map((fs) => ({ ...readQuestion(fs) }))); };
  box.addEventListener('change', (e) => {
    const t = e.target.closest('[data-qtype]');
    if (!t) return;
    sync();
    const i = Number(t.closest('[data-qe]').dataset.qe);
    const old = list[i];
    list[i] = { ...blankQ(t.value), id: old.id, text: old.text, image: old.image, points: old.points, explanation: old.explanation };
    if (['single', 'multi'].includes(t.value) && ['single', 'multi'].includes(old.type)) { list[i].options = old.options; list[i].correct = t.value === 'single' ? old.correct.slice(0, 1) : old.correct; }
    draw();
  });
  box.addEventListener('click', (e) => {
    const fs = e.target.closest('[data-qe]');
    if (!fs) return;
    const i = Number(fs.dataset.qe);
    if (e.target.closest('[data-optadd]')) { sync(); if (list[i].options.length < 8) list[i].options.push(''); draw(); $$(`[data-qe="${i}"] [data-qopt]`, box).pop()?.focus(); return; }
    const od = e.target.closest('[data-optdel]');
    if (od) {
      sync();
      const k = $$('[data-optdel]', fs).indexOf(od);
      list[i].options.splice(k, 1);
      list[i].correct = list[i].correct.filter((c) => c !== k).map((c) => (c > k ? c - 1 : c));
      draw(); return;
    }
    const mv = e.target.closest('[data-qmove]');
    if (mv) { sync(); const j = i + Number(mv.dataset.qmove); if (j >= 0 && j < list.length) { [list[i], list[j]] = [list[j], list[i]]; draw(); } return; }
    if (e.target.closest('[data-qdel]')) {
      confirmDialog({ title: 'حذف السؤال', message: `سيُحذف السؤال ${i + 1} من المسابقة.`, confirmLabel: 'حذف', danger: true }).then((ok) => { if (!ok) return; sync(); list.splice(i, 1); draw(); });
    }
  });
  wireImgPickers(box);
  draw();
  return { sync, draw, add(type) { sync(); list.push(blankQ(type)); draw(); $$('[data-qe]', box).pop()?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
}

function contestForm(c) {
  const ext = c.kind === 'external';
  return `<form class="adm-form" data-cform novalidate>
    <section class="panel"><h2>${icon('award')} بيانات المسابقة</h2>
      <div class="form-grid">
        <div class="field full"><span>نوع المسابقة</span><div class="seg" role="radiogroup">${Object.entries(CONTEST_KIND).map(([k, l]) => `<label class="seg-opt"><input type="radio" name="kind" value="${k}"${c.kind === k ? ' checked' : ''}${c.id ? ' disabled' : ''}><span>${esc(l)}</span></label>`).join('')}</div>${c.id ? '<small class="hint">لا يتغير نوع المسابقة بعد إنشائها.</small>' : ''}</div>
        <label class="field full"><span>العنوان <span class="req">*</span></span><input class="input" name="title" maxlength="140" value="${esc(c.title || '')}" required></label>
        <label class="field full"><span>الوصف</span><textarea class="input" name="description" rows="4" maxlength="3000">${esc(c.description || '')}</textarea></label>
        <div class="field full"><span>صورة المسابقة</span>${imgPicker('image', c.image)}</div>
        <label class="field full"><span>شروط المشاركة</span><textarea class="input" name="conditions" rows="3" maxlength="2000" placeholder="اختياري: من يحق له المشاركة، وكيف يُختار الفائز…">${esc(c.conditions || '')}</textarea></label>
        <label class="field"><span>تبدأ</span><input class="input" type="datetime-local" name="startAt" value="${esc(toLocal(c.startAt))}" dir="ltr"></label>
        <label class="field"><span>تنتهي</span><input class="input" type="datetime-local" name="endAt" value="${esc(toLocal(c.endAt))}" dir="ltr"></label>
        <label class="field"><span>الحالة</span><select class="input" name="state"><option value="auto"${(c.state || 'auto') === 'auto' ? ' selected' : ''}>تلقائية حسب التاريخين</option>${Object.entries(CONTEST_STATE).map(([k, v]) => `<option value="${k}"${c.state === k ? ' selected' : ''}>${esc(v.label)} (يدويًا)</option>`).join('')}</select></label>
        <label class="field check"><input type="checkbox" name="published"${c.published !== false ? ' checked' : ''}><span>منشورة (تظهر للزوار)</span></label>
      </div>
    </section>
    <section class="panel" data-ext${ext ? '' : ' hidden'}><h2>${icon('external')} المشاركة الخارجية</h2>
      <div class="form-grid">
        <label class="field full"><span>رابط المشاركة <span class="req">*</span></span><input class="input" name="url" dir="ltr" inputmode="url" placeholder="https://…" value="${esc(c.url || '')}"></label>
        <label class="field"><span>نص الزر</span><input class="input" name="buttonLabel" maxlength="40" value="${esc(c.buttonLabel || 'المشاركة في المسابقة')}"></label>
      </div>
    </section>
    <section class="panel" data-int${ext ? ' hidden' : ''}><h2>${icon('settings')} الإعدادات</h2>
      <div class="form-grid">
        <label class="field"><span>الوقت المسموح (دقائق، 0 = بلا حد)</span><input class="input" type="number" min="0" max="600" name="timeLimit" value="${esc(c.timeLimit ?? 0)}" dir="ltr"></label>
        <label class="field"><span>عدد الفائزين المقترح</span><input class="input" type="number" min="0" max="50" name="winnersCount" value="${esc(c.winnersCount ?? 3)}" dir="ltr"></label>
        <label class="field check"><input type="checkbox" name="showScore"${c.showScore !== false ? ' checked' : ''}><span>يرى المشارك درجته فور الإرسال</span></label>
        <label class="field check"><input type="checkbox" name="showResults"${c.showResults !== false ? ' checked' : ''}><span>عرض الترتيب والفائزين والإجابات بعد انتهاء المسابقة</span></label>
      </div>
    </section>
    <section class="panel" data-int${ext ? ' hidden' : ''}><h2>${icon('list')} الأسئلة</h2>
      <p class="muted small">التصحيح تلقائي على الخادم. المشارك لا يرى الإجابات الصحيحة إلا بعد انتهاء المسابقة (إن فعّلت عرض النتائج).</p>
      <div data-questions></div>
      <div class="actions">${Object.entries(QUESTION_TYPE).map(([k, l]) => `<button type="button" class="btn btn-outline btn-sm" data-qadd="${k}">${icon('plus')} ${esc(l)}</button>`).join('')}</div>
    </section>
    <p class="err" data-ferr role="alert"></p>
    <div class="adm-actions"><a class="btn btn-ghost" href="/admin/contests">${icon('arrow-right')} رجوع</a><span class="actions"><button type="button" class="btn btn-outline" data-preview>${icon('eye')} معاينة</button><button class="btn btn-primary" type="submit">${icon('save')} حفظ المسابقة</button></span></div>
  </form>`;
}

PLAY_TABS.contests = ({ st, query }) => {
  if (!usable(st)) return { html: `${head('المسابقات')}${notLive('قسم المسابقات')}` };
  const editId = query.get('edit'), entriesId = query.get('entries');
  const newKind = query.get('new');

  /* ---------- results of one contest ---------- */
  if (entriesId) {
    return {
      html: `${head('نتائج المسابقة', '', `<a class="btn btn-ghost" href="/admin/contests">${icon('arrow-right')} كل المسابقات</a>`)}${deviceStrip(st)}<div data-res>${loading()}</div>`,
      mount(root) {
        const box = $('[data-res]', root);
        let data;
        const draw = () => {
          const { contest: c, entries, unfinished } = data;
          const ended = c.stateNow === 'ended';
          box.innerHTML = `<section class="panel"><h2>${esc(c.title)} ${stateBadge(c.stateNow)}</h2>
              <p class="muted small">${fmtNum(entries.length)} مشاركة مكتملة${unfinished.length ? ` · ${fmtNum(unfinished.length)} بدأ ولم يُرسل` : ''} · الترتيب حسب الدرجة ثم الأسرع.</p>
              ${!ended ? `<p class="form-status">${icon('info')}<span>المسابقة لم تنتهِ بعد. يمكنك اعتماد الفائزين بعد انتهائها${c.showResults ? '، وعندها تظهر النتائج للزوار' : ''}.</span></p>` : ''}
              ${entries.length ? `<div class="table-wrap"><table class="board adm-board"><thead><tr><th>فائز</th><th>#</th><th>المشارك</th>${entries.some((e) => e.email) ? '<th>البريد</th>' : ''}<th>الدرجة</th><th>الوقت</th><th>أُرسلت</th><th></th></tr></thead><tbody>
                ${entries.map((e) => `<tr data-uid="${esc(e.uid)}"${e.winner ? ' class="is-winner"' : ''}><td><input type="checkbox" data-win${e.winner ? ' checked' : ''} aria-label="فائز"></td><td>${fmtNum(e.rank)}</td><td>${esc(e.name)}${e.late ? ` ${badge('متأخر', 'warning')}` : ''}</td>${entries.some((x) => x.email) ? `<td dir="ltr" class="small">${esc(e.email)}</td>` : ''}<td>${fmtNum(e.score)} / ${fmtNum(e.max)}</td><td>${e.seconds != null ? `${fmtNum(Math.floor(e.seconds / 60))}:${String(e.seconds % 60).padStart(2, '0')}` : '—'}</td><td class="small">${esc(fmtDateTime(e.submittedAt))}</td><td><button type="button" class="icon-btn danger" data-edel aria-label="حذف المشاركة">${icon('trash')}</button></td></tr>`).join('')}
              </tbody></table></div>
              <div class="actions" style="margin-top:12px">
                <button type="button" class="btn btn-primary" data-wsave${ended ? '' : ' disabled'}>${icon('award')} اعتماد المحددين فائزين</button>
                <button type="button" class="btn btn-outline" data-wtop${ended ? '' : ' disabled'}>${icon('star')} اختيار أعلى ${fmtNum(c.winnersCount || 3)}</button>
                <button type="button" class="btn btn-ghost" data-csv>${icon('download')} تنزيل النتائج (CSV)</button>
              </div>` : '<p class="muted">لا توجد مشاركات مكتملة بعد.</p>'}
            </section>
            ${unfinished.length ? `<section class="panel"><h2>${icon('clock')} بدأ ولم يُرسل</h2><ul class="plain-list">${unfinished.map((u) => `<li data-uid="${esc(u.uid)}">${esc(u.name)} <small class="muted">${esc(relTime(u.startedAt))}</small> <button type="button" class="btn btn-ghost btn-sm danger" data-edel>${icon('trash')} حذف</button></li>`).join('')}</ul></section>` : ''}`;
        };
        const load = async () => { try { data = await api(`/api/play/admin/contests/${encodeURIComponent(entriesId)}/entries`); draw(); } catch (e) { box.innerHTML = failBox(e); } };
        const setWinners = (body, b) => busy(b, async () => {
          try { const r = await api(`/api/play/admin/contests/${encodeURIComponent(entriesId)}/winners`, { method: 'POST', body }); toast(r.winners.length ? `اعتُمد ${r.winners.length} فائز وأُبلغوا بإشعار.` : 'لا يوجد فائزون (لم يحصل أحد على درجة).'); load(); }
          catch (e) { toast(e.message, 'error'); }
        });
        root.addEventListener('click', async (e) => {
          const ws = e.target.closest('[data-wsave]');
          if (ws) {
            const uids = $$('[data-win]:checked', box).map((x) => x.closest('[data-uid]').dataset.uid);
            if (!(await confirmDialog({ title: 'اعتماد الفائزين', message: uids.length ? `سيُعتمد ${uids.length} فائز، ويصل كل واحد منهم إشعار في حسابه، ويُسجَّل في سجل الفائزين.` : 'لم تحدد أحدًا؛ سيُلغى اعتماد الفائزين الحاليين.', confirmLabel: 'اعتماد' }))) return;
            setWinners({ uids }, ws); return;
          }
          const wt = e.target.closest('[data-wtop]');
          if (wt) {
            if (!(await confirmDialog({ title: 'اختيار الأعلى درجة', message: `سيُعتمد أصحاب المراكز الأولى (حتى ${data.contest.winnersCount || 3}) ممن حصلوا على درجة أكبر من صفر.`, confirmLabel: 'اعتماد' }))) return;
            setWinners({ top: data.contest.winnersCount || 3 }, wt); return;
          }
          if (e.target.closest('[data-csv]')) {
            downloadCSV(`contest-${entriesId}.csv`, [['المركز', 'الاسم', 'البريد', 'الدرجة', 'من', 'الثواني', 'وقت الإرسال', 'فائز'], ...data.entries.map((x) => [x.rank, x.name, x.email, x.score, x.max, x.seconds, x.submittedAt, x.winner ? 'نعم' : ''])]);
            return;
          }
          const d = e.target.closest('[data-edel]');
          if (d) {
            if (!(await confirmDialog({ title: 'حذف المشاركة', message: 'ستُحذف مشاركة هذا العضو نهائيًا، ويمكنه المشاركة من جديد إن كانت المسابقة نشطة.', confirmLabel: 'حذف', danger: true }))) return;
            busy(d, async () => { try { await api(`/api/play/admin/contests/${encodeURIComponent(entriesId)}/entries/${encodeURIComponent(d.closest('[data-uid]').dataset.uid)}`, { method: 'DELETE' }); toast('حُذفت المشاركة.'); load(); } catch (ex) { toast(ex.message, 'error'); } });
          }
        });
        load();
      }
    };
  }

  /* ---------- create / edit ---------- */
  if (editId || newKind) {
    return {
      html: `${head(editId ? 'تعديل مسابقة' : 'مسابقة جديدة')}${deviceStrip(st)}<div data-ed>${loading()}</div>`,
      async mount(root) {
        const box = $('[data-ed]', root);
        let c = { kind: newKind === 'external' ? 'external' : 'internal', published: true, state: 'auto', questions: [blankQ()], timeLimit: 0, winnersCount: 3 };
        if (editId) {
          try { c = (await api('/api/play/admin/contests')).contests.find((x) => x.id === editId); if (!c) throw new Error('المسابقة غير موجودة.'); }
          catch (e) { box.innerHTML = failBox(e); return; }
        }
        box.innerHTML = contestForm(c);
        media.hydrate(box);
        const form = $('[data-cform]', box);
        const qs = (c.questions || []).map((q) => ({ ...q }));
        const qEd = mountQuestions($('[data-questions]', form), qs.length ? qs : [blankQ()], { points: true });
        wireImgPickers($('[data-cform] > section', box));
        let dirty = false;
        form.addEventListener('input', () => { dirty = true; });
        const off = router.guard(async () => !dirty || confirmDialog({ title: 'تعديلات غير محفوظة', message: 'لم تحفظ المسابقة بعد. هل تريد المغادرة؟', confirmLabel: 'مغادرة', cancelLabel: 'البقاء' }));
        form.addEventListener('change', (e) => {
          if (e.target.name === 'kind') { const ext = e.target.value === 'external'; $$('[data-ext]', form).forEach((x) => { x.hidden = !ext; }); $$('[data-int]', form).forEach((x) => { x.hidden = ext; }); }
        });
        const collect = () => {
          qEd.sync();
          const f = form.elements;
          const kind = (form.querySelector('[name=kind]:checked') || {}).value || c.kind;
          return {
            id: c.id, kind, title: f.title.value.trim(), description: f.description.value.trim(), image: f.image.value, conditions: f.conditions.value.trim(),
            startAt: fromLocal(f.startAt.value), endAt: fromLocal(f.endAt.value), state: f.state.value, published: f.published.checked,
            url: f.url.value.trim(), buttonLabel: f.buttonLabel.value.trim(),
            timeLimit: Number(f.timeLimit.value || 0), winnersCount: Number(f.winnersCount.value || 0), showScore: f.showScore.checked, showResults: f.showResults.checked,
            questions: kind === 'internal' ? qs : []
          };
        };
        form.addEventListener('click', (e) => {
          const a = e.target.closest('[data-qadd]');
          if (a) { qEd.add(a.dataset.qadd); dirty = true; return; }
          if (e.target.closest('[data-preview]')) {
            const x = collect();
            if (x.kind === 'external') { modal({ title: 'معاينة', body: `<p>يرى الزائر زر «${esc(x.buttonLabel || 'المشاركة في المسابقة')}» ينقله إلى:</p><p dir="ltr"><code>${esc(x.url)}</code></p>` }); return; }
            const pq = x.questions.map((q, i) => ({ ...q, id: q.id || 'p' + i, options: q.type === 'truefalse' ? ['صح', 'خطأ'] : q.options || [] }));
            modal({ title: `معاينة: ${x.title || 'مسابقة'}`, size: 'lg', className: 'quiz-preview', body: `<p class="muted small">هكذا يرى المشارك الأسئلة (دون الإجابات الصحيحة). الإرسال معطّل في المعاينة.</p>${quizHTML(x, { questions: pq, deadline: x.timeLimit ? 'preview' : '' })}`, onMount(dlg) { $('[type=submit]', dlg).disabled = true; const t = $('[data-timer] b', dlg); if (t) t.textContent = `${String(x.timeLimit).padStart(2, '0')}:00`; media.hydrate(dlg); } });
          }
        });
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const x = collect();
          const err = $('[data-ferr]', form);
          if (x.startAt === 'bad' || x.endAt === 'bad') { err.textContent = 'تاريخ غير صالح.'; return; }
          err.textContent = '';
          busy(form.querySelector('[type=submit]'), async () => {
            try {
              const { contest } = await api('/api/play/admin/contests', { method: 'POST', body: { contest: x } });
              dirty = false; off();
              toast('حُفظت المسابقة.');
              router.navigate(`/admin/contests?saved=${encodeURIComponent(contest.id)}`);
            } catch (ex) { err.textContent = ex.message; err.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
          });
        });
        this.unmount = () => off();
      }
    };
  }

  /* ---------- the list ---------- */
  return {
    html: `${head('المسابقات', 'مسابقات داخلية بأسئلة وتصحيح تلقائي وترتيب للمشاركين، أو خارجية برابط مشاركة.', `<a class="btn btn-primary" href="/admin/contests?new=internal">${icon('plus')} مسابقة داخلية</a><a class="btn btn-outline" href="/admin/contests?new=external">${icon('external')} مسابقة خارجية</a>`)}${deviceStrip(st)}<div data-list>${loading()}</div>`,
    mount(root) {
      const box = $('[data-list]', root);
      const load = async () => {
        try {
          const { contests } = await api('/api/play/admin/contests');
          box.innerHTML = contests.length ? `<ul class="mod-list">${contests.map((c) => `<li class="mod-item" data-id="${esc(c.id)}">
              <div class="mod-head"><span class="adm-thumb">${mediaHTML(c.image, { seed: c.id, label: c.title, ratio: '1/1' })}</span><span><b>${esc(c.title)}</b><small>${esc(CONTEST_KIND[c.kind])}${c.startAt ? ` · من ${esc(fmtDateTime(c.startAt))}` : ''}${c.endAt ? ` · حتى ${esc(fmtDateTime(c.endAt))}` : ''}</small></span>${stateBadge(c.stateNow)}${c.published ? '' : badge('مخفية', 'muted')}</div>
              ${c.kind === 'internal' ? `<p class="muted small">${fmtNum(c.questions.length)} سؤال · ${fmtNum(c.entries)} مشاركة مكتملة${c.started > c.entries ? ` · ${fmtNum(c.started - c.entries)} لم تكتمل` : ''}${c.winners?.length ? ` · ${fmtNum(c.winners.length)} فائز` : ''}</p>` : `<p class="muted small" dir="ltr">${esc(c.url)}</p>`}
              <div class="mod-actions">
                <a class="btn btn-sm btn-primary" href="/admin/contests?edit=${encodeURIComponent(c.id)}">${icon('edit')} تعديل</a>
                ${c.kind === 'internal' ? `<a class="btn btn-sm btn-outline" href="/admin/contests?entries=${encodeURIComponent(c.id)}">${icon('users')} المشاركات والفائزون</a>` : ''}
                ${c.published ? `<a class="btn btn-sm btn-ghost" href="/contests/${encodeURIComponent(c.id)}" target="_blank" rel="noopener">${icon('eye')} عرض</a>` : ''}
                <button type="button" class="btn btn-sm btn-ghost" data-toggle>${icon(c.published ? 'eye' : 'check')} ${c.published ? 'إخفاء' : 'نشر'}</button>
                <button type="button" class="btn btn-sm btn-ghost danger" data-del>${icon('trash')} حذف</button>
              </div></li>`).join('')}</ul>`
            : `<div class="empty empty-sm">${icon('award')}<p>لا توجد مسابقات بعد. أنشئ أول مسابقة من الأزرار أعلاه.</p></div>`;
          media.hydrate(box);
          box._list = contests;
        } catch (e) { box.innerHTML = failBox(e); }
      };
      root.addEventListener('click', async (e) => {
        const li = e.target.closest('[data-id]');
        if (!li) return;
        const c = (box._list || []).find((x) => x.id === li.dataset.id);
        const t = e.target.closest('[data-toggle]');
        if (t) {
          busy(t, async () => { try { await api('/api/play/admin/contests', { method: 'POST', body: { contest: { ...c, published: !c.published } } }); toast(c.published ? 'أُخفيت المسابقة.' : 'نُشرت المسابقة.'); load(); } catch (ex) { toast(ex.message, 'error'); } });
          return;
        }
        const d = e.target.closest('[data-del]');
        if (d) {
          if (!(await confirmDialog({ title: 'حذف المسابقة', message: `ستُحذف «${c.title}» مع كل مشاركاتها نهائيًا. سجل الفائزين يبقى كما هو.`, confirmLabel: 'حذف', danger: true, typeToConfirm: c.entries ? 'حذف' : '' }))) return;
          busy(d, async () => { try { await api(`/api/play/admin/contests/${encodeURIComponent(c.id)}`, { method: 'DELETE' }); toast('حُذفت المسابقة.'); load(); } catch (ex) { toast(ex.message, 'error'); } });
        }
      });
      load();
    }
  };
};

/* =====================================================================
   سؤال اليوم
   ===================================================================== */
const D_STATE = { open: ['منشور الآن', 'success'], scheduled: ['مجدول', 'info'], paused: ['موقوف مؤقتًا', 'warning'], hidden: ['مخفي', 'muted'], closed: ['مغلق', 'muted'] };
function dailyForm(q, locked) {
  return `<form class="adm-form" data-dform novalidate>
    ${locked ? `<p class="form-status">${icon('info')}<span>وصلت إجابات على هذا السؤال؛ يمكنك تعديل النص والشرح والمواعيد، أما الخيارات والإجابة الصحيحة فمقفلة حفاظًا على العدالة.</span></p>` : ''}
    <div data-dq></div>
    <section class="panel"><h2>${icon('calendar')} النشر</h2><div class="form-grid">
      <label class="field"><span>يُنشر في</span><input class="input" type="datetime-local" name="publishAt" value="${esc(toLocal(q.publishAt))}" dir="ltr"><small class="hint">اتركه فارغًا للنشر الآن.</small></label>
      <label class="field"><span>يُغلق في (اختياري)</span><input class="input" type="datetime-local" name="closeAt" value="${esc(toLocal(q.closeAt))}" dir="ltr"><small class="hint">عند الإغلاق تظهر الإجابة الصحيحة والإحصائيات.</small></label>
      <label class="field"><span>الحالة</span><select class="input" name="status">${[['active', 'نشط'], ['paused', 'موقوف مؤقتًا (يختفي عن الزوار ويمكن تفعيله لاحقًا)'], ['hidden', 'مخفي'], ['closed', 'مغلق']].map(([k, l]) => `<option value="${k}"${(q.status || 'active') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field check"><input type="checkbox" name="showResults"${q.showResults !== false ? ' checked' : ''}><span>عرض الإحصائيات بعد الإغلاق</span></label>
      <label class="field check"><input type="checkbox" name="showWinner"${q.showWinner !== false ? ' checked' : ''}><span>إظهار اسم الفائز بالسحب للزوار</span></label>
    </div></section>
    <p class="err" data-ferr role="alert"></p>
    <div class="adm-actions"><a class="btn btn-ghost" href="/admin/daily">${icon('arrow-right')} رجوع</a><span class="actions"><button class="btn btn-primary" type="submit">${icon('save')} حفظ السؤال</button></span></div>
  </form>`;
}

PLAY_TABS.daily = ({ st, query }) => {
  if (!usable(st)) return { html: `${head('سؤال اليوم')}${notLive('قسم سؤال اليوم')}` };
  const editId = query.get('edit'), isNew = query.get('new'), ansId = query.get('answers');

  if (ansId) {
    return {
      html: `${head('إجابات السؤال', '', `<a class="btn btn-ghost" href="/admin/daily">${icon('arrow-right')} كل الأسئلة</a>`)}${deviceStrip(st)}<div data-ans>${loading()}</div>`,
      mount(root) {
        const box = $('[data-ans]', root);
        let data;
        const load = async () => {
          try {
            data = await api(`/api/play/admin/daily/${encodeURIComponent(ansId)}/answers`);
            const { question: q, answers, stats } = data;
            box.innerHTML = `<section class="panel"><h2>${esc(q.text)} ${badge(...(D_STATE[q.stateNow] || D_STATE.open))}</h2>
                <ul class="daily-admin-stats">${q.options.map((o, k) => `<li class="${q.correct.includes(k) ? 'is-right' : ''}"><span>${esc(o)}${q.correct.includes(k) ? ` ${icon('check')}` : ''}</span><b>${fmtNum(stats.counts[k])}</b></li>`).join('')}</ul>
                <p class="muted small">${fmtNum(stats.total)} إجابة · ${fmtNum(stats.right)} صحيحة</p>
                ${q.winner ? `<p class="daily-winner">${icon('award')} الفائز: <b>${esc(q.winner.name)}</b> <small class="muted">سُحب ${esc(fmtDateTime(q.winner.at))} من ${fmtNum(q.winner.pool)} إجابة صحيحة${q.winner.by ? ` · بواسطة ${esc(q.winner.by)}` : ''}</small></p>` : ''}
              </section>
              ${answers.length ? `<section class="panel"><div class="table-wrap"><table class="board"><thead><tr><th>المشارك</th>${answers.some((a) => a.email) ? '<th>البريد</th>' : ''}<th>إجابته</th><th>النتيجة</th><th>الوقت</th></tr></thead><tbody>${answers.map((a) => `<tr><td>${esc(a.name)}</td>${answers.some((x) => x.email) ? `<td dir="ltr" class="small">${esc(a.email)}</td>` : ''}<td>${esc((a.choice || []).map((k) => q.options[k]).join('، '))}</td><td>${a.correct ? badge('صحيحة', 'success') : badge('خاطئة', 'muted')}</td><td class="small">${esc(fmtDateTime(a.at))}</td></tr>`).join('')}</tbody></table></div>
                <div class="actions" style="margin-top:12px"><button type="button" class="btn btn-ghost" data-csv>${icon('download')} تنزيل الإجابات (CSV)</button></div></section>` : '<p class="muted">لا توجد إجابات بعد.</p>'}`;
          } catch (e) { box.innerHTML = failBox(e); }
        };
        root.addEventListener('click', (e) => {
          if (e.target.closest('[data-csv]')) downloadCSV(`daily-${ansId}.csv`, [['الاسم', 'البريد', 'الإجابة', 'صحيحة', 'الوقت'], ...data.answers.map((a) => [a.name, a.email, (a.choice || []).map((k) => data.question.options[k]).join(' | '), a.correct ? 'نعم' : 'لا', a.at])]);
        });
        load();
      }
    };
  }

  if (editId || isNew) {
    return {
      html: `${head(editId ? 'تعديل سؤال' : 'سؤال جديد')}${deviceStrip(st)}<div data-ed>${loading()}</div>`,
      async mount(root) {
        const box = $('[data-ed]', root);
        let q = { type: 'single', options: ['', ''], correct: [], status: 'active', publishAt: '', closeAt: '' };
        let locked = false;
        if (editId) {
          try {
            q = (await api('/api/play/admin/daily')).questions.find((x) => x.id === editId);
            if (!q) throw new Error('السؤال غير موجود.');
            locked = (q.stats?.total || 0) > 0;
          } catch (e) { box.innerHTML = failBox(e); return; }
        }
        box.innerHTML = dailyForm(q, locked);
        const form = $('[data-dform]', box);
        const list = [{ ...q }];
        const qEd = mountQuestions($('[data-dq]', form), list, { points: false, types: ['single', 'multi', 'truefalse'] });
        if (locked) $$('[data-qtype], [data-qopt], [data-optdel], [data-optadd], .qe-right input', form).forEach((x) => { x.disabled = true; });
        let dirty = false;
        form.addEventListener('input', () => { dirty = true; });
        const off = router.guard(async () => !dirty || confirmDialog({ title: 'تعديلات غير محفوظة', message: 'لم تحفظ السؤال بعد. هل تريد المغادرة؟', confirmLabel: 'مغادرة', cancelLabel: 'البقاء' }));
        this.unmount = () => off();
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          qEd.sync();
          const f = form.elements, err = $('[data-ferr]', form);
          const x = { ...list[0], id: q.id, publishAt: fromLocal(f.publishAt.value), closeAt: fromLocal(f.closeAt.value), status: f.status.value, showResults: f.showResults.checked, showWinner: f.showWinner.checked };
          if (locked) { x.options = q.options; x.correct = q.correct; x.type = q.type; }
          if (x.publishAt === 'bad' || x.closeAt === 'bad') { err.textContent = 'تاريخ غير صالح.'; return; }
          err.textContent = '';
          busy(form.querySelector('[type=submit]'), async () => {
            try { await api('/api/play/admin/daily', { method: 'POST', body: { question: x } }); dirty = false; off(); toast('حُفظ السؤال.'); router.navigate('/admin/daily'); }
            catch (ex) { err.textContent = ex.message; err.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
          });
        });
      }
    };
  }

  return {
    html: `${head('سؤال اليوم', 'أضف سؤالًا متى شئت. يظهر للزوار عند دخول الموقع ما دام منشورًا، وبعد إغلاقه تُعرض الإجابة والإحصائيات ويُسحب فائز عشوائيًا من أصحاب الإجابات الصحيحة.', `<a class="btn btn-primary" href="/admin/daily?new=1">${icon('plus')} سؤال جديد</a><a class="btn btn-ghost" href="/admin/winners">${icon('star')} سجل الفائزين</a>`)}${deviceStrip(st)}<div data-list>${loading()}</div>`,
    mount(root) {
      const box = $('[data-list]', root);
      let list = [];
      const load = async () => {
        try {
          list = (await api('/api/play/admin/daily')).questions;
          box.innerHTML = list.length ? `<ul class="mod-list">${list.map((q) => {
            const s = q.stateNow;
            return `<li class="mod-item" data-id="${esc(q.id)}">
              <div class="mod-head"><span><b>${esc(q.text)}</b><small>${q.publishAt ? `يُنشر ${esc(fmtDateTime(q.publishAt))}` : ''}${q.closeAt ? ` · يُغلق ${esc(fmtDateTime(q.closeAt))}` : ''}</small></span>${badge(...(D_STATE[s] || D_STATE.open))}</div>
              <p class="muted small">${fmtNum(q.stats.total)} إجابة · ${fmtNum(q.stats.right)} صحيحة${q.winner ? ` · ${icon('award')} الفائز: <b>${esc(q.winner.name)}</b>` : ''}</p>
              <div class="mod-actions">
                <a class="btn btn-sm btn-primary" href="/admin/daily?edit=${encodeURIComponent(q.id)}">${icon('edit')} تعديل</a>
                <a class="btn btn-sm btn-outline" href="/admin/daily?answers=${encodeURIComponent(q.id)}">${icon('users')} الإجابات</a>
                ${s === 'open' || s === 'scheduled' ? `<button type="button" class="btn btn-sm btn-ghost" data-set="paused">${icon('clock')} إيقاف مؤقت</button><button type="button" class="btn btn-sm btn-outline" data-set="closed">${icon('check')} إغلاق وعرض النتيجة</button>` : ''}
                ${s === 'paused' || s === 'hidden' ? `<button type="button" class="btn btn-sm btn-outline" data-set="active">${icon('bolt')} تفعيل</button>` : ''}
                ${s !== 'hidden' ? `<button type="button" class="btn btn-sm btn-ghost" data-set="hidden">${icon('eye')} إخفاء</button>` : ''}
                ${s === 'closed' ? `<button type="button" class="btn btn-sm ${q.winner ? 'btn-ghost' : 'btn-primary'}" data-draw>${icon('award')} ${q.winner ? 'إعادة السحب' : 'سحب الفائز'}</button>` : ''}
                <button type="button" class="btn btn-sm btn-ghost danger" data-del>${icon('trash')} حذف</button>
              </div></li>`;
          }).join('')}</ul>` : `<div class="empty empty-sm">${icon('message')}<p>لا توجد أسئلة. عند عدم وجود سؤال منشور لا يظهر شيء للزوار.</p></div>`;
        } catch (e) { box.innerHTML = failBox(e); }
      };
      root.addEventListener('click', async (e) => {
        const li = e.target.closest('[data-id]');
        if (!li) return;
        const q = list.find((x) => x.id === li.dataset.id);
        const set = e.target.closest('[data-set]');
        if (set) {
          const to = set.dataset.set;
          if (to === 'closed' && !(await confirmDialog({ title: 'إغلاق السؤال', message: 'لن تُقبل إجابات جديدة، وتظهر للزوار الإجابة الصحيحة والإحصائيات. بعدها يمكنك سحب الفائز.', confirmLabel: 'إغلاق' }))) return;
          busy(set, async () => { try { await api(`/api/play/admin/daily/${encodeURIComponent(q.id)}/status`, { method: 'POST', body: { status: to } }); toast({ closed: 'أُغلق السؤال.', paused: 'أُوقف السؤال مؤقتًا.', hidden: 'أُخفي السؤال.', active: 'فُعّل السؤال.' }[to]); load(); } catch (ex) { toast(ex.message, 'error'); } });
          return;
        }
        const dr = e.target.closest('[data-draw]');
        if (dr) {
          const redraw = !!q.winner;
          if (!q.stats.right) { toast('لا توجد إجابات صحيحة؛ لا يوجد فائز لهذا السؤال.', 'error'); return; }
          if (!(await confirmDialog({ title: redraw ? 'إعادة السحب' : 'سحب الفائز', message: redraw ? `سيُستبدل الفائز الحالي (${q.winner.name}) بسحب جديد، ويُسجَّل ذلك في سجل الفائزين. استخدمها فقط لسبب واضح (مثل حساب مخالف).` : `سحب عشوائي عادل بين ${q.stats.right} إجابة صحيحة (فرصة واحدة لكل حساب). يصل الفائز إشعار، ويُسجَّل في سجل الفائزين.`, confirmLabel: redraw ? 'إعادة السحب' : 'اسحب', danger: redraw }))) return;
          busy(dr, async () => {
            try {
              const r = await api(`/api/play/admin/daily/${encodeURIComponent(q.id)}/draw`, { method: 'POST', body: { redraw } });
              if (r.winner) modal({ title: 'الفائز', body: `<div class="order-done">${icon('award')}<p>الفائز بالسحب: <b>${esc(r.winner.name)}</b></p><p class="muted small">من بين ${fmtNum(r.winner.pool)} إجابة صحيحة · ${esc(fmtDateTime(r.winner.at))}</p></div>`, actions: [{ label: 'تم', kind: 'btn-primary' }] });
              else toast(r.message || 'لا يوجد فائز.', 'error');
              load();
            } catch (ex) { toast(ex.message, 'error'); }
          });
          return;
        }
        const d = e.target.closest('[data-del]');
        if (d) {
          if (!(await confirmDialog({ title: 'حذف السؤال', message: 'سيُحذف السؤال وكل إجاباته نهائيًا. سجل الفائزين يبقى كما هو.', confirmLabel: 'حذف', danger: true }))) return;
          busy(d, async () => { try { await api(`/api/play/admin/daily/${encodeURIComponent(q.id)}`, { method: 'DELETE' }); toast('حُذف السؤال.'); load(); } catch (ex) { toast(ex.message, 'error'); } });
        }
      });
      load();
    }
  };
};

/* =====================================================================
   سجل الفائزين
   ===================================================================== */
PLAY_TABS.winners = ({ st }) => {
  if (!usable(st)) return { html: `${head('سجل الفائزين')}${notLive('سجل الفائزين')}` };
  return {
    html: `${head('سجل الفائزين', 'كل فائز اعتُمد في مسابقة أو سُحب في سؤال اليوم، مع التاريخ ومن اعتمده. لا يُحذف من هذا السجل شيء.')}${deviceStrip(st)}<div data-list>${loading()}</div>`,
    async mount(root) {
      const box = $('[data-list]', root);
      try {
        const { items } = await api('/api/play/admin/winners');
        box.innerHTML = items.length ? `<section class="panel"><div class="table-wrap"><table class="board"><thead><tr><th>التاريخ</th><th>النوع</th><th>المسابقة / السؤال</th><th>الفائز</th><th>التفاصيل</th><th>بواسطة</th></tr></thead><tbody>${items.map((w) => `<tr><td class="small">${esc(fmtDateTime(w.at))}</td><td>${w.type === 'daily' ? badge('سؤال اليوم', 'info') : badge('مسابقة', 'accent')}</td><td>${w.type === 'contest' ? `<a href="/contests/${encodeURIComponent(w.refId)}" target="_blank" rel="noopener">${esc(w.title)}</a>` : esc(w.title)}</td><td><b>${esc(w.name)}</b></td><td class="small">${esc(w.detail || '')}</td><td class="small">${esc(w.by || '')}</td></tr>`).join('')}</tbody></table></div>
          <div class="actions" style="margin-top:12px"><button type="button" class="btn btn-ghost" data-csv>${icon('download')} تنزيل السجل (CSV)</button></div></section>`
          : `<div class="empty empty-sm">${icon('star')}<p>لا يوجد فائزون بعد.</p></div>`;
        root.addEventListener('click', (e) => { if (e.target.closest('[data-csv]')) downloadCSV('winners.csv', [['التاريخ', 'النوع', 'العنوان', 'الفائز', 'التفاصيل', 'بواسطة'], ...items.map((w) => [w.at, w.type === 'daily' ? 'سؤال اليوم' : 'مسابقة', w.title, w.name, w.detail, w.by])]); });
      } catch (e) { box.innerHTML = failBox(e); }
    }
  };
};

export const PLAY_NAV = [['orders', 'الطلبات', 'target', 'owner'], ['contests', 'المسابقات', 'award'], ['daily', 'سؤال اليوم', 'message'], ['winners', 'سجل الفائزين', 'star']];
