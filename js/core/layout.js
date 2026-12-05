/* layout.js — the 2.02 app shell:
 *   desktop  : fixed side menu (groups collapse, the open/closed state is remembered)
 *   phone/iPad: compact top bar + bottom tab bar + a full "launcher" menu sheet
 * plus the footer, search dialog, theme and text-size controls, and the preview banner.
 * Everything is rendered from the menu stored in the data file, so the admin controls it. */
import { $, $$, esc, icon, fmtDate, debounce, highlight, clamp } from './util.js';
import { store, safeLS } from './store.js';
import { prefs } from './prefs.js';
import { account, ROLE_LABEL } from './account.js';
import { modal, setupDrawer, toast } from './ui.js';
import { socialLinks } from './components.js';
import { search, groupCounts, TYPES } from './search.js';
import { router, normalizePath } from './router.js';
import { here } from './env.js';
import { newPill, releaseActive } from './announce.js';

const pub = (d, c) => (d.collections[c] || []).filter((x) => x.status === 'published' && !x.deletedAt);
const COUNTERS = {
  '/achievements': (d) => pub(d, 'achievements').length,
  '/projects': (d) => pub(d, 'projects').length,
  '/skills': (d) => pub(d, 'skills').length,
  '/works': (d) => pub(d, 'works').length,
  '/articles': (d) => pub(d, 'posts').filter((p) => p.kind !== 'blog').length,
  '/blog': (d) => pub(d, 'posts').filter((p) => p.kind === 'blog').length,
  '/news': (d) => pub(d, 'news').length,
  '/gallery': (d) => pub(d, 'gallery').length,
  '/initiatives': (d) => pub(d, 'initiatives').length,
  '/certificates': (d) => pub(d, 'certificates').length + pub(d, 'achievements').filter((a) => a.award).length,
  '/library': (d) => pub(d, 'library').length,
  '/services': (d) => pub(d, 'services').length,
  '/goals': (d) => pub(d, 'goals').length,
  '/learning': (d) => pub(d, 'learning').length,
  '/tools': (d) => pub(d, 'tools').length,
  '/interests': (d) => pub(d, 'interests').length,
  '/faq': (d) => pub(d, 'faq').length
};
export const countFor = (path, d = store.data) => (COUNTERS[path] ? COUNTERS[path](d) : null);
export function isEmptyPath(path, d = store.data) { const n = countFor(path, d); return n === 0; }

/* default icon per destination (a menu item may override it with its own `icon`) */
export const PATH_ICON = {
  '/': 'home', '/about': 'user', '/cv': 'file', '/skills': 'code', '/interests': 'heart', '/goals': 'flag', '/learning': 'book', '/tools': 'wrench',
  '/achievements': 'award', '/projects': 'layers', '/works': 'grid', '/initiatives': 'users', '/certificates': 'star', '/gallery': 'image',
  '/articles': 'edit', '/blog': 'message', '/news': 'bolt', '/library': 'archive', '/tech': 'code', '/ai': 'spark', '/cybersecurity': 'shield',
  '/services': 'target', '/contests': 'award', '/daily': 'message', '/contact': 'mail', '/faq': 'info', '/versions': 'refresh', '/about-site': 'info'
};
export const GROUP_ICON = { 'g-me': 'user', 'g-work': 'layers', 'g-content': 'edit', 'g-topics': 'compass', 'g-play': 'bolt' };
const iconFor = (m) => m.icon || PATH_ICON[m.path] || GROUP_ICON[m.id] || 'compass';

/* menu after visibility + auto-hide of empty sections */
export function visibleMenu(d = store.data) {
  const hide = d.settings.hideEmpty !== false;
  const ok = (m) => m && m.visible !== false && !(hide && m.path && isEmptyPath(m.path, d));
  return (d.menu || []).filter((m) => m.visible !== false).map((m) => m.children
    ? { ...m, children: (m.children || []).filter(ok) }
    : m).filter((m) => (m.children ? m.children.length > 0 : ok(m)));
}

export const logoMark = (cls = '') => `<span class="brand-mark ${cls}" aria-hidden="true"><svg viewBox="0 0 1140 1140"><use href="#i-logo"></use></svg></span>`;
const brand = (s) => `<a href="/" class="brand" aria-label="${esc(s.siteName)} — الصفحة الرئيسية">${logoMark()}<span class="brand-copy"><strong>${esc(s.siteName)}</strong><small>${esc((s.nameEn || 'FAHAD MUBARAK').toUpperCase())}</small></span></a>`;

function isActive(path, cur) { return path === '/' ? cur === '/' : cur === path || cur.startsWith(path + '/'); }

/* remembered open/closed groups in the side menu */
const GROUPS_KEY = 'fm202:nav-groups';
const groupState = (() => { try { return JSON.parse(safeLS.get(GROUPS_KEY) || '{}'); } catch { return {}; } })();
const saveGroups = () => safeLS.set(GROUPS_KEY, JSON.stringify(groupState));

const themeNow = () => prefs.theme() || store.settings.defaultTheme || 'auto';
const themeSeg = (cls = '') => {
  const t = themeNow();
  return `<div class="seg ${cls}" role="group" aria-label="المظهر">${[['light', 'فاتح', 'sun'], ['dark', 'داكن', 'moon'], ['auto', 'تلقائي', 'monitor']].map(([v, l, ic]) => `<button type="button" class="seg-btn${t === v ? ' is-active' : ''}" data-theme-set="${v}" aria-pressed="${t === v}" title="${l}">${icon(ic)}<span>${l}</span></button>`).join('')}</div>`;
};

function navLink(m, cls = 'side-link') {
  const n = countFor(m.path);
  return `<a class="${cls}" href="${esc(m.path)}" data-path="${esc(m.path)}">${icon(iconFor(m))}<span class="side-text">${esc(m.label)}</span>${newPill(m)}${n && !newPill(m) ? `<span class="side-n">${n}</span>` : ''}</a>`;
}

/* ---------- the visitor's account (sign-in button or avatar) ----------
 * The control panel has no public link: staff reach it from their account menu or /admin. */
const initial = (name) => esc((String(name || '؟').trim()[0] || '؟').toUpperCase());
export const avatarHTML = (u, cls = '') => (u?.avatar && /^https:\/\//.test(u.avatar)
  ? `<img class="avatar ${cls}" src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">`
  : `<span class="avatar avatar-letter ${cls}" aria-hidden="true">${initial(u?.name)}</span>`);
const loginHref = () => '/login';
function accountSlot(kind) {
  if (account.mode === 'offline') return '';
  const u = account.hint;
  const ext = '';
  if (!u) {
    if (kind === 'top') return `<a class="btn btn-sm btn-primary acct-login" href="${esc(loginHref())}"${ext} data-path="/login">${icon('user')}<span>دخول</span></a>`;
    return `<a class="acct-cta" href="${esc(loginHref())}"${ext} data-path="/login"${kind === 'drawer' ? ' data-drawer-close' : ''}><span class="acct-cta-ic">${icon('user')}</span><span><b>تسجيل الدخول</b><small>${account.device ? 'أو أنشئ حسابًا جديدًا' : 'بالبريد أو Google أو GitHub'}</small></span>${icon('arrow-left')}</a>`;
  }
  const dot = u.unread ? `<span class="acct-dot" aria-label="${u.unread} إشعار جديد">${u.unread > 9 ? '9+' : u.unread}</span>` : '';
  const staff = ['owner', 'editor'].includes(u.role);
  if (kind === 'top') return `<a class="acct-top" href="/account" data-path="/account" aria-label="حسابي: ${esc(u.name)}">${avatarHTML(u)}${dot}</a>`;
  return `<div class="acct-row"><a class="acct-chip" href="/account" data-path="/account"${kind === 'drawer' ? ' data-drawer-close' : ''}>${avatarHTML(u)}<span><b>${esc(u.name)}</b><small>${esc(ROLE_LABEL[u.role] || 'عضو')}</small></span>${dot}</a>${staff ? `<a class="icon-btn" href="/admin" aria-label="لوحة التحكم" title="لوحة التحكم"${kind === 'drawer' ? ' data-drawer-close' : ''}>${icon('settings')}</a>` : ''}</div>`;
}
export function renderAccount() {
  $$('[data-account-slot]').forEach((el) => { el.innerHTML = accountSlot(el.dataset.accountSlot); el.hidden = !el.innerHTML; });
  setActive(here().pathname);
}

function renderSidebar() {
  const s = store.settings, menu = visibleMenu();
  const cur = normalizePath(here().pathname);
  $('#sidebar').innerHTML = `<div class="side-top">${brand(s)}</div>
    <button type="button" class="side-search" data-search-open>${icon('search')}<span>ابحث في الموقع</span><kbd>/</kbd></button>
    <nav class="side-nav" aria-label="القائمة الرئيسية">${menu.map((m) => {
      if (!m.children) return navLink(m);
      const hasActive = m.children.some((c) => isActive(c.path, cur));
      const open = hasActive || groupState[m.id] !== false;
      return `<details class="side-group" data-group="${esc(m.id)}"${open ? ' open' : ''}><summary>${esc(m.label)}${newPill(m)}${icon('chevron-down')}</summary><div class="side-items">${m.children.map((c) => navLink(c)).join('')}</div></details>`;
    }).join('')}</nav>
    <div class="side-foot">
      <a class="side-cta" href="/contact"><span>${icon('message')}</span><b>لديك فكرة أو سؤال؟</b><small>تواصل معي مباشرة</small></a>
      ${themeSeg('seg-compact')}
      <div class="side-account" data-account-slot="side"></div>
      <div class="side-meta"><a href="/versions" class="version-pill">v${esc(s.version || '2.03')}</a><a href="/sitemap" class="side-admin">${icon('map')}خريطة الموقع</a></div>
    </div>`;
}

function renderTopbar() {
  const s = store.settings;
  $('#site-header').innerHTML = `<div class="topbar-inner">
    ${brand(s)}
    <div class="topbar-actions">
      <button type="button" class="icon-btn" data-search-open aria-label="البحث في الموقع">${icon('search')}</button>
      <button type="button" class="icon-btn" data-theme-toggle aria-label="تبديل الوضع الليلي">${icon('moon', 'only-light')}${icon('sun', 'only-dark')}</button>
      <span class="acct-top-slot" data-account-slot="top"></span>
    </div>
  </div>`;
}

const TABS = [['/', 'الرئيسية', 'home'], ['/projects', 'مشاريعي', 'layers'], ['/achievements', 'إنجازاتي', 'award'], ['/contact', 'تواصل', 'mail']];
function renderTabbar() {
  const tabs = TABS.filter(([p]) => p === '/' || !isEmptyPath(p));
  $('#tabbar').innerHTML = `${tabs.map(([p, l, ic]) => `<a class="tab" href="${p}" data-path="${p}">${icon(ic)}<span>${l}</span></a>`).join('')}
    <button type="button" class="tab" data-drawer-open aria-controls="drawer" aria-expanded="false">${icon('grid')}<span>القائمة</span></button>`;
}

function renderDrawer() {
  const s = store.settings, menu = visibleMenu();
  const singles = menu.filter((m) => !m.children);
  $('#drawer').innerHTML = `<div class="sheet-handle" aria-hidden="true"></div>
    <div class="drawer-top">${brand(s)}<button type="button" class="icon-btn" data-drawer-close aria-label="إغلاق القائمة">${icon('close')}</button></div>
    <div class="drawer-account" data-account-slot="drawer"></div>
    <button type="button" class="drawer-search" data-search-open>${icon('search')}<span>ابحث في الموقع…</span></button>
    <nav class="launcher" aria-label="كل الصفحات">
      ${releaseActive() ? `<a class="launch-release" href="/versions" data-drawer-close>${icon('spark')}<span><b>${esc(s.release.title)}</b><small>اكتشف ما الجديد في الموقع</small></span>${icon('arrow-left')}</a>` : ''}
      ${singles.length ? `<div class="launch-row">${singles.map((m) => `<a class="launch-pill${m.isNew && releaseActive() ? ' is-new' : ''}" href="${esc(m.path)}" data-path="${esc(m.path)}" data-drawer-close>${icon(iconFor(m))}${esc(m.label)}${newPill(m)}</a>`).join('')}</div>` : ''}
      ${menu.filter((m) => m.children).map((g) => `<section class="launch-group${g.isNew && releaseActive() ? ' is-new' : ''}"><h2>${icon(iconFor(g))}${esc(g.label)}${newPill(g)}</h2><div class="launch-grid">${g.children.map((c) => `<a class="launch-tile" href="${esc(c.path)}" data-path="${esc(c.path)}" data-drawer-close>${icon(iconFor(c))}<span>${esc(c.label)}</span>${newPill(c)}</a>`).join('')}</div></section>`).join('')}
    </nav>
    <div class="drawer-foot">${themeSeg()}${socialLinks(s.socials, { size: 'socials-sm' })}<div class="drawer-links"><a href="/app" data-drawer-close class="hide-in-app">تطبيق الجوال</a><a href="/faq" data-drawer-close>الأسئلة الشائعة</a><a href="/sitemap" data-drawer-close>خريطة الموقع</a><a href="/privacy" data-drawer-close>الخصوصية</a></div></div>`;
}

function renderFooter() {
  const s = store.settings;
  $('#site-footer').innerHTML = `<div class="container">
    <div class="footer-hello"><h2>لديك فكرة؟ <span>لنحوّلها إلى شيء حقيقي.</span></h2><div class="actions"><a class="btn btn-primary btn-lg" href="/contact">تواصل معي ${icon('arrow-left')}</a>${s.email ? `<a class="btn btn-ghost-light btn-lg" href="mailto:${esc(s.email)}">${icon('mail')} راسلني</a>` : ''}</div></div>
    <div class="footer-row">
      <div class="footer-brand">${brand(s)}<p>${esc(s.footerText)}</p></div>
      <ul class="footer-links">
        <li><a href="/about-site">حول الموقع</a></li><li><a href="/versions">إصدارات الموقع</a></li><li><a href="/faq">الأسئلة الشائعة</a></li>
        <li class="hide-in-app"><a href="/app">تطبيق الجوال</a></li><li><a href="/privacy">سياسة الخصوصية</a></li><li><a href="/terms">شروط الاستخدام</a></li><li><a href="/sitemap">خريطة الموقع</a></li><li><a href="/favorites">المفضلة</a></li><li><a href="/write">اكتب مقالًا</a></li>
      </ul>
      ${socialLinks(s.socials, { size: 'socials-sm' })}
    </div>
    <div class="footer-tools">
      ${themeSeg()}
      <div class="seg" role="group" aria-label="حجم الخط">
        <span class="seg-label">الخط</span>
        <button type="button" class="seg-btn" data-font="-1" aria-label="تصغير الخط">أ−</button>
        <button type="button" class="seg-btn" data-font="0" aria-label="الحجم الافتراضي">أ</button>
        <button type="button" class="seg-btn" data-font="1" aria-label="تكبير الخط">أ+</button>
      </div>
      ${s.email ? `<a class="footer-mail" href="mailto:${esc(s.email)}" dir="ltr">${icon('mail')} ${esc(s.email)}</a>` : ''}
    </div>
    <div class="footer-bottom">
      <span>© ${esc(/^\d{4}$/.test(String(s.copyrightYear || '')) ? s.copyrightYear : new Date().getFullYear())} ${esc(s.fullName || s.siteName)}. جميع الحقوق محفوظة.</span>
      <span><a href="/versions" class="version-pill">الإصدار ${esc(s.version || '2.03')}</a>${s.versionDate ? ` · آخر تحديث ${esc(fmtDate(s.versionDate))}` : ''}</span>
    </div>
  </div>`;
}

function renderPreviewBar() {
  const bar = $('#preview-bar');
  if (!bar) return;
  if (store.preview) {
    bar.hidden = false;
    bar.innerHTML = `<div class="preview-inner">${icon('eye')}<span><b>وضع المعاينة:</b> تشاهد تعديلاتك غير المنشورة كما ستظهر للزوار.</span><a class="btn btn-sm btn-light" href="/admin/publish">النشر</a><button type="button" class="btn btn-sm btn-ghost-light" data-preview-off>إنهاء المعاينة</button></div>`;
  } else if (!bar.querySelector('.is-warn')) { bar.hidden = true; bar.innerHTML = ''; }
}

export function setActive(path) {
  const cur = normalizePath(path);
  $$('[data-path]').forEach((a) => {
    const on = isActive(a.dataset.path, cur);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  $$('.side-group').forEach((g) => {
    const has = !!g.querySelector('[aria-current="page"]');
    g.classList.toggle('has-active', has);
    if (has && !g.open) g.open = true;
  });
  // the "menu" tab is active for pages that have no tab of their own
  const tabHit = $$('#tabbar a[aria-current="page"]').length > 0;
  $('#tabbar [data-drawer-open]')?.classList.toggle('is-current', !tabHit);
  document.documentElement.classList.toggle('is-admin', cur.startsWith('/admin'));
}

/* ---------- theme & text size ---------- */
function effectiveTheme(t) {
  if (t === 'light' || t === 'dark') return t;
  return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
export function applyTheme(t = themeNow()) {
  const eff = effectiveTheme(t);
  document.documentElement.dataset.theme = eff;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = eff === 'dark' ? '#0a0d0c' : '#f4f2ec'; });
}
function setTheme(t) {
  prefs.setTheme(t);
  applyTheme(t);
  $$('[data-theme-set]').forEach((b) => { const on = b.dataset.themeSet === t; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
}
export function applyFontScale(v = prefs.get('fontScale') || 1) {
  document.documentElement.style.setProperty('--fs-scale', String(clamp(Number(v) || 1, 0.85, 1.35)));
}
export function applySettings() {
  const s = store.settings;
  const p = /^#[0-9a-f]{6}$/i.test(s.primary || '') ? s.primary : '#0c8577';
  const root = document.documentElement.style;
  root.setProperty('--brand', p);
  root.setProperty('--radius-scale', s.radius === 'sharp' ? '0.55' : s.radius === 'round' ? '1.35' : '1');
  document.documentElement.classList.toggle('calm-motion', s.motion === 'calm');
}

/* ---------- search dialog ---------- */
export function openSearch(initial = '') {
  let group = 'all', active = -1, results = [];
  const recent = prefs.get('searches') || [];
  const m = modal({
    title: 'البحث في الموقع', size: 'lg', className: 'dialog-search',
    body: `<div class="search-box">
      <label class="search-field">${icon('search')}<span class="sr-only">كلمة البحث</span>
        <input type="search" class="input" data-q placeholder="ابحث عن مشروع، مقال، إنجاز، مهارة…" autocomplete="off" enterkeyhint="search" value="${esc(initial)}" aria-controls="search-results" aria-describedby="search-hint"></label>
      <div class="search-groups" data-groups></div>
      <div id="search-results" class="search-results" data-results role="listbox" aria-label="نتائج البحث"></div>
      <p class="search-hint muted small" id="search-hint">${icon('info')} الأسهم للتنقل بين النتائج، Enter للفتح، Esc للإغلاق.</p>
    </div>`,
    onMount(dlg) {
      const input = $('[data-q]', dlg), box = $('[data-results]', dlg), groupsEl = $('[data-groups]', dlg);
      const draw = () => {
        const q = input.value.trim();
        if (!q) {
          groupsEl.innerHTML = '';
          box.innerHTML = recent.length
            ? `<p class="muted small">عمليات بحث سابقة</p><div class="chips">${recent.map((r) => `<button type="button" class="chip" data-recent="${esc(r)}">${icon('clock')}${esc(r)}</button>`).join('')}</div>`
            : `<div class="search-suggest"><p class="muted">جرّب البحث عن:</p><div class="chips">${['رفيق', 'روبوت', 'JavaScript', 'الذكاء الاصطناعي', 'أتعلم'].map((r) => `<button type="button" class="chip" data-recent="${esc(r)}">${esc(r)}</button>`).join('')}</div></div>`;
          results = []; active = -1; return;
        }
        const counts = groupCounts(q);
        groupsEl.innerHTML = `<div class="chips">${[['all', 'الكل'], ...Object.entries(TYPES)].filter(([g]) => g === 'all' || counts[g]).map(([g, l]) => `<button type="button" class="chip${g === group ? ' is-active' : ''}" data-group="${g}" aria-pressed="${g === group}">${esc(l)}<span class="chip-n">${counts[g] || 0}</span></button>`).join('')}</div>`;
        results = search(q, { group, limit: 30 });
        active = results.length ? 0 : -1;
        box.innerHTML = results.length
          ? `<ul>${results.map((r, i) => `<li><a href="${esc(r.path)}" class="search-hit${i === active ? ' is-active' : ''}" role="option" aria-selected="${i === active}" data-i="${i}"><span class="hit-type">${esc(TYPES[r.group] || '')}</span><b>${highlight(r.title, q)}</b>${r.text ? `<small>${highlight(r.text, q)}</small>` : ''}</a></li>`).join('')}</ul>
             <a class="search-all" href="/search?q=${encodeURIComponent(q)}">عرض كل النتائج في صفحة البحث ${icon('arrow-left')}</a>`
          : `<div class="empty empty-sm">${icon('search')}<p>لا توجد نتائج لـ «${esc(q)}». جرّب كلمة أخرى أو تصفح <a href="/sitemap">خريطة الموقع</a>.</p></div>`;
      };
      const mark = () => $$('.search-hit', box).forEach((a, i) => { a.classList.toggle('is-active', i === active); a.setAttribute('aria-selected', String(i === active)); if (i === active) a.scrollIntoView({ block: 'nearest' }); });
      input.addEventListener('input', debounce(draw, 120));
      input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' && results.length) { e.preventDefault(); active = (active + 1) % results.length; mark(); }
        else if (e.key === 'ArrowUp' && results.length) { e.preventDefault(); active = (active - 1 + results.length) % results.length; mark(); }
        else if (e.key === 'Enter') {
          e.preventDefault();
          const q = input.value.trim();
          if (q) prefs.addSearch(q);
          if (active >= 0 && results[active]) { m.close(); router.navigate(results[active].path); }
          else if (q) { m.close(); router.navigate('/search?q=' + encodeURIComponent(q)); }
        }
      });
      dlg.addEventListener('click', (e) => {
        const g = e.target.closest('[data-group]');
        if (g && dlg.contains(g)) { group = g.dataset.group; draw(); input.focus({ preventScroll: true }); return; }
        const r = e.target.closest('[data-recent]');
        if (r) { input.value = r.dataset.recent; draw(); input.focus({ preventScroll: true }); return; }
        const a = e.target.closest('a[href]');
        if (a) { prefs.addSearch(input.value); m.close(); }
      });
      draw();
      input.focus({ preventScroll: true });
      if (initial) input.select();
    }
  });
}

/* ---------- init ---------- */
let drawer = null;
export const layout = {
  render(path = here().pathname) {
    renderSidebar(); renderTopbar(); renderTabbar(); renderDrawer(); renderFooter(); renderPreviewBar();
    $$('[data-account-slot]').forEach((el) => { el.innerHTML = accountSlot(el.dataset.accountSlot); el.hidden = !el.innerHTML; });
    setActive(path);
  },
  setActive,
  renderAccount,
  init() {
    drawer = setupDrawer();
    account.on(() => renderAccount());
    applySettings();
    applyTheme();
    applyFontScale();
    if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (themeNow() === 'auto') applyTheme('auto'); });

    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-search-open]')) { e.preventDefault(); drawer?.close({ restoreFocus: false }); openSearch(); return; }
      if (e.target.closest('[data-theme-toggle]')) { setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); return; }
      const ts = e.target.closest('[data-theme-set]');
      if (ts) { setTheme(ts.dataset.themeSet); return; }
      const f = e.target.closest('[data-font]');
      if (f) {
        const d = Number(f.dataset.font);
        const v = d === 0 ? 1 : clamp((prefs.get('fontScale') || 1) + d * 0.1, 0.85, 1.35);
        prefs.set('fontScale', Math.round(v * 100) / 100);
        applyFontScale(v);
        toast(d === 0 ? 'أُعيد حجم الخط الافتراضي.' : `حجم الخط: ${Math.round(v * 100)}٪`, 'info');
        return;
      }
      if (e.target.closest('[data-preview-off]')) { store.setPreview(false); location.reload(); }
    });
    // remember which side-menu groups the visitor opened or closed
    document.addEventListener('toggle', (e) => {
      const g = e.target;
      if (g instanceof HTMLDetailsElement && g.classList.contains('side-group')) { groupState[g.dataset.group] = g.open; saveGroups(); }
    }, true);
    document.addEventListener('keydown', (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
      if (!typing && !document.querySelector('dialog[open]') && (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'))) {
        e.preventDefault(); openSearch();
      }
    });

    /* scroll progress + back to top: one rAF per frame, passive listener, transform only */
    const bar = $('#scroll-progress'), top = $('#back-top');
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const doc = document.documentElement;
        const max = doc.scrollHeight - doc.clientHeight;
        bar.style.transform = `scaleX(${max > 0 ? Math.min(1, window.scrollY / max) : 0})`;
        top.classList.toggle('is-visible', window.scrollY > 600);
        $('#site-header').classList.toggle('is-scrolled', window.scrollY > 8);
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    top.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      $('#view h1')?.focus({ preventScroll: true });
    });
    onScroll();
  }
};
