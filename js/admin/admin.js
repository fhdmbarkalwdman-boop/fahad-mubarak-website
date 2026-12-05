/* admin.js — لوحة التحكم (الإصدار 2.03).
 * Owner: everything. Editor: limited collections, cannot publish (sends a contribution file).
 * All edits go to the local working copy; nothing reaches visitors until it is published. */
import { $, $$, esc, icon, uid, clone, debounce, fmtDate, fmtDateTime, relTime, fmtNum, bytes, nowISO, safeImageRef } from '../core/util.js';
import { store, safeLS, COLLECTIONS } from '../core/store.js';
import { media } from '../core/media.js';
import { router } from '../core/router.js';
import { getSession, setSession, clearSession } from '../core/session.js';
import { modal, confirmDialog, toast, busy } from '../core/ui.js';
import { badge, projectCard, postCard, workCard, newsCard, achievementItem, libraryCard, certCard, pathFor } from '../core/components.js';
import { STATUS, COLLECTION_LABEL, SOCIAL } from '../core/labels.js';
import { renderMarkdown } from '../core/md.js';
import { PATH_ICON, GROUP_ICON, avatarHTML } from '../core/layout.js';
import { SCHEMAS, EDITOR_COLLECTIONS, canEdit, PAGE_FORMS, SETTINGS_FORMS, HERO_FIELDS, HOME_SECTION_LABELS, ICON_CHOICES } from './schemas.js';
import { renderFields, readForm, validate, showErrors, mountWidgets, getPath } from './forms.js';
import { serverStatus, logout, AUTH_ERRORS, forget, passwordLogin } from './auth.js';
import { socialButtons, mountSocial, authField, wirePasswordHelpers } from '../core/authui.js';
import { EXTRA_TABS, navCounts, communityPanel } from './extra.js';
import { PLAY_TABS, PLAY_NAV } from './play-admin.js';
import { buildPackage, downloadDataOnly, publishDirect, exportBackup, parseImport, restoreMedia, exportContribution, exportSingleHtml, publishNow, contentStatus, restoreVersion, stopPanelVersion } from './publish.js';
import { SINGLE } from '../core/env.js';

/* admin stylesheet, loaded on first visit only (the single-file build has it inline) */
if (!SINGLE && !document.querySelector('link[data-admin-css]')) {
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = '/css/admin.css?v=2.03'; l.dataset.adminCss = '';
  document.head.append(l);
}

const W = () => store.ensureWork();
const list = (c) => (W().collections[c] || []);
const live = (c) => list(c).filter((x) => !x.deletedAt);
const me = () => getSession() || {};
const isOwner = () => me().role === 'owner';

/* ---------- navigation ---------- */
const NAV = [
  { group: '', items: [['dashboard', 'نظرة عامة', 'grid'], ['publish', 'النشر', 'upload', 'owner']] },
  { group: 'الموقع', items: [['home', 'الصفحة الرئيسية', 'home', 'owner'], ['menu', 'القوائم', 'list', 'owner'], ['pages', 'نصوص الصفحات', 'file', 'owner'], ['socials', 'روابط التواصل', 'link', 'owner'], ['seo', 'الظهور في جوجل', 'search', 'owner']] },
  { group: 'المحتوى', items: ['projects', 'achievements', 'skills', 'works', 'posts', 'news', 'gallery', 'certificates', 'library', 'initiatives', 'services', 'faq', 'interests', 'goals', 'learning', 'tools', 'pages-custom', 'changelog'].map((c) => {
    const key = c === 'pages-custom' ? 'pages' : c;
    return [c, c === 'pages-custom' ? 'صفحات مخصصة' : SCHEMAS[key].label, SCHEMAS[key].icon, EDITOR_COLLECTIONS.includes(key) ? '' : 'owner'];
  }) },
  { group: 'التفاعل والمتجر', items: PLAY_NAV },
  { group: 'المجتمع', items: [['comments', 'التعليقات', 'message'], ['submissions', 'مقالات الأعضاء', 'send'], ['members', 'الأعضاء', 'users', 'owner']] },
  { group: 'الإدارة', items: [['messages', 'الرسائل', 'mail', 'owner'], ['settings', 'الإعدادات', 'settings', 'owner'], ['data', 'البيانات والنسخ', 'archive', 'owner'], ['security', 'الأمان والدخول', 'shield']] }
];
const allowed = (tab, role) => NAV.flatMap((g) => g.items).some(([id, , , r]) => id === tab && (!r || r === role));

/* ---------- unsaved changes guard (one active form at a time) ---------- */
let active = null; // { isDirty(), label }
router.guard(async () => {
  if (!active || !active.isDirty()) return true;
  const ok = await confirmDialog({ title: 'تعديلات غير محفوظة', message: `لديك تعديلات غير محفوظة في «${active.label}».\nستبقى محفوظة كمسودة على هذا الجهاز ويمكنك استعادتها لاحقًا. هل تريد المغادرة؟`, confirmLabel: 'مغادرة', cancelLabel: 'البقاء' });
  if (ok) active = null;
  return ok;
});
router.dirty(() => !!active && active.isDirty());

let sessionSnapshotTaken = false;
const STAFF = ['owner', 'editor'];

/* ================= gate ================= */
async function gate(query) {
  const st = await serverStatus();
  const s = getSession();
  if (st.mode === 'server' || st.mode === 'device') {
    if (st.user && STAFF.includes(st.user.role)) return { ok: true, st };
    if (st.user) return { ok: false, html: notStaffScreen(st.user), mount: mountNotStaff };
    return { ok: false, html: loginScreen(st, query), mount: (root) => mountLogin(root) };
  }
  if (st.mode === 'offline' && s) return { ok: true, st, offline: true };
  return { ok: false, html: shellMsg('لا يوجد اتصال', 'تعذر التحقق من تسجيل الدخول. تحقق من اتصالك بالإنترنت ثم أعد المحاولة.', 'alert') };
}

const shellMsg = (title, text, ic = 'info') => `<section class="section"><div class="container narrow"><div class="empty">${icon(ic)}<h1>${esc(title)}</h1><p>${esc(text)}</p><div class="actions center"><a class="btn btn-primary" href="/admin" data-native>إعادة المحاولة</a><a class="btn btn-outline" href="/">الموقع</a></div></div></div></section>`;
const authLogo = () => `<span class="brand-mark big" aria-hidden="true"><svg viewBox="0 0 1140 1140"><use href="#i-logo"></use></svg></span>`;
const pwField = (name, label, auto, extra = '') => authField({ name, label, type: 'password', auto, ic: 'lock', extra });
const emailField = (value = '') => authField({ name: 'email', label: 'البريد الإلكتروني', type: 'email', auto: 'username', ic: 'mail', value });
function wireEyes(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-eye]');
    if (!b) return;
    const input = b.parentElement.querySelector('input');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(show));
    b.setAttribute('aria-label', show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
  });
}

function loginScreen(st, query) {
  const err = query.get('auth_error');
  const p = st.providers || {}, f = st.features || {};
  return `<section class="auth-wrap"><span class="auth-wrap-glow" aria-hidden="true"></span><div class="auth-card">
    <span class="auth-secure">${icon('shield')} منطقة الإدارة</span>
    ${authLogo()}
    <div class="auth-card-head">
      <h1>تسجيل الدخول</h1>
      <p class="muted">لوحة تحكم ${esc(store.settings.siteName)}.</p>
    </div>
    ${err ? `<div class="form-status err">${icon('alert')}<span>${esc(AUTH_ERRORS[err] || 'تعذر تسجيل الدخول.')}</span></div>` : ''}
    <form data-pw class="stack auth-form" novalidate>
      ${emailField()}
      ${pwField('password', 'كلمة المرور', 'current-password')}
      <span class="err" data-err role="alert"></span>
      <button class="btn btn-primary btn-lg btn-shine" type="submit">${icon('lock')} دخول</button>
    </form>
    ${socialButtons(p, { size: 'btn-lg' }) ? `<div class="auth-or"><span>أو</span></div>${socialButtons(p, { size: 'btn-lg' })}` : ''}
    ${st.mode === 'device'
      ? `<p class="muted small auth-foot">${icon('info')}<span>هذه نسخة من الموقع تعمل دون خادم. ادخل ببريد الموقع؛ في أول مرة على هذا الجهاز تُحفظ كلمة المرور التي تكتبها (مشفّرة) لهذا الجهاز.</span></p>`
      : `${!f.password ? `<p class="muted small auth-foot">${icon('info')}<span>الدخول بالبريد يُفعَّل بإضافة <code>ADMIN_EMAIL</code> و<code>ADMIN_PASSWORD_HASH</code> في إعدادات Netlify (الخطوات في README).</span></p>` : ''}
    <p class="muted small auth-foot">${icon('shield')}<span>اتصال مشفّر، وكلمة المرور تُحفظ مشفّرة في قاعدة بيانات الموقع ولا تُرسل لأي جهة أخرى.</span></p>`}
    <a class="link-btn auth-back" href="/">${icon('arrow-right')} العودة إلى الموقع</a>
  </div></section>`;
}
function mountLogin(root) {
  const form = $('[data-pw]', root);
  wireEyes(root);
  wirePasswordHelpers(root);
  mountSocial(root, () => router.loc().pathname);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('[data-err]', form);
    const email = form.email.value.trim(), password = form.password.value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = 'اكتب بريدًا إلكترونيًا صحيحًا.'; form.email.focus(); return; }
    if (!password) { err.textContent = 'اكتب كلمة المرور.'; form.password.focus(); return; }
    busy(form.querySelector('[type=submit]'), async () => {
      try {
        err.textContent = '';
        const u = await passwordLogin(email, password);
        toast(`أهلًا ${u.name}!`);
        router.refresh();
      } catch (ex) { err.textContent = ex.message; form.password.select(); }
    });
  });
  form.email.focus({ preventScroll: true });
}

function notStaffScreen(u) {
  return `<section class="auth-wrap"><span class="auth-wrap-glow" aria-hidden="true"></span><div class="auth-card">
    <span class="auth-secure">${icon('shield')} منطقة الإدارة</span>
    ${authLogo()}
    <h1>هذه الصفحة لإدارة الموقع</h1>
    <p class="muted">أنت مسجّل الدخول باسم <b>${esc(u.name)}</b>${u.email ? ` (${esc(u.email)})` : ''}، وهذا الحساب ليس من حسابات الإدارة.</p>
    <div class="actions center"><a class="btn btn-primary" href="/account">${icon('user')} حسابي</a><button type="button" class="btn btn-outline" data-switch>${icon('logout')} الدخول بحساب آخر</button></div>
    <a class="link-btn" href="/">${icon('arrow-right')} العودة إلى الموقع</a>
  </div></section>`;
}
function mountNotStaff(root) {
  $('[data-switch]', root).addEventListener('click', (e) => busy(e.currentTarget, async () => { await logout('server'); router.refresh(); }));
}

/* ================= shell ================= */
function navHTML(tab, role) {
  return NAV.map((g) => {
    const items = g.items.filter(([, , , r]) => !r || r === role);
    if (!items.length) return '';
    return `<div class="adm-navgroup">${g.group ? `<h2 class="adm-group">${esc(g.group)}</h2>` : ''}${items.map(([id, label, ic]) => `<a class="adm-link" href="/admin/${id}" data-tab="${id}"${tab === id ? ' aria-current="page"' : ''}>${icon(ic)}<span>${esc(label)}</span>${id === 'publish' && store.isDirty() ? '<span class="adm-dot" title="تغييرات غير منشورة"></span>' : ''}</a>`).join('')}</div>`;
  }).join('');
}
const tabLabel = (tab) => (NAV.flatMap((x) => x.items).find(([id]) => id === tab) || [])[1] || (SCHEMAS[tab]?.label) || 'لوحة التحكم';
const tabIcon = (tab) => (NAV.flatMap((x) => x.items).find(([id]) => id === tab) || [])[2] || 'grid';

/* ---------- automatic publishing ----------
 * On the live site (functions + Netlify Blobs) the owner's saves go to visitors by themselves: no
 * «publish» step, no files to upload, no Netlify deploy (so no deploy credits). It can be switched
 * off on a device from the Publish tab; then «نشر الآن» does it by hand. */
const AUTO_KEY = 'fm:autopublish';
const autoOn = () => safeLS.get(AUTO_KEY) !== 'off';
let autoMode = '', autoBound = false, autoTimer = 0, autoRunning = false, autoAgain = false;
let autoState = { status: 'idle', msg: '', at: '' };
const autoEligible = () => autoMode === 'server' && isOwner() && autoOn();
function autoHTML() {
  if (!autoEligible()) return '';
  const st = autoState.status;
  if (store.isStale() && st !== 'publishing') return `<div class="adm-strip is-warn adm-autopub">${icon('alert')}<span>نُشرت نسخة أحدث من الموقع من جهاز آخر، فأوقفت النشر التلقائي حتى لا تُستبدل. اختر النسخة المعتمدة من صفحة النشر.</span><a class="btn btn-sm btn-primary" href="/admin/publish">صفحة النشر</a></div>`;
  if (st === 'error') return `<div class="adm-strip is-warn adm-autopub">${icon('alert')}<span>تعذر النشر التلقائي: ${esc(autoState.msg)}</span><button type="button" class="btn btn-sm btn-primary" data-autopub-retry>${icon('refresh')} إعادة المحاولة</button></div>`;
  if (st === 'pending' || st === 'publishing' || store.isDirty()) return `<div class="adm-strip adm-autopub is-busy">${icon('upload')}<span>${st === 'publishing' ? 'جارٍ نشر تعديلاتك للزوار…' : 'تعديلاتك محفوظة، وتُنشر للزوار تلقائيًا خلال ثوانٍ…'}</span></div>`;
  if (st === 'done') return `<div class="adm-strip adm-autopub is-ok">${icon('check')}<span>نُشر للزوار ${esc(relTime(autoState.at))}${autoState.missing ? ` — ${fmtNum(autoState.missing)} صورة غير موجودة على هذا الجهاز فلم تُرفع` : ''}.</span><a class="btn btn-sm btn-ghost" href="/" target="_blank" rel="noopener">${icon('external')} عرض الموقع</a></div>`;
  return '';
}
function paintAuto() {
  const html = autoHTML();
  document.querySelectorAll('[data-autopub-slot]').forEach((el) => { el.innerHTML = html; });
}
function scheduleAuto(delay = 1500) {
  if (!autoEligible()) return;
  clearTimeout(autoTimer);
  if (autoState.status !== 'publishing') autoState = { status: 'pending', msg: '', at: '' };
  paintAuto();
  autoTimer = setTimeout(runAuto, delay);
}
async function runAuto() {
  if (!autoEligible()) return;
  if (autoRunning) { autoAgain = true; return; }
  if (store.isStale()) { autoState = { status: 'idle', msg: '', at: '' }; paintAuto(); return; }
  if (!store.isDirty()) { if (autoState.status === 'pending') autoState = { status: 'idle', msg: '', at: '' }; paintAuto(); return; }
  autoRunning = true; autoState = { status: 'publishing', msg: '', at: '' }; paintAuto();
  try {
    const r = await publishNow(() => {});
    autoState = { status: 'done', msg: '', at: r.publishedAt || nowISO(), missing: r.missing || 0 };
  } catch (e) {
    autoState = { status: 'error', msg: e.status === 409 ? 'نُشرت نسخة أحدث من جهاز آخر؛ حدّث الصفحة ثم عدّل من جديد.' : (e.message || 'خطأ غير معروف'), at: '' };
  } finally {
    autoRunning = false; paintAuto();
    if (autoAgain) { autoAgain = false; scheduleAuto(600); }
  }
}
function bindAuto(mode) {
  autoMode = mode;
  if (autoBound) return;
  autoBound = true;
  store.on((ev) => { if (ev.type === 'work' && !['init', 'adopt', 'other-tab'].includes(ev.reason)) scheduleAuto(); });
  document.addEventListener('click', (e) => { if (e.target.closest('[data-autopub-retry]')) scheduleAuto(0); });
}

function statusStrip() {
  if (!isOwner()) return '';
  if (autoEligible()) return `<div data-autopub-slot>${autoHTML()}</div>`;
  const dirty = store.isDirty(), stale = store.isStale();
  if (!dirty && !stale && !store.preview) return '';
  return `<div class="adm-strip${stale ? ' is-warn' : ''}">${icon(stale ? 'alert' : 'refresh')}<span>${stale ? 'نُشرت نسخة أحدث من الموقع بعد بدء تعديلاتك على هذا الجهاز. راجع صفحة النشر قبل المتابعة.' : 'لديك تعديلات محفوظة على هذا الجهاز ولم تُنشر للزوار بعد.'}</span>
    <button type="button" class="btn btn-sm btn-outline" data-preview-toggle>${icon('eye')} ${store.preview ? 'إنهاء المعاينة' : 'معاينة في الموقع'}</button><a class="btn btn-sm btn-primary" href="/admin/publish">النشر</a></div>`;
}

function frame(tab, inner, st) {
  const u = me();
  const user = st.user || { name: u.name, role: u.role, email: u.email };
  const via = user.email || (st.mode === 'device' ? 'حساب على هذا الجهاز' : 'حساب الموقع');
  return `<div class="adm" data-adm>
    <aside class="adm-nav" aria-label="أقسام لوحة التحكم">
      <div class="adm-user">${avatarHTML(user, 'adm-avatar')}
        <div><b>${esc(user.name || 'مستخدم')}</b><small>${user.role === 'owner' ? 'المالك' : 'محرر'} · ${esc(via)}</small></div>
        <button type="button" class="icon-btn adm-out" data-logout aria-label="تسجيل الخروج" title="تسجيل الخروج">${icon('logout')}</button></div>
      <details class="adm-sections" data-adm-sections open>
        <summary>${icon(tabIcon(tab))}<span>${esc(tabLabel(tab))}</span><small>كل الأقسام</small>${icon('chevron-down')}</summary>
        <nav class="adm-links">${navHTML(tab, u.role)}</nav>
      </details>
      <div class="adm-nav-foot"><a class="btn btn-ghost btn-sm" href="/">${icon('external')} عرض الموقع</a><a class="btn btn-ghost btn-sm" href="/account">${icon('user')} حسابي</a><button type="button" class="btn btn-ghost btn-sm" data-logout>${icon('logout')} خروج</button></div>
    </aside>
    <section class="adm-main" aria-live="polite">
      ${st.offline ? `<div class="adm-strip is-warn">${icon('alert')}<span>أنت غير متصل؛ يمكنك التعديل وسيُحفظ كل شيء على هذا الجهاز.</span></div>` : ''}
      ${statusStrip()}
      ${inner}
    </section>
  </div>`;
}

/* ================= helpers ================= */
const head = (title, desc = '', actions = '') => `<header class="adm-head"><div><h1>${esc(title)}</h1>${desc ? `<p class="muted">${esc(desc)}</p>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</header>`;
const statusBadge = (s) => { const v = STATUS[s] || STATUS.published; return badge(v.label, v.tone); };
const titleOf = (sch, x) => x[sch.titleField] || x.title || x.name || '(بدون عنوان)';
const DRAFT = (k) => `fm202:draft:${k}`;
const readDraft = (k) => { try { return JSON.parse(safeLS.get(DRAFT(k)) || 'null'); } catch { return null; } };
const writeDraft = (k, values) => safeLS.set(DRAFT(k), JSON.stringify({ at: nowISO(), values }));
const dropDraft = (k) => safeLS.remove(DRAFT(k));

function saveResult(res, okMsg = 'حُفظت التغييرات على هذا الجهاز.') {
  if (res && res.ok === false) { toast(res.error || 'تعذر الحفظ.', 'error'); return false; }
  toast(autoEligible() ? (/أُنشئت/.test(okMsg) ? okMsg : 'حُفظ، ويُنشر للزوار تلقائيًا.') : okMsg);
  return true;
}

/* a form with draft autosave + dirty tracking + Ctrl+S */
function trackForm(form, { key, label, read, onSave }) {
  let initial = JSON.stringify(read());
  const isDirty = () => JSON.stringify(read()) !== initial;
  const saved = $('[data-saved-state]', form.closest('.adm-main') || document);
  const setState = () => { if (saved) saved.textContent = isDirty() ? 'تعديلات غير محفوظة' : 'كل التغييرات محفوظة'; saved?.classList.toggle('is-dirty', isDirty()); };
  const autosave = debounce(() => { if (isDirty()) writeDraft(key, read()); else dropDraft(key); setState(); }, 500);
  form.addEventListener('input', autosave);
  form.addEventListener('change', autosave);
  form.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(form.querySelector('[type=submit]'), async () => {
      const ok = await onSave(read());
      if (ok) { initial = JSON.stringify(read()); dropDraft(key); setState(); }
    });
  });
  active = { isDirty, label };
  setState();
  return { isDirty, reset() { initial = JSON.stringify(read()); setState(); } };
}

function draftBanner(root, key, current, apply) {
  const d = readDraft(key);
  if (!d || JSON.stringify(d.values) === JSON.stringify(current)) return;
  const box = $('[data-draft]', root);
  if (!box) return;
  box.hidden = false;
  box.innerHTML = `${icon('refresh')}<span>توجد تعديلات غير محفوظة من ${esc(relTime(d.at))}. هل تريد استعادتها؟</span><button type="button" class="btn btn-sm btn-primary" data-restore>استعادة</button><button type="button" class="btn btn-sm btn-ghost" data-discard>تجاهل</button>`;
  $('[data-restore]', box).addEventListener('click', () => { apply(d.values); box.hidden = true; toast('استُعيدت المسودة. لا تنسَ الحفظ.', 'info'); });
  $('[data-discard]', box).addEventListener('click', async () => { if (await confirmDialog({ title: 'تجاهل المسودة', message: 'سيُحذف هذا النص غير المحفوظ نهائيًا.', confirmLabel: 'تجاهل', danger: true })) { dropDraft(key); box.hidden = true; } });
}

/* ================= tabs ================= */
const TABS = { ...EXTRA_TABS, ...PLAY_TABS };

/* ---------- dashboard ---------- */
TABS.dashboard = () => {
  const u = me();
  const counts = ['projects', 'achievements', 'posts', 'news', 'works', 'library', 'skills', 'certificates'].filter((c) => u.role === 'owner' || EDITOR_COLLECTIONS.includes(c));
  const recent = COLLECTIONS.filter((c) => SCHEMAS[c] && canEdit(u.role, c)).flatMap((c) => live(c).map((x) => ({ c, x }))).sort((a, b) => String(b.x.updatedAt || '').localeCompare(String(a.x.updatedAt || ''))).slice(0, 8);
  const quick = [['posts', 'مقال جديد', 'edit'], ['news', 'خبر جديد', 'bolt'], ['projects', 'مشروع جديد', 'layers'], ['achievements', 'إنجاز جديد', 'award'], ['works', 'عمل جديد', 'grid'], ['gallery', 'صورة جديدة', 'image']].filter(([c]) => canEdit(u.role, c));
  const diff = store.diff();
  return {
    html: `${head(`أهلًا ${u.name || ''} 👋`, u.role === 'owner' ? 'من هنا تدير كل محتوى الموقع.' : 'يمكنك إضافة المقالات والأخبار والأعمال والصور والمصادر، ثم إرسالها للمالك للمراجعة.')}
      <div class="adm-kpis">${counts.map((c) => `<a class="adm-kpi" href="/admin/${c}">${icon(SCHEMAS[c].icon)}<b>${fmtNum(live(c).length)}</b><small>${esc(SCHEMAS[c].label)}</small></a>`).join('')}</div>
      <div class="adm-grid">
        <section class="panel"><h2>${icon('plus')} إضافة سريعة</h2><div class="adm-quick">${quick.map(([c, l, ic]) => `<a class="btn btn-outline" href="/admin/${c}/new">${icon(ic)} ${l}</a>`).join('')}</div></section>
        ${u.role === 'owner' && autoEligible() ? `<section class="panel"><h2>${icon('upload')} حالة النشر</h2><p>${icon('check')} <b>النشر تلقائي:</b> كل ما تحفظه هنا يظهر للزوار مباشرة من قاعدة بيانات الموقع، بدون رفع ملفات وبدون نشر جديد على Netlify.</p><a class="btn btn-outline btn-sm" href="/admin/publish">${icon('settings')} إعدادات النشر والنسخ السابقة</a></section>`
          : u.role === 'owner' ? `<section class="panel"><h2>${icon('upload')} حالة النشر</h2>${diff.length ? `<p>لديك تغييرات غير منشورة في: ${diff.map((d) => `<b>${esc(COLLECTION_LABEL[d.collection] || d.collection)}</b>`).join('، ')}.</p><a class="btn btn-primary" href="/admin/publish">مراجعة ونشر</a>` : '<p class="muted">لا توجد تغييرات بانتظار النشر. الموقع المنشور مطابق لنسختك.</p>'}${store.workMeta.lastExportAt ? `<p class="muted small">آخر تجهيز للنشر: ${esc(relTime(store.workMeta.lastExportAt))}</p>` : ''}</section>`
          : `<section class="panel"><h2>${icon('send')} إرسال مساهمتك</h2><p class="muted">بعد إضافة المحتوى، صدّر ملف المساهمة وأرسله للمالك ليراجعه وينشره.</p><button type="button" class="btn btn-primary" data-contrib>${icon('download')} تصدير ملف المساهمة</button></section>`}
      </div>
      ${communityPanel()}
      <section class="panel"><h2>${icon('clock')} آخر التعديلات</h2>${recent.length ? `<ul class="adm-recent">${recent.map(({ c, x }) => `<li><a href="/admin/${c}/${encodeURIComponent(x.id)}">${icon(SCHEMAS[c].icon)}<span><b>${esc(titleOf(SCHEMAS[c], x))}</b><small>${esc(SCHEMAS[c].single)} · ${esc(relTime(x.updatedAt || x.createdAt))}</small></span>${statusBadge(x.status)}</a></li>`).join('')}</ul>` : '<p class="muted">لا توجد تعديلات بعد.</p>'}</section>
      <section class="panel adm-storage" data-storage><h2>${icon('archive')} التخزين على هذا الجهاز</h2><p class="muted small">جارٍ الحساب…</p></section>`,
    async mount(root) {
      $('[data-contrib]', root)?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
        const n = await exportContribution(EDITOR_COLLECTIONS, me().name || 'محرر');
        toast(n ? `صُدّر ملف المساهمة (${n} عنصر). أرسله للمالك.` : 'لا توجد تعديلات جديدة لتصديرها.', n ? 'success' : 'info');
      }));
      const box = $('[data-storage]', root);
      try {
        const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
        const files = await media.list();
        const size = files.reduce((n, f) => n + (f.size || 0), 0);
        box.innerHTML = `<h2>${icon('archive')} التخزين على هذا الجهاز</h2><p>${fmtNum(files.length)} ملف مرفوع (${bytes(size)})${est ? ` · المساحة المستخدمة ${bytes(est.usage)} من ${bytes(est.quota)}` : ''}.</p><p class="muted small">انسخ احتياطيًا بانتظام من «البيانات والنسخ» حتى لا تفقد عملك إذا مُسحت بيانات المتصفح.</p>`;
      } catch { box.remove(); }
    }
  };
};

/* ---------- collection list ---------- */
function collectionList(col, query) {
  const sch = SCHEMAS[col];
  const fkey = sch.filters ? Object.keys(sch.filters)[0] : '';
  const fopts = fkey ? sch.filters[fkey] : {};
  const state = { q: query.get('q') || '', status: query.get('status') || 'all', f: query.get('f') || 'all' };
  const base = `/admin/${col === 'pages' ? 'pages-custom' : col}`;
  const items = () => {
    let l = live(col);
    l = sch.ordered ? l.slice().sort((a, b) => (a.order ?? 999) - (b.order ?? 999)) : l.slice().sort((a, b) => String(b[sch.sortField] || b.createdAt || '').localeCompare(String(a[sch.sortField] || a.createdAt || '')));
    return l.filter((x) => (state.status === 'all' || (x.status || 'published') === state.status) && (state.f === 'all' || x[fkey] === state.f) && (!state.q || JSON.stringify(x).toLowerCase().includes(state.q.toLowerCase())));
  };
  const trashN = list(col).filter((x) => x.deletedAt).length;
  return {
    html: `${head(sch.label, sch.note || `${fmtNum(live(col).length)} ${sch.single}`, `<a class="btn btn-primary" href="${base}/new">${icon('plus')} إضافة ${esc(sch.single)}</a>`)}
      <div class="toolbar">
        <label class="search-field">${icon('search')}<span class="sr-only">بحث</span><input type="search" class="input" data-q value="${esc(state.q)}" placeholder="بحث في ${esc(sch.label)}…"></label>
        <select class="input" data-status aria-label="الحالة"><option value="all">كل الحالات</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}"${state.status === k ? ' selected' : ''}>${v.label}</option>`).join('')}</select>
        ${fkey ? `<select class="input" data-f aria-label="التصنيف"><option value="all">الكل</option>${Object.entries(fopts).map(([k, v]) => `<option value="${k}"${state.f === k ? ' selected' : ''}>${esc(typeof v === 'string' ? v : v.label)}</option>`).join('')}</select>` : ''}
      </div>
      <div data-list></div>
      ${trashN && isOwner() ? `<p class="muted small" style="margin-top:14px">${icon('trash')} في سلة المحذوفات ${fmtNum(trashN)} عنصر — <a class="link-btn" href="/admin/data#trash">استعادة</a></p>` : ''}`,
    mount(root) {
      const box = $('[data-list]', root);
      const draw = () => {
        const l = items();
        const canMove = sch.ordered && state.q === '' && state.status === 'all' && state.f === 'all';
        box.innerHTML = l.length ? `<ul class="adm-rows">${l.map((x, i) => `<li class="adm-row" data-id="${esc(x.id)}">
            <a class="adm-row-main" href="${base}/${encodeURIComponent(x.id)}">${rowThumb(x)}<span><b>${esc(titleOf(sch, x))}</b><small>${esc(sch.sub ? sch.sub(x) : '')}${x.updatedAt ? ` · ${esc(relTime(x.updatedAt))}` : ''}</small></span></a>
            ${statusBadge(x.status)}${x.featured ? badge('مميز', 'warning', 'star') : ''}
            <span class="adm-row-tools">
              ${canMove ? `<button type="button" class="icon-btn" data-move="-1" aria-label="نقل لأعلى" ${i === 0 ? 'disabled' : ''}>${icon('chevron-up')}</button><button type="button" class="icon-btn" data-move="1" aria-label="نقل لأسفل" ${i === l.length - 1 ? 'disabled' : ''}>${icon('chevron-down')}</button>` : ''}
              <button type="button" class="icon-btn" data-dup aria-label="تكرار">${icon('copy')}</button>
              <button type="button" class="icon-btn danger" data-del aria-label="حذف">${icon('trash')}</button>
            </span></li>`).join('')}</ul>`
          : `<div class="empty">${icon(sch.icon)}<h3>${state.q || state.status !== 'all' || state.f !== 'all' ? 'لا توجد نتائج مطابقة' : `لا يوجد ${esc(sch.single)} بعد`}</h3><a class="btn btn-primary" href="${base}/new">${icon('plus')} إضافة ${esc(sch.single)}</a></div>`;
        media.hydrate(box);
        router.setQuery({ q: state.q, status: state.status, f: state.f });
      };
      $('[data-q]', root).addEventListener('input', debounce((e) => { state.q = e.target.value.trim(); draw(); }, 150));
      $('[data-status]', root).addEventListener('change', (e) => { state.status = e.target.value; draw(); });
      $('[data-f]', root)?.addEventListener('change', (e) => { state.f = e.target.value; draw(); });
      box.addEventListener('click', async (e) => {
        const row = e.target.closest('[data-id]'); if (!row) return;
        const id = row.dataset.id;
        const mv = e.target.closest('[data-move]');
        if (mv) {
          const ids = items().map((x) => x.id); const i = ids.indexOf(id); const j = i + Number(mv.dataset.move);
          if (j < 0 || j >= ids.length) return;
          [ids[i], ids[j]] = [ids[j], ids[i]];
          if (saveResult(store.reorder(col, ids), 'تغيّر الترتيب.')) { draw(); box.querySelector(`[data-id="${CSS.escape(id)}"] [data-move="${mv.dataset.move}"]`)?.focus(); }
          return;
        }
        if (e.target.closest('[data-dup]')) {
          const src = list(col).find((x) => x.id === id);
          const copy = { ...clone(src), id: uid(col.slice(0, 2) + '-'), status: 'draft', featured: false, order: (src.order ?? 0) + 0.5 };
          copy[sch.titleField] = `${titleOf(sch, src)} (نسخة)`;
          if (copy.slug) copy.slug = `${copy.slug}-copy-${copy.id.slice(-4)}`;
          if (saveResult(store.upsert(col, copy, me().name), 'أُنشئت نسخة كمسودة.')) router.navigate(`${base}/${encodeURIComponent(copy.id)}`);
          return;
        }
        if (e.target.closest('[data-del]')) {
          const x = list(col).find((y) => y.id === id);
          if (!(await confirmDialog({ title: `حذف ${sch.single}`, message: `هل تريد حذف «${titleOf(sch, x)}»؟\nسيُنقل إلى سلة المحذوفات ويمكنك استعادته.`, confirmLabel: 'حذف', danger: true }))) return;
          if (saveResult(store.trash(col, id), 'نُقل إلى سلة المحذوفات.')) { draw(); undoToast(col, id); }
        }
      });
      draw();
    }
  };
}
function rowThumb(x) {
  const ref = x.cover || x.image || (x.images || [])[0];
  const r = safeImageRef(ref);
  if (!r) return '';
  return `<span class="adm-thumb">${/^idb:/.test(r) ? `<img data-ref="${esc(r)}" alt="">` : `<img src="${esc(r)}" alt="" loading="lazy">`}</span>`;
}
function undoToast(col, id) {
  const stack = $('#toast-stack');
  const el = stack?.lastElementChild;
  if (!el) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn btn-sm btn-light'; b.textContent = 'تراجع';
  b.addEventListener('click', () => { store.restore(col, id); toast('استُعيد العنصر.'); router.refresh(); el.remove(); });
  el.insertBefore(b, el.querySelector('.toast-close'));
}

/* ---------- item editor ---------- */
function itemEditor(col, id) {
  const sch = SCHEMAS[col];
  const base = `/admin/${col === 'pages' ? 'pages-custom' : col}`;
  const isNew = id === 'new';
  const existing = isNew ? null : list(col).find((x) => String(x.id) === String(id));
  if (!isNew && !existing) return { html: `<div class="empty">${icon('search')}<h3>العنصر غير موجود</h3><a class="btn btn-outline" href="${base}">العودة إلى القائمة</a></div>` };
  const newId = isNew ? uid(col.slice(0, 2) + '-') : existing.id;
  const owner = isOwner();
  const item = existing || {};
  const statuses = owner ? ['published', 'draft', 'review', 'archived'] : ['draft', 'review'];
  const curStatus = item.status && statuses.includes(item.status) ? item.status : owner ? 'published' : 'review';
  const draftKey = `${col}:${isNew ? 'new' : id}`;
  const slugPrefix = { projects: '/projects/', posts: '/articles/', pages: '/p/' }[col];
  return {
    html: `${head(isNew ? `${sch.single} جديد` : titleOf(sch, item), isNew ? '' : `آخر تعديل ${relTime(item.updatedAt || item.createdAt)}${item.status === 'published' && !item.deletedAt ? '' : ''}`, `<a class="btn btn-ghost" href="${base}">${icon('arrow-right')} القائمة</a>${!isNew && item.status === 'published' && pathFor(col, item) !== '/' ? `<a class="btn btn-ghost" href="${pathFor(col, item)}" target="_blank" rel="noopener">${icon('external')} في الموقع</a>` : ''}`)}
      <div class="adm-draft" data-draft hidden></div>
      <form class="adm-form" data-form novalidate>
        <div class="form-grid">${renderFields(sch.fields, item, { slugPrefix })}</div>
        <div class="adm-actions">
          <label class="adm-status"><span>الحالة</span><select class="input" name="__status">${statuses.map((s) => `<option value="${s}"${s === curStatus ? ' selected' : ''}>${STATUS[s].label}</option>`).join('')}</select></label>
          <span class="adm-saved" data-saved-state aria-live="polite"></span>
          <span class="actions">
            ${!isNew ? `<button type="button" class="btn btn-ghost danger" data-delete>${icon('trash')} حذف</button>` : ''}
            <button type="button" class="btn btn-outline" data-preview>${icon('eye')} معاينة</button>
            <button type="submit" class="btn btn-primary">${icon('save')} حفظ</button>
          </span>
        </div>
        <p class="muted small adm-tip">${icon('info')} يُحفظ على هذا الجهاز ويظهر للزوار بعد النشر. اختصار الحفظ: Ctrl+S. تُحفظ مسودة تلقائيًا أثناء الكتابة.</p>
      </form>`,
    mount(root) {
      const form = $('[data-form]', root);
      mountWidgets(form);
      const read = () => ({ ...readForm(form, sch.fields), status: form.__status.value });
      const t = trackForm(form, {
        key: draftKey, label: titleOf(sch, item) || sch.single, read,
        onSave: async (values) => {
          const errors = validate(sch.fields, values, { collection: col, id: newId });
          showErrors(form, errors);
          if (Object.keys(errors).length) { toast('تحقق من الحقول المظللة.', 'error'); return false; }
          const payload = { ...values, id: newId };
          if (isNew && sch.ordered) payload.order = Math.max(-1, ...live(col).map((x) => x.order ?? 0)) + 1;
          if (col === 'posts' && !payload.author) payload.author = store.settings.siteName;
          if (col === 'posts' && payload.status === 'published' && !payload.publishedAt) payload.publishedAt = new Date().toISOString().slice(0, 10);
          const ok = saveResult(store.upsert(col, payload, me().name), payload.status === 'published' ? 'حُفظ. سيظهر للزوار بعد النشر.' : 'حُفظ.');
          if (ok && isNew) { dropDraft(draftKey); router.replaceURL(`${base}/${encodeURIComponent(newId)}`); }
          return ok;
        }
      });
      draftBanner(root, draftKey, read(), (values) => {
        // re-render the form with the draft values
        const grid = $('.form-grid', form);
        grid.innerHTML = renderFields(sch.fields, values, { slugPrefix });
        if (values.status && form.__status.querySelector(`option[value="${values.status}"]`)) form.__status.value = values.status;
        mountWidgets(form);
        form.dispatchEvent(new Event('input'));
      });
      $('[data-preview]', root).addEventListener('click', () => previewItem(col, { ...item, ...read(), id: newId }));
      $('[data-delete]', root)?.addEventListener('click', async () => {
        if (!(await confirmDialog({ title: `حذف ${sch.single}`, message: `هل تريد حذف «${titleOf(sch, item)}»؟ سيُنقل إلى سلة المحذوفات.`, confirmLabel: 'حذف', danger: true }))) return;
        if (saveResult(store.trash(col, newId), 'نُقل إلى سلة المحذوفات.')) { dropDraft(draftKey); active = null; router.navigate(base); }
      });
      (form.querySelector('input:not([type=hidden]),textarea') || form).focus({ preventScroll: true });
      return t;
    }
  };
}

function previewItem(col, x) {
  let html;
  const card = { projects: projectCard, posts: postCard, works: workCard, news: (n) => `<div class="news-list">${newsCard(n)}</div>`, achievements: (a) => `<div class="timeline">${achievementItem(a, { linkTitle: false })}</div>`, library: libraryCard, certificates: certCard }[col];
  if (col === 'posts' || col === 'pages') html = `<article><h1 class="page-title" style="font-size:1.8rem">${esc(x.title || '')}</h1>${x.excerpt ? `<p class="page-desc">${esc(x.excerpt)}</p>` : ''}<div class="prose" style="margin-top:18px">${renderMarkdown(x.body).html}</div></article>`;
  else if (card) html = `<div style="max-width:${col === 'achievements' || col === 'news' ? '760px' : '380px'};margin-inline:auto">${card(x)}</div>`;
  else html = `<div class="panel"><h2>${esc(titleOf(SCHEMAS[col], x))}</h2>${x.description || x.answer ? `<p>${esc(x.description || x.answer)}</p>` : ''}</div>`;
  modal({ title: 'معاينة قبل الحفظ', size: 'lg', body: `<div class="adm-preview">${html}</div><p class="muted small" style="margin-top:14px">${icon('info')} هذه معاينة للنص الحالي في النموذج، ولم يُحفظ بعد.</p>`, onMount: (d) => media.hydrate(d) });
}

/* ---------- home ---------- */
TABS.home = () => {
  const s = W().settings;
  let sections = clone(W().home.sections);
  return {
    html: `${head('الصفحة الرئيسية', 'النصوص الرئيسية والصورة الشخصية، وترتيب أقسام الصفحة وإظهارها.')}
      <div class="adm-draft" data-draft hidden></div>
      <form class="adm-form" data-form novalidate>
        <section class="panel"><h2>${icon('user')} الواجهة والتعريف</h2><div class="form-grid">${renderFields(HERO_FIELDS, s)}</div></section>
        <section class="panel"><h2>${icon('list')} أقسام الصفحة</h2><p class="muted small">رتّب الأقسام بالأسهم، وأخفِ ما لا تريده، وغيّر عناوينها.</p><ul class="adm-sections" data-sections></ul></section>
        <div class="adm-actions"><span class="adm-saved" data-saved-state></span><span class="actions"><button type="button" class="btn btn-outline" data-preview-site>${icon('eye')} معاينة في الموقع</button><button class="btn btn-primary" type="submit">${icon('save')} حفظ</button></span></div>
      </form>`,
    mount(root) {
      const form = $('[data-form]', root), ul = $('[data-sections]', root);
      const draw = () => {
        ul.innerHTML = sections.map((x, i) => `<li class="adm-sec${x.visible === false ? ' is-off' : ''}" data-i="${i}">
          <label class="switch"><input type="checkbox" data-vis${x.visible !== false ? ' checked' : ''} aria-label="إظهار ${esc(HOME_SECTION_LABELS[x.id])}"><span class="switch-ui"></span></label>
          <span class="adm-sec-name">${esc(HOME_SECTION_LABELS[x.id] || x.id)}</span>
          <input class="input input-sm" data-title value="${esc(x.title || '')}" placeholder="عنوان القسم" aria-label="عنوان قسم ${esc(HOME_SECTION_LABELS[x.id])}">
          <span class="adm-row-tools"><button type="button" class="icon-btn" data-mv="-1" aria-label="لأعلى"${i === 0 ? ' disabled' : ''}>${icon('chevron-up')}</button><button type="button" class="icon-btn" data-mv="1" aria-label="لأسفل"${i === sections.length - 1 ? ' disabled' : ''}>${icon('chevron-down')}</button></span>
        </li>`).join('');
      };
      ul.addEventListener('input', (e) => { const li = e.target.closest('[data-i]'); if (!li) return; const x = sections[Number(li.dataset.i)]; if (e.target.matches('[data-title]')) x.title = e.target.value; if (e.target.matches('[data-vis]')) { x.visible = e.target.checked; li.classList.toggle('is-off', !x.visible); } });
      ul.addEventListener('click', (e) => { const mv = e.target.closest('[data-mv]'); if (!mv) return; const i = Number(mv.closest('[data-i]').dataset.i), j = i + Number(mv.dataset.mv); if (j < 0 || j >= sections.length) return; [sections[i], sections[j]] = [sections[j], sections[i]]; draw(); ul.querySelector(`[data-i="${j}"] [data-mv="${mv.dataset.mv}"]`)?.focus(); form.dispatchEvent(new Event('input')); });
      draw();
      mountWidgets(form);
      const read = () => ({ hero: readForm(form, HERO_FIELDS), sections: clone(sections) });
      trackForm(form, { key: 'home', label: 'الصفحة الرئيسية', read, onSave: ({ hero, sections: secs }) => {
        const errs = validate(HERO_FIELDS, hero); showErrors(form, errs); if (Object.keys(errs).length) return false;
        store.setSettings(hero); return saveResult(store.setHome(secs));
      } });
      draftBanner(root, 'home', read(), (v) => { sections = v.sections; draw(); $$('.form-grid', form)[0].innerHTML = renderFields(HERO_FIELDS, v.hero); mountWidgets(form); form.dispatchEvent(new Event('input')); });
      $('[data-preview-site]', root).addEventListener('click', async () => {
        if (active?.isDirty() && !(await confirmDialog({ title: 'حفظ أولًا', message: 'المعاينة تعرض آخر نسخة محفوظة. احفظ تعديلاتك أولًا لتظهر في المعاينة.', confirmLabel: 'المعاينة على أي حال' }))) return;
        store.setPreview(true); active = null; router.navigate('/');
      });
    }
  };
};

/* ---------- menu ---------- */
TABS.menu = () => {
  let menu = clone(W().menu);
  const PATHS = [['/', 'الرئيسية'], ...Object.entries({ '/about': 'من أنا', '/cv': 'سيرتي الذاتية', '/skills': 'خبراتي ومهاراتي', '/interests': 'اهتماماتي', '/goals': 'أهدافي المستقبلية', '/learning': 'ماذا أتعلم الآن؟', '/tools': 'أدواتي المفضلة', '/achievements': 'إنجازاتي', '/projects': 'مشاريعي', '/works': 'أعمالي', '/initiatives': 'مبادراتي', '/certificates': 'شهاداتي ودوراتي', '/gallery': 'معرض الصور', '/articles': 'مقالاتي', '/blog': 'مدونتي', '/news': 'أخباري', '/library': 'مكتبتي الرقمية', '/tech': 'التقنية والبرمجة', '/ai': 'الذكاء الاصطناعي', '/cybersecurity': 'الأمن السيبراني', '/services': 'المتجر والخدمات', '/contests': 'المسابقات', '/daily': 'سؤال اليوم', '/contact': 'تواصل معي', '/faq': 'الأسئلة الشائعة', '/versions': 'إصدارات الموقع', '/about-site': 'حول الموقع' }), ...live('pages').map((p) => [`/p/${p.slug}`, p.title])];
  const row = (m, gi, ci, n) => `<li class="adm-menu-row${m.visible === false ? ' is-off' : ''}" data-g="${gi}"${ci != null ? ` data-c="${ci}"` : ''}>
    <label class="switch"><input type="checkbox" data-vis${m.visible !== false ? ' checked' : ''} aria-label="إظهار"><span class="switch-ui"></span></label>
    ${icon(m.icon || PATH_ICON[m.path] || GROUP_ICON[m.id] || 'compass')}
    <input class="input input-sm" data-label value="${esc(m.label)}" aria-label="اسم العنصر">
    <span class="muted small adm-path" dir="ltr">${m.children ? 'مجموعة' : esc(m.path || '')}</span>
    <button type="button" class="chip chip-xs${m.isNew ? ' is-active' : ''}" data-isnew aria-pressed="${!!m.isNew}" title="شارة «جديد» تظهر بجانب العنصر أثناء فترة رسالة التحديث">جديد</button>
    <span class="adm-row-tools">
      ${ci != null ? `<select class="input input-sm" data-move-to aria-label="نقل إلى مجموعة"><option value="">نقل إلى…</option>${menu.map((g, k) => g.children && k !== gi ? `<option value="${k}">${esc(g.label)}</option>` : '').join('')}<option value="top">القائمة الرئيسية</option></select>` : ''}
      <button type="button" class="icon-btn" data-mv="-1" aria-label="لأعلى"${n.first ? ' disabled' : ''}>${icon('chevron-up')}</button>
      <button type="button" class="icon-btn" data-mv="1" aria-label="لأسفل"${n.last ? ' disabled' : ''}>${icon('chevron-down')}</button>
      ${String(m.id).startsWith('c-') ? `<button type="button" class="icon-btn danger" data-rm aria-label="حذف">${icon('trash')}</button>` : ''}
    </span></li>`;
  return {
    html: `${head('القوائم', 'رتّب عناصر القائمة ومجموعاتها، وأظهر أو أخفِ ما تريد، وأضف روابط جديدة.')}
      <form class="adm-form" data-form novalidate>
        <section class="panel"><ul class="adm-menu" data-tree></ul></section>
        <section class="panel"><h2>${icon('plus')} إضافة عنصر</h2><div class="form-grid">
          <label class="field"><span>الاسم</span><input class="input" data-new-label placeholder="مثال: مشروع التخرج"></label>
          <label class="field"><span>الرابط</span><input class="input" data-new-path dir="ltr" list="adm-paths" placeholder="/projects أو https://…"><datalist id="adm-paths">${PATHS.map(([p, l]) => `<option value="${esc(p)}">${esc(l)}</option>`).join('')}</datalist></label>
          <label class="field"><span>المكان</span><select class="input" data-new-group><option value="top">القائمة الرئيسية</option>${menu.map((g, k) => g.children ? `<option value="${k}">${esc(g.label)}</option>` : '').join('')}<option value="new-group">مجموعة جديدة بهذا الاسم</option></select></label>
          <div class="field" style="align-self:end"><button type="button" class="btn btn-outline" data-add>${icon('plus')} إضافة</button></div>
        </div></section>
        <div class="adm-actions"><span class="adm-saved" data-saved-state></span><span class="actions"><button type="button" class="btn btn-ghost" data-reset>${icon('undo')} تراجع عن التعديلات</button><button class="btn btn-primary" type="submit">${icon('save')} حفظ القائمة</button></span></div>
      </form>`,
    mount(root) {
      const form = $('[data-form]', root), tree = $('[data-tree]', root);
      const draw = () => {
        tree.innerHTML = menu.map((m, gi) => `${row(m, gi, null, { first: gi === 0, last: gi === menu.length - 1 })}${m.children ? `<li class="adm-menu-children"><ul>${m.children.map((c, ci) => row(c, gi, ci, { first: ci === 0, last: ci === m.children.length - 1 })).join('')}</ul></li>` : ''}`).join('');
      };
      const at = (li) => { const g = Number(li.dataset.g); const c = li.dataset.c != null ? Number(li.dataset.c) : null; return { g, c, arr: c == null ? menu : menu[g].children, i: c == null ? g : c, item: c == null ? menu[g] : menu[g].children[c] }; };
      tree.addEventListener('input', (e) => { const li = e.target.closest('li[data-g]'); if (!li) return; const { item } = at(li); if (e.target.matches('[data-label]')) item.label = e.target.value; if (e.target.matches('[data-vis]')) { item.visible = e.target.checked; li.classList.toggle('is-off', !item.visible); } });
      tree.addEventListener('change', (e) => {
        if (!e.target.matches('[data-move-to]') || !e.target.value) return;
        const li = e.target.closest('li[data-g]'); const { arr, i, item } = at(li);
        arr.splice(i, 1);
        if (e.target.value === 'top') menu.push(item); else menu[Number(e.target.value)].children.push(item);
        draw(); form.dispatchEvent(new Event('input'));
      });
      tree.addEventListener('click', async (e) => {
        const li = e.target.closest('li[data-g]'); if (!li) return;
        const { arr, i, item } = at(li);
        if (e.target.closest('[data-isnew]')) { item.isNew = !item.isNew; if (!item.isNew) delete item.isNew; draw(); form.dispatchEvent(new Event('input')); return; }
        const mv = e.target.closest('[data-mv]');
        if (mv) { const j = i + Number(mv.dataset.mv); if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; draw(); form.dispatchEvent(new Event('input')); }
        if (e.target.closest('[data-rm]')) {
          if (item.children?.length && !(await confirmDialog({ title: 'حذف المجموعة', message: 'ستُنقل عناصر المجموعة إلى القائمة الرئيسية.', confirmLabel: 'حذف', danger: true }))) return;
          arr.splice(i, 1); if (item.children) menu.push(...item.children); draw(); form.dispatchEvent(new Event('input'));
        }
      });
      $('[data-add]', root).addEventListener('click', () => {
        const label = $('[data-new-label]', root).value.trim(), path = $('[data-new-path]', root).value.trim(), where = $('[data-new-group]', root).value;
        if (!label) { toast('اكتب اسم العنصر.', 'error'); return; }
        if (where === 'new-group') { menu.push({ id: uid('c-'), label, visible: true, children: [] }); }
        else {
          if (!/^(\/|https?:\/\/)/.test(path)) { toast('الرابط يجب أن يبدأ بـ / أو https://', 'error'); return; }
          const item = { id: uid('c-'), label, path, visible: true };
          if (where === 'top') menu.push(item); else menu[Number(where)].children.push(item);
        }
        $('[data-new-label]', root).value = ''; $('[data-new-path]', root).value = '';
        draw(); form.dispatchEvent(new Event('input')); toast('أُضيف العنصر. لا تنسَ الحفظ.', 'info');
      });
      $('[data-reset]', root).addEventListener('click', () => { menu = clone(W().menu); draw(); form.dispatchEvent(new Event('input')); });
      draw();
      trackForm(form, { key: 'menu', label: 'القوائم', read: () => clone(menu), onSave: (m) => {
        const bad = m.some((x) => !String(x.label).trim() || (x.children || []).some((c) => !String(c.label).trim()));
        if (bad) { toast('لا تترك اسم عنصر فارغًا.', 'error'); return false; }
        return saveResult(store.setMenu(m.filter((x) => !x.children || x.children.length || String(x.id).startsWith('c-'))));
      } });
    }
  };
};

/* ---------- text pages ---------- */
TABS.pages = ({ query }) => {
  const key = PAGE_FORMS[query.get('p')] ? query.get('p') : 'about';
  const def = PAGE_FORMS[key];
  const pages = W().pages;
  const value = key.startsWith('topics.') ? (pages.topics || {})[key.split('.')[1]] || {} : def.single ? { value: pages[key] || '' } : pages[key] || {};
  return {
    html: `${head('نصوص الصفحات', 'عدّل نصوص الصفحات التعريفية. للصفحات الجديدة استخدم «صفحات مخصصة».', `<a class="btn btn-outline" href="/admin/pages-custom">${icon('file')} صفحات مخصصة</a>`)}
      <div class="chips adm-chips">${Object.entries(PAGE_FORMS).map(([k, v]) => `<a class="chip${k === key ? ' is-active' : ''}" href="/admin/pages?p=${encodeURIComponent(k)}">${esc(v.label)}</a>`).join('')}</div>
      <div class="adm-draft" data-draft hidden></div>
      <form class="adm-form" data-form novalidate><section class="panel"><h2>${esc(def.label)}</h2><div class="form-grid">${renderFields(def.fields, value)}</div></section>
      <div class="adm-actions"><span class="adm-saved" data-saved-state></span><span class="actions"><button class="btn btn-primary" type="submit">${icon('save')} حفظ</button></span></div></form>`,
    mount(root) {
      const form = $('[data-form]', root);
      mountWidgets(form);
      const read = () => readForm(form, def.fields);
      trackForm(form, { key: 'page:' + key, label: def.label, read, onSave: (v) => {
        const p = clone(W().pages);
        if (key.startsWith('topics.')) { p.topics = p.topics || {}; p.topics[key.split('.')[1]] = { ...(p.topics[key.split('.')[1]] || {}), ...v }; return saveResult(store.setPage('topics', p.topics)); }
        return saveResult(store.setPage(key, def.single ? v.value : { ...(p[key] || {}), ...v }));
      } });
      draftBanner(root, 'page:' + key, read(), (v) => { $('.form-grid', form).innerHTML = renderFields(def.fields, v); mountWidgets(form); form.dispatchEvent(new Event('input')); });
    }
  };
};

/* ---------- socials ---------- */
TABS.socials = () => {
  let rows = clone(W().settings.socials || []);
  return {
    html: `${head('روابط التواصل', 'الحسابات التي تظهر في الموقع. أضف الحسابات الحقيقية فقط.')}
      <form class="adm-form" data-form novalidate>
        <section class="panel"><div class="form-grid"><label class="field full"><span>البريد الإلكتروني</span><input class="input" name="email" dir="ltr" value="${esc(W().settings.email || '')}" inputmode="email"><span class="err" data-err="email"></span></label></div></section>
        <section class="panel"><h2>${icon('link')} الحسابات</h2><div data-rows></div><button type="button" class="btn btn-outline btn-sm" data-add>${icon('plus')} إضافة حساب</button></section>
        <div class="adm-actions"><span class="adm-saved" data-saved-state></span><span class="actions"><button class="btn btn-primary" type="submit">${icon('save')} حفظ</button></span></div>
      </form>`,
    mount(root) {
      const form = $('[data-form]', root), box = $('[data-rows]', root);
      const draw = () => {
        box.innerHTML = rows.map((r, i) => `<div class="social-row" data-i="${i}">
          <select class="input" data-k="platform" aria-label="المنصة">${Object.entries(SOCIAL).map(([k, v]) => `<option value="${k}"${r.platform === k ? ' selected' : ''}>${esc(v.label)}</option>`).join('')}</select>
          <input class="input" data-k="handle" dir="ltr" value="${esc(r.handle || '')}" placeholder="@username" aria-label="اسم الحساب">
          <input class="input" data-k="url" dir="ltr" value="${esc(r.url || '')}" placeholder="https://…" aria-label="الرابط">
          <span class="adm-row-tools"><button type="button" class="icon-btn" data-mv="-1" aria-label="لأعلى">${icon('chevron-up')}</button><button type="button" class="icon-btn" data-mv="1" aria-label="لأسفل">${icon('chevron-down')}</button><button type="button" class="icon-btn danger" data-rm aria-label="حذف">${icon('trash')}</button></span>
        </div>`).join('') || '<p class="muted">لا توجد حسابات.</p>';
      };
      const onEdit = (e) => {
        const r = e.target.closest('[data-i]'); if (!r || !e.target.dataset.k) return;
        const x = rows[Number(r.dataset.i)]; x[e.target.dataset.k] = e.target.value;
        if (e.target.dataset.k === 'handle' || e.target.dataset.k === 'platform') { const p = SOCIAL[x.platform]; if (p && x.platform !== 'website' && x.handle) { x.url = p.url(x.handle.replace(/^@/, '')); r.querySelector('[data-k="url"]').value = x.url; } }
      };
      box.addEventListener('input', onEdit);
      box.addEventListener('change', onEdit);
      box.addEventListener('click', (e) => {
        const r = e.target.closest('[data-i]'); if (!r) return; const i = Number(r.dataset.i);
        if (e.target.closest('[data-isnew]')) { item.isNew = !item.isNew; if (!item.isNew) delete item.isNew; draw(); form.dispatchEvent(new Event('input')); return; }
        const mv = e.target.closest('[data-mv]');
        if (mv) { const j = i + Number(mv.dataset.mv); if (j >= 0 && j < rows.length) { [rows[i], rows[j]] = [rows[j], rows[i]]; draw(); form.dispatchEvent(new Event('input')); } }
        if (e.target.closest('[data-rm]')) { rows.splice(i, 1); draw(); form.dispatchEvent(new Event('input')); }
      });
      $('[data-add]', root).addEventListener('click', () => { rows.push({ id: uid('s'), platform: 'snapchat', handle: '', url: '' }); draw(); box.querySelector('.social-row:last-child [data-k="handle"]').focus(); });
      draw();
      trackForm(form, { key: 'socials', label: 'روابط التواصل', read: () => ({ email: form.email.value.trim(), socials: clone(rows) }), onSave: ({ email, socials }) => {
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { showErrors(form, { email: 'بريد غير صالح.' }); return false; }
        const clean = socials.filter((x) => x.handle || x.url).map((x) => ({ ...x, id: x.id || uid('s') }));
        if (clean.some((x) => !/^(https?:|mailto:)/.test(x.url || ''))) { toast('كل حساب يحتاج رابطًا صحيحًا يبدأ بـ https://', 'error'); return false; }
        return saveResult(store.setSettings({ email, socials: clean }));
      } });
    }
  };
};

/* ---------- settings ---------- */
TABS.settings = () => {
  const s = W().settings;
  const fields = Object.values(SETTINGS_FORMS).flatMap((f) => f.fields);
  return {
    html: `${head('الإعدادات', 'هوية الموقع، الظهور في البحث، المظهر، المقالات والقراءة، تسجيل الدخول، التواصل، تطبيق الجوال ووضع الصيانة.')}
      <nav class="set-jump" aria-label="أقسام الإعدادات">${Object.entries(SETTINGS_FORMS).map(([k, sec]) => `<a href="#set-${k}" data-native>${esc(sec.label)}</a>`).join('')}</nav>
      <form class="adm-form" data-form novalidate>
        ${Object.entries(SETTINGS_FORMS).map(([k, sec]) => `<section class="panel" id="set-${k}"><h2>${esc(sec.label)}</h2><div class="form-grid">${renderFields(sec.fields, s)}</div></section>`).join('')}
        <div class="adm-actions"><span class="adm-saved" data-saved-state></span><span class="actions"><button class="btn btn-primary" type="submit">${icon('save')} حفظ الإعدادات</button></span></div>
      </form>`,
    mount(root) {
      const form = $('[data-form]', root);
      $('.set-jump', root)?.addEventListener('click', (e) => {
        const a = e.target.closest('a[href^="#set-"]'); if (!a) return;
        e.preventDefault(); e.stopPropagation();
        document.getElementById(a.getAttribute('href').slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      mountWidgets(form);
      trackForm(form, { key: 'settings', label: 'الإعدادات', read: () => readForm(form, fields), onSave: (v) => {
        const errs = validate(fields, v); showErrors(form, errs); if (Object.keys(errs).length) return false;
        if (v.maintenance?.enabled && !s.maintenance?.enabled) toast('عند النشر سيرى الزوار صفحة الصيانة فقط. أنت ستستمر برؤية الموقع.', 'info');
        const ok = saveResult(store.setSettings({ ...v, maintenance: { ...(s.maintenance || {}), ...(v.maintenance || {}) }, app: { ...(s.app || {}), ...(v.app || {}) } }));
        if (ok) import('../core/layout.js').then((m) => m.applySettings());
        return ok;
      } });
    }
  };
};

/* ---------- messages ---------- */
TABS.messages = (ctx) => {
  const f = ctx.st.features || {};
  if (ctx.st.mode !== 'server' || !f.inbox) {
    return { html: `${head('الرسائل')}<section class="panel prose"><h2>${icon('mail')} كيف تصل الرسائل؟</h2>
      <p>حاليًا يرسل الزائر رسالته عبر تطبيق البريد في جهازه إلى <b dir="ltr">${esc(W().settings.email || '—')}</b>، فتصلك في بريدك مباشرة.</p>
      <p>لاستقبال الرسائل هنا في لوحة التحكم:</p>
      <ol><li>فعّل <b>Form detection</b> من إعدادات الموقع في Netlify (Forms).</li><li>من «الإعدادات» هنا اختر طريقة الاستقبال <b>Netlify Forms</b> ثم انشر الموقع.</li><li>أضف المتغير السري <code>NETLIFY_API_TOKEN</code> في Netlify (رمز وصول شخصي) لتظهر الرسائل في هذه الصفحة.</li></ol>
      <p class="muted">${SINGLE ? 'في نسخة الملف الواحد تُرسل الرسائل دائمًا عبر تطبيق البريد، لأنه لا توجد خدمة استقبال خلف ملف يُفتح من الجهاز.' : 'تعمل هذه الصفحة عند نشر الموقع مع الدوال (من GitHub أو Netlify CLI).'}</p></section>` };
  }
  return {
    html: `${head('الرسائل', 'رسائل نموذج التواصل التي استقبلتها Netlify Forms.', `<button type="button" class="btn btn-outline" data-reload>${icon('refresh')} تحديث</button>`)}<div data-box><p class="muted">جارٍ التحميل…</p></div>`,
    mount(root) {
      const box = $('[data-box]', root);
      const load = async () => {
        box.innerHTML = '<p class="muted">جارٍ التحميل…</p>';
        try {
          const res = await fetch('/api/inbox', { credentials: 'same-origin' });
          const j = await res.json();
          if (!res.ok) throw new Error(j.message || 'HTTP ' + res.status);
          box.innerHTML = j.items.length ? `<ul class="adm-msgs">${j.items.map((m) => `<li class="panel" data-id="${esc(m.id)}"><div class="adm-msg-head"><b>${esc(m.subject || '(بدون عنوان)')}</b><span class="muted small">${esc(m.name)} · <span dir="ltr">${esc(m.email)}</span> · ${esc(fmtDate(m.createdAt))}</span></div><p class="adm-msg-body">${esc(m.message)}</p><div class="actions"><a class="btn btn-sm btn-primary" href="mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent('رد: ' + (m.subject || ''))}">${icon('mail')} رد</a><button type="button" class="btn btn-sm btn-ghost danger" data-del>${icon('trash')} حذف</button></div></li>`).join('')}</ul>`
            : `<div class="empty">${icon('inbox')}<h3>لا توجد رسائل</h3></div>`;
        } catch (e) { box.innerHTML = `<div class="form-status err">${icon('alert')}<span>تعذر تحميل الرسائل: ${esc(e.message)}</span></div>`; }
      };
      $('[data-reload]', root).addEventListener('click', load);
      box.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-del]'); if (!b) return;
        const li = b.closest('[data-id]');
        if (!(await confirmDialog({ title: 'حذف الرسالة', message: 'ستُحذف الرسالة نهائيًا من Netlify.', confirmLabel: 'حذف', danger: true }))) return;
        busy(b, async () => {
          const res = await fetch('/api/inbox/' + li.dataset.id, { method: 'DELETE', credentials: 'same-origin', headers: { 'X-Requested-With': 'fm' } });
          if (res.ok) { li.remove(); toast('حُذفت الرسالة.'); } else toast('تعذر الحذف.', 'error');
        });
      });
      load();
    }
  };
};

/* ---------- data & backups ---------- */
TABS.data = () => {
  const trash = COLLECTIONS.flatMap((c) => list(c).filter((x) => x.deletedAt).map((x) => ({ c, x }))).sort((a, b) => b.x.deletedAt.localeCompare(a.x.deletedAt));
  return {
    html: `${head('البيانات والنسخ الاحتياطي', 'كل عملك محفوظ على هذا الجهاز. انسخه احتياطيًا وانقله بين الأجهزة من هنا.')}
      <div class="adm-grid">
        <section class="panel"><h2>${icon('download')} تصدير</h2><p class="muted small">النسخة الكاملة تتضمن الصور المرفوعة، وتصلح للنقل إلى جهاز آخر.</p><div class="actions"><button type="button" class="btn btn-primary" data-export="full">${icon('download')} نسخة احتياطية كاملة</button><button type="button" class="btn btn-outline" data-export="lite">بدون الصور</button></div></section>
        <section class="panel"><h2>${icon('upload')} استيراد</h2><p class="muted small">نسخة احتياطية، أو ملف site.json، أو ملف مساهمة من محرر.</p><label class="btn btn-outline">${icon('upload')} اختيار ملف<input type="file" accept=".json,application/json" hidden data-import></label></section>
      </div>
      <section class="panel"><h2>${icon('clock')} نقاط الاستعادة التلقائية</h2><p class="muted small">تُحفظ تلقائيًا في بداية كل جلسة وقبل كل استيراد أو استعادة (آخر 15 نقطة).</p><div data-snaps><p class="muted">جارٍ التحميل…</p></div><button type="button" class="btn btn-outline btn-sm" data-snap-now>${icon('plus')} إنشاء نقطة الآن</button></section>
      <section class="panel" id="trash"><h2>${icon('trash')} سلة المحذوفات</h2>${trash.length ? `<ul class="adm-rows">${trash.map(({ c, x }) => `<li class="adm-row" data-c="${c}" data-id="${esc(x.id)}"><span class="adm-row-main"><span><b>${esc(titleOf(SCHEMAS[c] || { titleField: 'title' }, x))}</b><small>${esc(COLLECTION_LABEL[c] || c)} · حُذف ${esc(relTime(x.deletedAt))}</small></span></span><span class="adm-row-tools"><button type="button" class="btn btn-sm btn-outline" data-restore>${icon('undo')} استعادة</button><button type="button" class="btn btn-sm btn-ghost danger" data-purge>حذف نهائي</button></span></li>`).join('')}</ul><button type="button" class="btn btn-ghost danger btn-sm" data-empty-trash>${icon('trash')} إفراغ السلة</button>` : '<p class="muted">السلة فارغة.</p>'}</section>
      <section class="panel adm-danger"><h2>${icon('alert')} البدء من النسخة المنشورة</h2><p class="muted small">يتجاهل كل التعديلات غير المنشورة على هذا الجهاز ويعتمد النسخة المنشورة حاليًا. تُحفظ نقطة استعادة قبل التنفيذ.</p><button type="button" class="btn btn-danger" data-adopt>اعتماد النسخة المنشورة</button></section>`,
    mount(root) {
      root.addEventListener('click', async (e) => {
        const ex = e.target.closest('[data-export]');
        if (ex) busy(ex, async () => { const r = await exportBackup({ withMedia: ex.dataset.export === 'full' }); toast(`صُدّرت النسخة الاحتياطية${r.media ? ` مع ${r.media} ملف` : ''}.`); });
        const row = e.target.closest('[data-c][data-id]');
        if (row && e.target.closest('[data-restore]')) { if (saveResult(store.restore(row.dataset.c, row.dataset.id), 'استُعيد العنصر.')) router.refresh(); }
        if (row && e.target.closest('[data-purge]')) { if (await confirmDialog({ title: 'حذف نهائي', message: 'لا يمكن التراجع عن الحذف النهائي.', confirmLabel: 'حذف نهائيًا', danger: true })) { await media.snapshots.add(W(), 'قبل حذف نهائي'); store.purge(row.dataset.c, row.dataset.id); router.refresh(); } }
        if (e.target.closest('[data-empty-trash]')) {
          if (!(await confirmDialog({ title: 'إفراغ السلة', message: `ستُحذف ${trash.length} عناصر نهائيًا.`, confirmLabel: 'إفراغ السلة', danger: true, typeToConfirm: 'حذف' }))) return;
          await media.snapshots.add(W(), 'قبل إفراغ السلة');
          trash.forEach(({ c, x }) => store.purge(c, x.id)); toast('أُفرغت السلة.'); router.refresh();
        }
        if (e.target.closest('[data-adopt]')) {
          if (!(await confirmDialog({ title: 'اعتماد النسخة المنشورة', message: 'ستُستبدل كل تعديلاتك غير المنشورة على هذا الجهاز بالنسخة المنشورة.', confirmLabel: 'اعتماد', danger: true, typeToConfirm: 'اعتماد' }))) return;
          await media.snapshots.add(W(), 'قبل اعتماد النسخة المنشورة');
          saveResult(store.adoptPublished(), 'اعتُمدت النسخة المنشورة.'); router.refresh();
        }
        if (e.target.closest('[data-snap-now]')) { await media.snapshots.add(W(), 'نقطة يدوية'); toast('أُنشئت نقطة استعادة.'); drawSnaps(); }
        const sr = e.target.closest('[data-snap-restore]');
        if (sr) {
          if (!(await confirmDialog({ title: 'استعادة نقطة', message: 'ستُستبدل نسختك الحالية بهذه النقطة (تُحفظ نقطة للحالة الحالية أولًا).', confirmLabel: 'استعادة' }))) return;
          const d = await media.snapshots.get(sr.dataset.snapRestore);
          await media.snapshots.add(W(), 'قبل الاستعادة');
          if (d && saveResult(store.replaceWork(d, 'restore'), 'استُعيدت النقطة.')) router.refresh();
        }
        const sd = e.target.closest('[data-snap-del]');
        if (sd) { await media.snapshots.remove(sd.dataset.snapDel); drawSnaps(); }
      });
      $('[data-import]', root).addEventListener('change', async (e) => {
        const file = e.target.files[0]; e.target.value = '';
        if (!file) return;
        let parsed;
        try { parsed = parseImport(await file.text()); } catch (err) { toast(err.message, 'error'); return; }
        if (parsed.type === 'contribution') return importContribution(parsed);
        const counts = Object.entries(parsed.data.collections).filter(([, l]) => l.length).map(([c, l]) => `${COLLECTION_LABEL[c] || c}: ${l.length}`).join('، ');
        const m = modal({
          title: 'استيراد نسخة', size: 'md',
          body: `<p>الملف: <b>${esc(file.name)}</b></p><p class="muted small">${esc(counts)}${Object.keys(parsed.media).length ? ` · ${Object.keys(parsed.media).length} صورة` : ''}</p>
            <fieldset class="stack" style="border:0;padding:0;margin:14px 0 0"><label class="check"><input type="radio" name="mode" value="merge" checked> دمج: إضافة العناصر الجديدة وتحديث الموجودة بنفس المعرّف</label><label class="check"><input type="radio" name="mode" value="replace"> استبدال: تحل النسخة المستوردة محل نسختك بالكامل</label></fieldset>
            <p class="muted small">${icon('shield')} تُحفظ نقطة استعادة قبل الاستيراد.</p>`,
          actions: [{ label: 'إلغاء', kind: 'btn-ghost' }, { label: 'استيراد', kind: 'btn-primary', onClick: async (api) => {
            const mode = api.el.querySelector('input[name=mode]:checked').value;
            await media.snapshots.add(W(), 'قبل الاستيراد');
            const n = await restoreMedia(parsed.media);
            let res;
            if (mode === 'replace') res = store.replaceWork(parsed.data);
            else {
              const w = clone(W());
              Object.entries(parsed.data.collections).forEach(([c, l]) => { const cur = w.collections[c] || (w.collections[c] = []); l.forEach((x) => { const i = cur.findIndex((y) => String(y.id) === String(x.id)); if (i >= 0) cur[i] = x; else cur.push(x); }); });
              res = store.replaceWork(w);
            }
            if (saveResult(res, `اكتمل الاستيراد${n ? ` مع ${n} صورة` : ''}.`)) router.refresh();
            return true;
          } }]
        });
        await m.result;
      });
      const drawSnaps = async () => {
        const snaps = await media.snapshots.list();
        $('[data-snaps]', root).innerHTML = snaps.length ? `<ul class="adm-rows">${snaps.map((s) => `<li class="adm-row"><span class="adm-row-main"><span><b>${esc(s.label)}</b><small>${esc(fmtDate(s.createdAt))} · ${esc(relTime(s.createdAt))} · ${bytes(s.size)}</small></span></span><span class="adm-row-tools"><button type="button" class="btn btn-sm btn-outline" data-snap-restore="${s.id}">${icon('undo')} استعادة</button><button type="button" class="icon-btn danger" data-snap-del="${s.id}" aria-label="حذف">${icon('trash')}</button></span></li>`).join('')}</ul>` : '<p class="muted">لا توجد نقاط بعد.</p>';
      };
      drawSnaps();
    }
  };
};
async function importContribution(p) {
  const n = Object.values(p.items).reduce((k, l) => k + l.length, 0);
  if (!(await confirmDialog({ title: 'استيراد مساهمة', message: `مساهمة من «${p.by || 'محرر'}» تحتوي ${n} عنصر.\nستُضاف كما هي (غالبًا بحالة «بانتظار المراجعة») لتراجعها ثم تنشرها.`, confirmLabel: 'استيراد' }))) return;
  await media.snapshots.add(W(), 'قبل استيراد مساهمة');
  await restoreMedia(p.media);
  const w = clone(W());
  Object.entries(p.items).forEach(([c, l]) => { if (!EDITOR_COLLECTIONS.includes(c)) return; const cur = w.collections[c]; l.forEach((x) => { const i = cur.findIndex((y) => String(y.id) === String(x.id)); if (i >= 0) cur[i] = x; else cur.push(x); }); });
  if (saveResult(store.replaceWork(w), 'اكتمل استيراد المساهمة. راجع العناصر بحالة «بانتظار المراجعة».')) router.refresh();
}

/* ---------- access ---------- */
TABS.publish = (ctx) => {
  const diff = store.diff(), stale = store.isStale();
  const direct = ctx.st.mode === 'server' && ctx.st.features?.publish;
  const oneClick = ctx.st.mode === 'server';
  return {
    html: `${head('النشر', SINGLE ? 'نزّل نسخة محدّثة من ملف الموقع تتضمن تعديلاتك.' : oneClick ? 'ما تحفظه في لوحة التحكم يُنشر للزوار من قاعدة بيانات الموقع مباشرة، بدون رفع ملفات وبدون نشر جديد على Netlify.' : 'انقل تعديلاتك من هذا الجهاز إلى الموقع المنشور.')}
      ${stale ? `<section class="panel adm-danger"><h2>${icon('alert')} الموقع المنشور تغيّر</h2><p>نُشرت نسخة أحدث من الموقع بعد بدء تعديلاتك (ربما من جهاز آخر). النشر الآن سيستبدلها بنسختك.</p><div class="actions"><button type="button" class="btn btn-outline" data-keep>الإبقاء على نسختي</button><button type="button" class="btn btn-danger" data-adopt>اعتماد النسخة المنشورة (تجاهل تعديلاتي)</button></div></section>` : ''}
      <section class="panel"><h2>${icon('list')} التغييرات غير المنشورة</h2>${diff.length ? `<ul class="adm-diff">${diff.map((d) => `<li><b>${esc(COLLECTION_LABEL[d.collection] || d.collection)}</b>${d.added ? badge(`+${d.added} جديد`, 'success') : ''}${d.changed ? badge(`${d.changed} معدّل`, 'info') : ''}${d.removed ? badge(`${d.removed} محذوف`, 'danger') : ''}</li>`).join('')}</ul>` : '<p class="muted">لا توجد تغييرات. الموقع المنشور مطابق لنسختك.</p>'}
        <div class="actions"><button type="button" class="btn btn-outline" data-preview-toggle>${icon('eye')} ${store.preview ? 'إنهاء المعاينة' : 'معاينة الموقع بتعديلاتي'}</button></div></section>
      ${SINGLE ? `<section class="panel adm-publish"><h2>${icon('download')} تنزيل ملف الموقع المحدّث (HTML)</h2>
          <p class="muted small">ملف واحد فيه الموقع كاملًا بتعديلاتك وصورك. افتحه في أي متصفح، أو ارفعه إلى Netlify باسم <code>index.html</code> ليراه الزوار.</p>
          <div class="actions"><button type="button" class="btn btn-primary btn-lg" data-html>${icon('download')} تنزيل ملف الموقع</button><button type="button" class="btn btn-ghost" data-json>${icon('file')} ملف البيانات فقط (site.json)</button></div>
          <div data-html-status aria-live="polite"></div>
          <details class="adm-howto"><summary>ماذا أفعل بالملف؟</summary><ol>
            <li>احفظه مكان هذا الملف (أو بجانبه) وافتحه: سيعرض تعديلاتك للجميع ممن يفتحه.</li>
            <li>للنشر على الإنترنت: من Netlify › Deploys اسحب مجلدًا فيه الملف باسم <code>index.html</code> وأفلته.</li>
            <li>إن كنت تستخدم النسخة متعددة الملفات من GitHub: استخدم «ملف البيانات فقط» وضعه في <code>data/site.json</code>.</li>
          </ol></details></section>` : ''}
      ${oneClick ? `<section class="panel adm-publish adm-oneclick"><h2>${icon('upload')} النشر التلقائي</h2>
          <p class="muted small">تُحفظ تعديلاتك وصورك في قاعدة بيانات الموقع (Netlify Blobs) وتظهر للزوار خلال ثوانٍ من الحفظ. لا تحتاج رفع ملفات، ولا يُستهلك رصيد نشر في Netlify. نسخك السابقة محفوظة ويمكن استعادتها.</p>
          <label class="check adm-auto-toggle"><input type="checkbox" data-auto-toggle${autoOn() ? ' checked' : ''}><span><b>انشر تلقائيًا عند كل حفظ</b><small class="muted"> (على هذا الجهاز)</small></span></label>
          <div class="actions" style="margin-top:12px"><button type="button" class="btn ${autoOn() ? 'btn-outline' : 'btn-primary btn-lg'}" data-oneclick${diff.length || stale ? '' : ' disabled'}>${icon('upload')} نشر الآن</button></div>
          <div data-oneclick-status aria-live="polite"></div>
          <details class="adm-howto" data-versions><summary>النسخ المنشورة السابقة</summary><div data-versions-list><p class="muted small">…</p></div></details></section>` : ''}
      ${oneClick ? `<details class="panel adm-advanced"><summary>${icon('settings')} خيارات متقدمة: نسخ احتياطية وملفات (لا تحتاجها للنشر)</summary>` : ''}
      ${direct ? `<section class="panel adm-publish"><h2>${icon('upload')} ${oneClick ? 'أو: ' : ''}النشر عبر GitHub</h2><p class="muted small">يحفظ التغييرات في مستودع GitHub، فيعيد Netlify بناء الموقع خلال دقيقة تقريبًا.</p>
          <label class="field"><span>وصف التحديث (اختياري)</span><input class="input" data-msg placeholder="مثال: إضافة مشروع جديد"></label>
          <div class="actions" style="margin-top:12px"><button type="button" class="btn ${oneClick ? 'btn-outline' : 'btn-primary btn-lg'}" data-direct${diff.length ? '' : ' disabled'}>${icon('upload')} نشر الآن</button></div><div data-direct-status aria-live="polite"></div></section>` : ''}
      ${SINGLE ? '' : `<section class="panel"><h2>${icon('download')} ${direct || oneClick ? 'أو: ' : ''}حزمة الموقع الكاملة (ZIP)</h2>
        <p class="muted small">${oneClick ? 'نسخة احتياطية كاملة من الموقع بتعديلاتك وصورك، للاحتفاظ بها أو لنقل الموقع لاستضافة أخرى.' : 'ملف واحد فيه الموقع كاملًا بتعديلاتك وصورك، جاهز للرفع على Netlify.'}</p>
        <div class="actions"><button type="button" class="btn ${direct || oneClick ? 'btn-outline' : 'btn-primary btn-lg'}" data-zip>${icon('download')} تنزيل حزمة الموقع</button><button type="button" class="btn btn-ghost" data-json>${icon('file')} ملف البيانات فقط (site.json)</button></div>
        <div data-zip-status aria-live="polite"></div>
        <details class="adm-howto"><summary>كيف أرفع الحزمة؟</summary><ol>
          <li><b>إذا كان الموقع مربوطًا بـ GitHub:</b> فك الضغط وارفع الملفات المتغيرة (data/site.json ومجلد media/uploads) إلى المستودع، وسينشر Netlify تلقائيًا.</li>
          <li><b>إذا كنت تنشر يدويًا:</b> من Netlify › Deploys اسحب المجلد بعد فك الضغط وأفلته. ملاحظة: الرفع اليدوي لا يشغّل الدوال، فيتوقف تسجيل الدخول عبر Google وGitHub.</li>
        </ol></details></section>`}
      ${oneClick ? '</details>' : ''}`,
    mount(root) {
      const vbox = $('[data-versions-list]', root);
      const versions = async () => {
        if (!vbox) return;
        try {
          const v = await contentStatus();
          vbox.innerHTML = `${v.rev ? `<p class="small">${icon('check')} المنشور الآن من اللوحة: <b>${esc(fmtDateTime(v.publishedAt))}</b>${v.by ? ` · ${esc(v.by)}` : ''}</p>` : '<p class="muted small">لم يُنشر شيء من اللوحة بعد؛ الزوار يرون ملف النشر الأصلي.</p>'}
            ${v.history.length ? `<ul class="adm-versions">${v.history.map((h) => `<li><span>${esc(fmtDateTime(h.publishedAt))}${h.by ? ` · ${esc(h.by)}` : ''}</span><button type="button" class="btn btn-ghost btn-sm" data-restore="${esc(h.rev)}">${icon('refresh')} استعادة</button></li>`).join('')}</ul>` : ''}
            ${v.rev ? `<button type="button" class="btn btn-ghost btn-sm danger" data-stop>${icon('close')} إيقاف نسخة اللوحة والعودة لملف النشر</button>` : ''}
            <p class="muted small">${v.rebuild ? 'بعد كل نشر يُعاد بناء صفحات محركات البحث تلقائيًا.' : 'تظهر التعديلات للزوار فورًا. عناوين الصفحات المُعدّة لمحركات البحث تتحدّث مع النشر التالي للموقع على Netlify.'}</p>`;
        } catch (err) { vbox.innerHTML = `<p class="err small">${esc(err.message)}</p>`; }
      };
      $('[data-versions]', root)?.addEventListener('toggle', (e) => { if (e.target.open) versions(); });
      $('[data-auto-toggle]', root)?.addEventListener('change', (e) => {
        safeLS.set(AUTO_KEY, e.target.checked ? 'on' : 'off');
        toast(e.target.checked ? 'النشر التلقائي مفعّل: كل حفظ يُنشر للزوار.' : 'النشر التلقائي متوقف على هذا الجهاز؛ استخدم «نشر الآن».');
        if (e.target.checked && store.isDirty()) scheduleAuto(300);
        router.refresh();
      });
      root.addEventListener('click', async (e) => {
        const oc = e.target.closest('[data-oneclick]');
        if (oc) {
          if (!(await confirmDialog({ title: 'النشر الآن', message: 'ستظهر تعديلاتك لكل الزوار فورًا. تبقى النسخة الحالية محفوظة ويمكنك استعادتها.', confirmLabel: 'نشر' }))) return;
          busy(oc, async () => {
            const st = $('[data-oneclick-status]', root);
            try {
              const r = await publishNow((m) => { st.innerHTML = `<p class="muted small">${esc(m)}</p>`; });
              st.innerHTML = `<div class="form-status ok">${icon('check')}<span>تم النشر! التعديلات ظاهرة للزوار الآن${r.uploaded ? ` (رُفع ${fmtNum(r.uploaded)} ملف)` : ''}.</span></div>${r.missing ? `<div class="form-status err">${icon('alert')}<span>${fmtNum(r.missing)} من الصور غير موجودة على هذا الجهاز فلم تُرفع؛ أعد رفعها من العنصر نفسه ثم انشر.</span></div>` : ''}`;
              toast('تم النشر.');
              setTimeout(() => router.refresh(), 1200);
            } catch (err) { st.innerHTML = `<div class="form-status err">${icon('alert')}<span>تعذر النشر: ${esc(err.message)}</span></div>`; }
          });
          return;
        }
        const rs = e.target.closest('[data-restore]');
        if (rs) {
          if (!(await confirmDialog({ title: 'استعادة نسخة سابقة', message: 'ستصبح هذه النسخة هي المنشورة للزوار الآن، وتُحفظ النسخة الحالية في السجل. تعديلاتك غير المنشورة على هذا الجهاز لا تتأثر.', confirmLabel: 'استعادة' }))) return;
          busy(rs, async () => { try { await restoreVersion(rs.dataset.restore); toast('استُعيدت النسخة. حدّث الصفحة لتراها.'); versions(); } catch (err) { toast(err.message, 'error'); } });
          return;
        }
        const sp = e.target.closest('[data-stop]');
        if (sp) {
          if (!(await confirmDialog({ title: 'العودة لملف النشر', message: 'سيرى الزوار محتوى ملف النشر الأصلي (data/site.json) بدل نسخة اللوحة. تبقى نسخة اللوحة في السجل ويمكن استعادتها.', confirmLabel: 'متابعة', danger: true }))) return;
          busy(sp, async () => { try { await stopPanelVersion(); toast('عاد الموقع إلى ملف النشر.'); versions(); } catch (err) { toast(err.message, 'error'); } });
          return;
        }
        if (e.target.closest('[data-keep]')) { store.keepWorkAsBase(); toast('ستُعتمد نسختك عند النشر.'); router.refresh(); }
        if (e.target.closest('[data-adopt]')) {
          if (!(await confirmDialog({ title: 'اعتماد النسخة المنشورة', message: 'ستُستبدل تعديلاتك على هذا الجهاز بالنسخة المنشورة. تُحفظ نقطة استعادة أولًا.', confirmLabel: 'اعتماد', danger: true }))) return;
          await media.snapshots.add(W(), 'قبل اعتماد النسخة المنشورة'); store.adoptPublished(); router.refresh();
        }
        const z = e.target.closest('[data-zip]');
        if (z) busy(z, async () => {
          const st = $('[data-zip-status]', root);
          try { const r = await buildPackage((m) => { st.innerHTML = `<p class="muted small">${esc(m)}</p>`; }); st.innerHTML = `<div class="form-status ok">${icon('check')}<span>نُزّلت الحزمة (${fmtNum(r.files)} ملف، ${bytes(r.size)}). ارفعها على Netlify لتظهر التعديلات للزوار.</span></div>`; }
          catch (err) { st.innerHTML = `<div class="form-status err">${icon('alert')}<span>${esc(err.message)}</span></div>`; }
        });
        if (e.target.closest('[data-json]')) { downloadDataOnly(); toast('نُزّل ملف البيانات.'); }
        const h = e.target.closest('[data-html]');
        if (h) busy(h, async () => {
          const st = $('[data-html-status]', root);
          try {
            const r = await exportSingleHtml();
            st.innerHTML = `<div class="form-status ok">${icon('check')}<span>نُزّل ملف الموقع (${bytes(r.size)}${r.media ? `، مع ${fmtNum(r.media)} ملف مرفوع` : ''}). افتح الملف الجديد ليظهر الموقع بتعديلاتك.</span></div>${r.missing ? `<div class="form-status err">${icon('alert')}<span>تعذر العثور على ${fmtNum(r.missing)} من الصور المرفوعة على هذا الجهاز، فلن تظهر في الملف.</span></div>` : ''}`;
            toast('نُزّل ملف الموقع.');
          } catch (err) { st.innerHTML = `<div class="form-status err">${icon('alert')}<span>${esc(err.message)}</span></div>`; }
        });
        const d = e.target.closest('[data-direct]');
        if (d) {
          if (!(await confirmDialog({ title: 'النشر الآن', message: 'ستظهر تعديلاتك لكل الزوار بعد انتهاء النشر على Netlify (دقيقة تقريبًا).', confirmLabel: 'نشر' }))) return;
          busy(d, async () => {
            const st = $('[data-direct-status]', root);
            try {
              const r = await publishDirect($('[data-msg]', root).value.trim() || 'تحديث المحتوى من لوحة التحكم', (m) => { st.innerHTML = `<p class="muted small">${esc(m)}</p>`; });
              st.innerHTML = `<div class="form-status ok">${icon('check')}<span>تم! حُفظت التغييرات في المستودع، وسيُحدَّث الموقع خلال دقيقة تقريبًا. <a href="${esc(r.url)}" target="_blank" rel="noopener">عرض التحديث</a></span></div>`;
              toast('بدأ النشر.');
            } catch (err) { st.innerHTML = `<div class="form-status err">${icon('alert')}<span>تعذر النشر: ${esc(err.message)}</span></div>`; }
          });
        }
      });
    }
  };
};

/* ================= view ================= */
export const views = {
  async admin({ params, query }) {
    const g = await gate(query);
    if (!g.ok) return { title: 'لوحة التحكم', noindex: true, html: g.html, mount: g.mount };
    const role = me().role;
    let tab = params.tab || 'dashboard';
    if (tab === 'access') return { redirect: '/admin/security' };
    let col = null;
    if (tab === 'pages-custom') col = 'pages';
    else if (SCHEMAS[tab] && tab !== 'pages') col = tab;
    if (!allowed(tab, role)) return { redirect: '/admin' };
    if (col && !canEdit(role, col)) return { redirect: '/admin' };

    if (!sessionSnapshotTaken && store.work) { sessionSnapshotTaken = true; media.snapshots.add(store.work, 'بداية الجلسة'); }
    if (query.get('signed_in')) { router.replaceURL(router.loc().pathname); setTimeout(() => toast(`أهلًا ${g.st.user?.name || ''}! سُجّل دخولك.`), 50); }

    active = null;
    bindAuto(g.st.mode); // before drawing: the status strip and the save messages depend on it
    const ctx = { params, query, st: g.st, me: me(), helpers: { head, trackForm, draftBanner, saveResult } };
    const t = col ? (params.id ? itemEditor(col, params.id) : collectionList(col, query)) : TABS[tab](ctx);
    const label = col ? SCHEMAS[col].label : (NAV.flatMap((x) => x.items).find(([id]) => id === tab) || [])[1];
    return {
      title: `${label || 'لوحة التحكم'} — لوحة التحكم`,
      noindex: true,
      html: frame(col ? tab : tab, t.html, g.st),
      async mount(root) {
        root.addEventListener('click', async (e) => {
          if (e.target.closest('[data-logout]')) {
            if (active?.isDirty() && !(await confirmDialog({ title: 'تسجيل الخروج', message: 'لديك تعديلات غير محفوظة (ستبقى كمسودة). هل تريد الخروج؟', confirmLabel: 'خروج' }))) return;
            await logout(g.st.mode); active = null; store.setPreview(false);
            toast('سُجّل خروجك.'); router.navigate('/admin', { force: true });
          }
          if (e.target.closest('[data-preview-toggle]')) {
            const on = !store.preview;
            if (on && !store.work) { toast('لا توجد تعديلات للمعاينة.', 'info'); return; }
            store.setPreview(on);
            if (on) router.navigate('/'); else router.refresh();
          }
        });
        // phones: the section list folds into one button
        const sections = $('[data-adm-sections]', root);
        if (sections && matchMedia('(max-width: 980px)').matches) sections.open = false;
        sections?.addEventListener('click', (e) => { if (e.target.closest('.adm-link') && matchMedia('(max-width: 980px)').matches) sections.open = false; });
        await t.mount?.(root);
        if (g.st.mode === 'server' || g.st.mode === 'device') navCounts(root, me().role);
        if (autoEligible() && store.isDirty() && !store.isStale() && autoState.status === 'idle') scheduleAuto(800); // edits left from before
      }
    };
  }
};
export { forget, setSession, clearSession, getPath };
