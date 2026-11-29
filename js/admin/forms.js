/* forms.js — renders schema fields, reads them back, validates them, and runs the interactive
 * widgets (image / gallery / file uploads, Markdown editor with preview, stage rows, slugs). */
import { $, $$, esc, icon, slugify, validSlug, safeUrl, safeImageRef, bytes, readingMinutes, minutesLabel, wordCount, todayISO } from '../core/util.js';
import { store } from '../core/store.js';
import { media } from '../core/media.js';
import { renderMarkdown } from '../core/md.js';
import { toast, busy, modal } from '../core/ui.js';
import { ICON_CHOICES } from './schemas.js';

/* ---------- nested values ("maintenance.enabled") ---------- */
export const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
export function setPath(o, p, v) { const ks = p.split('.'); let t = o; ks.slice(0, -1).forEach((k) => { if (!t[k] || typeof t[k] !== 'object') t[k] = {}; t = t[k]; }); t[ks[ks.length - 1]] = v; }

const fid = (name) => 'f-' + name.replace(/[^a-z0-9]/gi, '-');

function thumb(ref) {
  const r = safeImageRef(ref);
  if (!r) return `<span class="f-thumb-empty">${icon('image')}</span>`;
  return /^idb:/.test(r) ? `<img data-ref="${esc(r)}" alt="">` : `<img src="${esc(r)}" alt="">`;
}

function control(f, v, ctx) {
  const id = fid(f.name);
  const req = f.required ? ' required aria-required="true"' : '';
  const dir = f.ltr ? ' dir="ltr"' : '';
  const maxA = f.max ? ` maxlength="${f.max}"` : '';
  switch (f.type) {
    case 'textarea':
      return `<textarea class="input" id="${id}" name="${esc(f.name)}" rows="${f.rows || 4}"${req}${maxA}${dir}>${esc(v ?? '')}</textarea>`;
    case 'markdown':
      return `<div class="md-editor" data-md>
        <div class="md-bar" role="toolbar" aria-label="أدوات التنسيق">
          <div class="md-tabs" role="tablist"><button type="button" role="tab" class="is-on" aria-selected="true" data-md-tab="write">${icon('edit')} كتابة</button><button type="button" role="tab" aria-selected="false" data-md-tab="preview">${icon('eye')} معاينة</button></div>
          <span class="md-tools">
            <button type="button" data-md-do="h2" title="عنوان رئيسي">ع</button><button type="button" data-md-do="h3" title="عنوان فرعي"><small>ع</small></button><button type="button" data-md-do="bold" title="غامق (Ctrl+B)"><b>B</b></button><button type="button" data-md-do="italic" title="مائل (Ctrl+I)"><i>I</i></button>
            <button type="button" data-md-do="ul" title="قائمة نقطية">${icon('list')}</button><button type="button" data-md-do="ol" title="قائمة مرقّمة">1.</button><button type="button" data-md-do="quote" title="اقتباس">❝</button><button type="button" data-md-do="code" title="شيفرة داخل السطر">${icon('code')}</button><button type="button" data-md-do="pre" title="كتلة شيفرة">{ }</button>
            <button type="button" data-md-do="link" title="رابط">${icon('link')}</button><button type="button" data-md-do="hr" title="فاصل">―</button><label class="md-img" title="إدراج صورة">${icon('image')}<input type="file" accept="image/*" hidden data-md-image></label>
            <button type="button" data-md-focus title="وضع التركيز: محرر بملء الشاشة" aria-pressed="false">${icon('zoom')}</button>
          </span>
        </div>
        <textarea class="input md-input" id="${id}" name="${esc(f.name)}" rows="${f.rows || 14}"${req} dir="auto">${esc(v ?? '')}</textarea>
        <div class="md-preview prose" data-md-preview hidden></div>
        <div class="md-foot muted small" data-md-stats></div>
      </div>`;
    case 'select': {
      const val = v ?? f.def ?? '';
      return `<select class="input" id="${id}" name="${esc(f.name)}"${req}>${(f.options || []).map(([k, l]) => `<option value="${esc(k)}"${String(val) === String(k) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    }
    case 'ref': {
      const list = store.col(f.collection, store.ensureWork()).filter((x) => !x.deletedAt);
      return `<select class="input" id="${id}" name="${esc(f.name)}"><option value="">— بدون —</option>${list.map((x) => `<option value="${esc(x.id)}"${v === x.id ? ' selected' : ''}>${esc(x.title || x.name)}</option>`).join('')}</select>`;
    }
    case 'icon': {
      const val = v || f.def || 'spark';
      return `<div class="icon-pick" role="radiogroup" aria-label="${esc(f.label)}">${ICON_CHOICES.map((n) => `<label class="icon-opt" title="${n}"><input type="radio" name="${esc(f.name)}" value="${n}"${val === n ? ' checked' : ''}>${icon(n)}</label>`).join('')}</div>`;
    }
    case 'bool':
      return `<label class="switch"><input type="checkbox" id="${id}" name="${esc(f.name)}"${v ? ' checked' : ''}><span class="switch-ui" aria-hidden="true"></span><span>${esc(f.label)}</span></label>`;
    case 'tags':
      return `<input class="input" id="${id}" name="${esc(f.name)}" value="${esc((Array.isArray(v) ? v : []).join('، '))}" placeholder="مثال: برمجة، ذكاء اصطناعي"${req}>`;
    case 'list':
      return `<textarea class="input" id="${id}" name="${esc(f.name)}" rows="${Math.max(3, Math.min(10, (v || []).length + 1))}" placeholder="عنصر في كل سطر"${req}>${esc((Array.isArray(v) ? v : []).join('\n'))}</textarea>`;
    case 'date':
      return `<div class="date-row"><input class="input" type="date" id="${id}" name="${esc(f.name)}" value="${esc(/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '')}"${req} dir="ltr"><button type="button" class="btn btn-ghost btn-sm" data-date-today="${esc(f.name)}">اليوم</button><button type="button" class="btn btn-ghost btn-sm" data-date-clear="${esc(f.name)}">مسح</button></div>`;
    case 'color':
      return `<div class="color-row"><input class="input" type="color" id="${id}" name="${esc(f.name)}" value="${esc(/^#[0-9a-f]{6}$/i.test(v || '') ? v : '#0c8577')}"><div class="swatches">${['#0c8577', '#0e9f7e', '#2458ef', '#7c3aed', '#e0457b', '#ea580c', '#0f766e', '#334155'].map((c) => `<button type="button" class="swatch" style="background:${c}" data-swatch="${c}" aria-label="${c}"></button>`).join('')}</div></div>`;
    case 'url':
      return `<input class="input" type="text" inputmode="url" id="${id}" name="${esc(f.name)}" value="${esc(v ?? '')}" dir="ltr" placeholder="${f.allowPath ? 'https://… أو /projects/…' : 'https://…'}"${req}>`;
    case 'slug':
      return `<div class="slug-row"><span class="slug-pre" dir="ltr">${esc(ctx.slugPrefix || '/')}</span><input class="input" id="${id}" name="${esc(f.name)}" value="${esc(v ?? '')}" dir="ltr" data-slug-from="${esc(f.from || 'title')}"${v ? ' data-touched="1"' : ''}${req} autocomplete="off" spellcheck="false"><button type="button" class="btn btn-ghost btn-sm" data-slug-gen>${icon('refresh')} توليد</button></div>`;
    case 'image':
      return `<div class="f-image" data-image>
        <input type="hidden" name="${esc(f.name)}" value="${esc(v ?? '')}">
        <div class="f-image-preview" data-preview>${thumb(v)}</div>
        <div class="f-image-side">
          <div class="actions">
            <label class="btn btn-outline btn-sm">${icon('upload')} رفع صورة<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" hidden data-upload></label>
            <button type="button" class="btn btn-ghost btn-sm" data-url>${icon('link')} رابط</button>
            <button type="button" class="btn btn-ghost btn-sm" data-clear${v ? '' : ' hidden'}>${icon('trash')} إزالة</button>
          </div>
          <p class="hint">أو اسحب صورة وأفلتها هنا. تُصغّر الصور الكبيرة وتُضغط تلقائيًا.</p>
        </div>
      </div>`;
    case 'images': {
      const arr = Array.isArray(v) ? v : [];
      return `<div class="f-images" data-images><input type="hidden" name="${esc(f.name)}" value="${esc(JSON.stringify(arr))}">
        <div class="f-images-grid" data-list></div>
        <label class="btn btn-outline btn-sm">${icon('plus')} إضافة صور<input type="file" accept="image/*" multiple hidden data-upload></label></div>`;
    }
    case 'file':
      return `<div class="f-file" data-file><input type="hidden" name="${esc(f.name)}" value="${esc(v ?? '')}"><input type="hidden" name="${esc(f.name)}Name" value="${esc(ctx.values?.[f.name + 'Name'] || '')}">
        <div class="f-file-info" data-info></div>
        <div class="actions"><label class="btn btn-outline btn-sm">${icon('upload')} رفع ملف<input type="file" hidden data-upload></label><button type="button" class="btn btn-ghost btn-sm" data-clear>${icon('trash')} إزالة</button></div>
        <p class="hint">الحد الأقصى 10 ميغابايت. يُنشر الملف مع الموقع ويظهر زر «تحميل».</p></div>`;
    case 'stages':
      return `<div class="f-stages" data-stages><input type="hidden" name="${esc(f.name)}" value="${esc(JSON.stringify(Array.isArray(v) ? v : []))}"><div data-rows></div><button type="button" class="btn btn-outline btn-sm" data-add>${icon('plus')} إضافة مرحلة</button></div>`;
    default:
      return `<input class="input" id="${id}" name="${esc(f.name)}" value="${esc(v ?? '')}"${req}${maxA}${dir}>`;
  }
}

export function renderFields(fields, values = {}, ctx = {}) {
  return fields.map((f) => {
    if (f.type === 'section') return `<h3 class="f-section full">${f.icon ? icon(f.icon) : ''}${esc(f.label)}</h3>`;
    const v = getPath(values, f.name) ?? (f.defToday ? todayISO() : f.def);
    const wide = ['textarea', 'markdown', 'list', 'images', 'stages', 'image', 'file', 'icon'].includes(f.type) || f.wide;
    if (f.type === 'bool') return `<div class="field full f-bool" data-field="${esc(f.name)}">${control(f, v, { ...ctx, values })}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}<span class="err" data-err="${esc(f.name)}"></span></div>`;
    const counter = f.max && ['text', 'textarea', undefined].includes(f.type) ? `<span class="counter" data-count="${esc(f.name)}"></span>` : '';
    const tag = ['image', 'images', 'file', 'stages', 'icon', 'markdown', 'date', 'color', 'slug'].includes(f.type) ? 'div' : 'label';
    return `<${tag} class="field${wide ? ' full' : ''}" data-field="${esc(f.name)}"${tag === 'label' ? ` for="${fid(f.name)}"` : ''}><span>${esc(f.label)}${f.required ? ' <span class="req" aria-hidden="true">*</span>' : ''}${counter}</span>${control(f, v, { ...ctx, values })}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}<span class="err" data-err="${esc(f.name)}" role="alert"></span></${tag}>`;
  }).join('');
}

const splitTags = (s) => String(s || '').split(/[,،\n]+/).map((x) => x.trim()).filter(Boolean);

export function readForm(form, fields) {
  const out = {};
  for (const f of fields) {
    const el = form.elements[f.name];
    let v;
    if (f.type === 'bool') v = !!(el && el.checked);
    else if (f.type === 'icon') v = (form.querySelector(`input[name="${CSS.escape(f.name)}"]:checked`) || {}).value || f.def || '';
    else if (!el) continue;
    else if (f.type === 'tags') v = [...new Set(splitTags(el.value))];
    else if (f.type === 'list') v = String(el.value || '').split('\n').map((x) => x.trim()).filter(Boolean);
    else if (f.type === 'images' || f.type === 'stages') { try { v = JSON.parse(el.value || '[]'); } catch { v = []; } }
    else v = String(el.value ?? '').trim();
    setPath(out, f.name, v);
    if (f.type === 'file') out[f.name + 'Name'] = String(form.elements[f.name + 'Name']?.value || '');
  }
  return out;
}

export function validate(fields, values, { collection, id } = {}) {
  const errors = {};
  for (const f of fields) {
    const v = getPath(values, f.name);
    const empty = v == null || v === '' || (Array.isArray(v) && !v.length);
    if (f.required && empty) { errors[f.name] = 'هذا الحقل مطلوب.'; continue; }
    if (f.requiredOnPublish && empty && values.status === 'published') { errors[f.name] = 'مطلوب قبل النشر (يمكنك حفظه مسودة).'; continue; }
    if (empty) continue;
    if (f.max && typeof v === 'string' && v.length > f.max) errors[f.name] = `الحد الأقصى ${f.max} حرف.`;
    if (f.type === 'url' && !safeUrl(v, { allowRelative: !!f.allowPath })) errors[f.name] = f.allowPath ? 'اكتب رابطًا يبدأ بـ https:// أو مسارًا داخليًا يبدأ بـ /' : 'اكتب رابطًا كاملًا يبدأ بـ https://';
    if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) errors[f.name] = 'تاريخ غير صالح.';
    if (f.numeric && !/^\d{1,9}(\.\d{1,2})?$/.test(String(v).trim())) errors[f.name] = 'اكتب رقمًا فقط (مثل 150).';
    if (f.type === 'slug') {
      if (!validSlug(v)) errors[f.name] = 'استخدم أحرفًا إنجليزية صغيرة وأرقامًا وشرطات فقط، مثل: my-project';
      else if (collection && store.col(collection, store.ensureWork()).some((x) => x.slug === v && String(x.id) !== String(id) && !x.deletedAt)) errors[f.name] = 'هذا الرابط مستخدم في عنصر آخر.';
    }
  }
  return errors;
}

export function showErrors(form, errors, { focus = true } = {}) {
  $$('[data-err]', form).forEach((el) => {
    const n = el.dataset.err;
    el.textContent = errors[n] || '';
    const field = el.closest('[data-field]');
    field?.classList.toggle('has-error', !!errors[n]);
    $$('input,textarea,select', field || el.parentElement).forEach((i) => { if (errors[n]) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); });
  });
  const first = Object.keys(errors)[0];
  if (focus && first) {
    const f = form.querySelector(`[data-field="${CSS.escape(first)}"]`);
    f?.scrollIntoView({ block: 'center' });
    (f?.querySelector('input:not([type=hidden]),textarea,select,button') || f)?.focus({ preventScroll: true });
  }
}

/* ---------- widgets ---------- */
const changed = (el) => el.dispatchEvent(new Event('input', { bubbles: true }));

async function askUrl(current = '') {
  let value = null;
  const m = modal({
    title: 'إضافة صورة من رابط', size: 'sm',
    body: `<label class="field"><span>رابط الصورة</span><input class="input" data-u dir="ltr" value="${esc(/^idb:/.test(current) ? '' : current)}" placeholder="https://… أو /media/…"></label><p class="hint">يجب أن يبدأ الرابط بـ https:// أو /media/</p>`,
    actions: [{ label: 'إلغاء', kind: 'btn-ghost' }, { label: 'استخدام الرابط', kind: 'btn-primary', onClick: (api) => { const v = $('[data-u]', api.el).value.trim(); if (v && !safeImageRef(v)) { toast('الرابط غير صالح للصور.', 'error'); return false; } value = v; return true; } }]
  });
  await m.result;
  return value;
}

function mountImage(box) {
  const input = $('input[type=hidden]', box), preview = $('[data-preview]', box), clear = $('[data-clear]', box);
  const set = (v) => { input.value = v || ''; preview.innerHTML = thumb(v); clear.hidden = !v; if (/^idb:/.test(v || '')) media.hydrate(preview); changed(input); };
  const upload = async (file) => {
    box.classList.add('is-busy');
    try { set(await media.addImage(file)); toast('رُفعت الصورة.'); }
    catch (e) { toast(e.message || 'تعذر رفع الصورة.', 'error'); }
    finally { box.classList.remove('is-busy'); }
  };
  $('[data-upload]', box).addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) upload(f); });
  $('[data-url]', box).addEventListener('click', async () => { const v = await askUrl(input.value); if (v !== null) set(v); });
  clear.addEventListener('click', () => set(''));
  box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('is-drop'); });
  box.addEventListener('dragleave', () => box.classList.remove('is-drop'));
  box.addEventListener('drop', (e) => { e.preventDefault(); box.classList.remove('is-drop'); const f = e.dataTransfer.files[0]; if (f) upload(f); });
}

function mountImages(box) {
  const input = $('input[type=hidden]', box), list = $('[data-list]', box);
  let arr = []; try { arr = JSON.parse(input.value || '[]'); } catch { arr = []; }
  const draw = () => {
    list.innerHTML = arr.map((r, i) => `<div class="f-images-item"><div class="f-thumb">${thumb(r)}</div><div class="f-images-tools"><button type="button" class="icon-btn" data-mv="${i}:-1" aria-label="تقديم">${icon('chevron-right')}</button><button type="button" class="icon-btn" data-mv="${i}:1" aria-label="تأخير">${icon('chevron-left')}</button><button type="button" class="icon-btn" data-rm="${i}" aria-label="حذف">${icon('trash')}</button></div></div>`).join('') || '<p class="hint">لا توجد صور بعد.</p>';
    media.hydrate(list);
  };
  const commit = () => { input.value = JSON.stringify(arr); draw(); changed(input); };
  $('[data-upload]', box).addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    box.classList.add('is-busy');
    for (const f of files) { try { arr.push(await media.addImage(f)); } catch (err) { toast(`${f.name}: ${err.message}`, 'error'); } }
    box.classList.remove('is-busy');
    commit();
  });
  list.addEventListener('click', (e) => {
    const mv = e.target.closest('[data-mv]'), rm = e.target.closest('[data-rm]');
    if (mv) { const [i, d] = mv.dataset.mv.split(':').map(Number); const j = i + d; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; commit(); } }
    if (rm) { arr.splice(Number(rm.dataset.rm), 1); commit(); }
  });
  draw();
}

function mountFile(box) {
  const [ref, nameEl] = $$('input[type=hidden]', box), info = $('[data-info]', box);
  const draw = async () => {
    if (!ref.value) { info.innerHTML = '<span class="hint">لا يوجد ملف.</span>'; return; }
    const rec = /^idb:/.test(ref.value) ? await media.get(ref.value) : null;
    info.innerHTML = `${icon('file')} <b>${esc(nameEl.value || ref.value)}</b> ${rec ? `<span class="muted small">(${bytes(rec.size)})</span>` : ''}`;
  };
  $('[data-upload]', box).addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    box.classList.add('is-busy');
    try { ref.value = await media.addFile(f); nameEl.value = f.name; changed(ref); draw(); toast('رُفع الملف.'); }
    catch (err) { toast(err.message, 'error'); }
    finally { box.classList.remove('is-busy'); }
  });
  $('[data-clear]', box).addEventListener('click', () => { ref.value = ''; nameEl.value = ''; changed(ref); draw(); });
  draw();
}

function mountStages(box) {
  const input = $('input[type=hidden]', box), rows = $('[data-rows]', box);
  let arr = []; try { arr = JSON.parse(input.value || '[]'); } catch { arr = []; }
  const states = [['done', 'مكتملة'], ['current', 'جارية الآن'], ['next', 'قادمة']];
  const draw = () => {
    rows.innerHTML = arr.map((s, i) => `<div class="stage-row" data-i="${i}">
      <input class="input" data-k="title" value="${esc(s.title || '')}" placeholder="اسم المرحلة" aria-label="اسم المرحلة ${i + 1}">
      <select class="input" data-k="state" aria-label="حالة المرحلة">${states.map(([k, l]) => `<option value="${k}"${s.state === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <input class="input" data-k="note" value="${esc(s.note || '')}" placeholder="ملاحظة (اختيارية)" aria-label="ملاحظة">
      <span class="stage-tools"><button type="button" class="icon-btn" data-mv="-1" aria-label="لأعلى">${icon('chevron-up')}</button><button type="button" class="icon-btn" data-mv="1" aria-label="لأسفل">${icon('chevron-down')}</button><button type="button" class="icon-btn" data-rm aria-label="حذف">${icon('trash')}</button></span>
    </div>`).join('') || '<p class="hint">لا توجد مراحل. أضف مراحل التطوير بالترتيب.</p>';
  };
  const sync = () => { input.value = JSON.stringify(arr.filter((s) => s.title?.trim())); changed(input); };
  rows.addEventListener('input', (e) => { const r = e.target.closest('[data-i]'); if (!r) return; arr[Number(r.dataset.i)][e.target.dataset.k] = e.target.value; sync(); });
  rows.addEventListener('change', (e) => { const r = e.target.closest('[data-i]'); if (r && e.target.tagName === 'SELECT') { arr[Number(r.dataset.i)].state = e.target.value; sync(); } });
  rows.addEventListener('click', (e) => {
    const r = e.target.closest('[data-i]'); if (!r) return; const i = Number(r.dataset.i);
    const mv = e.target.closest('[data-mv]');
    if (mv) { const j = i + Number(mv.dataset.mv); if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; draw(); sync(); } }
    if (e.target.closest('[data-rm]')) { arr.splice(i, 1); draw(); sync(); }
  });
  $('[data-add]', box).addEventListener('click', () => { arr.push({ title: '', state: 'next', note: '' }); draw(); rows.querySelector('.stage-row:last-child input')?.focus(); });
  draw();
}

function mountMarkdown(box) {
  const ta = $('textarea', box), pv = $('[data-md-preview]', box), stats = $('[data-md-stats]', box);
  const upd = () => {
    const w = wordCount(ta.value), h = (ta.value.match(/^#{1,4}\s/gm) || []).length;
    stats.textContent = `${w} كلمة · ${minutesLabel(readingMinutes(ta.value))} قراءة تقريبًا${h ? ` · ${h} عناوين` : ''}${w && w < 150 ? ' · المقالات الجيدة غالبًا أطول من 300 كلمة' : ''}`;
  };
  const wrap = (before, after = before, placeholder = 'نص') => {
    const { selectionStart: s, selectionEnd: e, value } = ta;
    const sel = value.slice(s, e) || placeholder;
    ta.setRangeText(before + sel + after, s, e, 'end');
    ta.setSelectionRange(s + before.length, s + before.length + sel.length);
    ta.focus(); changed(ta);
  };
  const linePrefix = (p) => {
    const { selectionStart: s, value } = ta;
    const ls = value.lastIndexOf('\n', s - 1) + 1;
    ta.setRangeText(p, ls, ls, 'end'); ta.focus(); changed(ta);
  };
  box.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-md-tab]');
    if (t) {
      const prev = t.dataset.mdTab === 'preview';
      $$('[data-md-tab]', box).forEach((b) => { const on = b === t; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
      ta.hidden = prev; pv.hidden = !prev; $('.md-tools', box).hidden = prev;
      if (prev) { pv.innerHTML = renderMarkdown(ta.value).html || '<p class="muted">لا يوجد نص للمعاينة.</p>'; media.hydrate(pv); }
      return;
    }
    const d = e.target.closest('[data-md-do]')?.dataset.mdDo;
    if (!d) return;
    if (d === 'bold') wrap('**'); else if (d === 'italic') wrap('*'); else if (d === 'code') wrap('`', '`', 'code');
    else if (d === 'h2') linePrefix('## '); else if (d === 'ul') linePrefix('- '); else if (d === 'quote') linePrefix('> ');
    else if (d === 'link') wrap('[', '](https://)', 'نص الرابط');
    else if (d === 'h3') linePrefix('### '); else if (d === 'ol') linePrefix('1. ');
    else if (d === 'pre') wrap('\n```\n', '\n```\n', 'code');
    else if (d === 'hr') { ta.setRangeText('\n\n---\n\n', ta.selectionStart, ta.selectionEnd, 'end'); ta.focus(); changed(ta); }
  });
  const focusBtn = $('[data-md-focus]', box);
  const setFocus = (on) => {
    box.classList.toggle('is-focus', on); document.documentElement.classList.toggle('md-focus-open', on);
    focusBtn.setAttribute('aria-pressed', String(on)); if (on) ta.focus();
  };
  focusBtn.addEventListener('click', () => setFocus(!box.classList.contains('is-focus')));
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box.classList.contains('is-focus')) { e.stopPropagation(); setFocus(false); } });
  $('[data-md-image]', box).addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const ref = await media.addImage(f); ta.setRangeText(`\n![${f.name.replace(/\.[^.]+$/, '')}](${ref})\n`, ta.selectionStart, ta.selectionEnd, 'end'); changed(ta); toast('أُدرجت الصورة.'); }
    catch (err) { toast(err.message, 'error'); }
  });
  ta.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); wrap('**'); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') { e.preventDefault(); wrap('*'); }
  });
  ta.addEventListener('input', upd);
  upd();
}

export function mountWidgets(form) {
  $$('[data-image]', form).forEach(mountImage);
  $$('[data-images]', form).forEach(mountImages);
  $$('[data-file]', form).forEach(mountFile);
  $$('[data-stages]', form).forEach(mountStages);
  $$('[data-md]', form).forEach(mountMarkdown);
  media.hydrate(form);

  // slugs follow the title until the user edits them
  $$('[data-slug-from]', form).forEach((inp) => {
    const src = form.elements[inp.dataset.slugFrom];
    const gen = () => { const s = slugify(src?.value || ''); inp.value = s; changed(inp); };
    inp.addEventListener('input', (e) => { if (e.isTrusted) inp.dataset.touched = '1'; });
    src?.addEventListener('input', () => { if (!inp.dataset.touched) { inp.value = slugify(src.value); } });
    inp.closest('.slug-row').querySelector('[data-slug-gen]').addEventListener('click', () => { delete inp.dataset.touched; gen(); });
  });
  form.addEventListener('click', (e) => {
    const t = e.target.closest('[data-date-today]'); if (t) { const i = form.elements[t.dataset.dateToday]; i.value = todayISO(); changed(i); }
    const c = e.target.closest('[data-date-clear]'); if (c) { const i = form.elements[c.dataset.dateClear]; i.value = ''; changed(i); }
    const sw = e.target.closest('[data-swatch]'); if (sw) { const i = sw.closest('.color-row').querySelector('input[type=color]'); i.value = sw.dataset.swatch; changed(i); }
  });
  // live character counters
  const counters = () => $$('[data-count]', form).forEach((c) => { const el = form.elements[c.dataset.count]; const f = el?.maxLength > 0 ? el.maxLength : 0; c.textContent = el && el.value ? `${el.value.length}${f ? '/' + f : ''}` : ''; });
  form.addEventListener('input', counters);
  counters();
}

export { busy };
