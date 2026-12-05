/* app.js — entry point. Loads content, draws the shell, starts the router and wires the global
 * interactions (favourites, share, copy link). Version 2.03. */
import { $, esc, icon, copyText } from './core/util.js';
import { store } from './core/store.js';
import { prefs } from './core/prefs.js';
import { getSession } from './core/session.js';
import { router } from './core/router.js';
import { layout } from './core/layout.js';
import { toast, setupImageFallback } from './core/ui.js';
import { media } from './core/media.js';
import { SINGLE, IN_APP, here, shareURL, watchLinks } from './core/env.js';
import { account, finishSignIn } from './core/account.js';

export const VERSION = '2.03';

function maintenanceView() {
  const m = store.settings.maintenance || {};
  document.documentElement.classList.add('is-maintenance');
  $('#app').innerHTML = `<main class="maintenance" id="view" tabindex="-1">
    <div class="maintenance-card"><span class="brand-mark big" aria-hidden="true"><svg viewBox="0 0 1140 1140"><use href="#i-logo"></use></svg></span>
    <h1>${esc(m.title || 'الموقع قيد الصيانة')}</h1><p>${esc(m.message || '')}</p>
    <p class="muted small">${esc(store.settings.fullName || '')}${store.settings.email ? ` · <a href="mailto:${esc(store.settings.email)}">${esc(store.settings.email)}</a>` : ''}</p>
    <a class="maintenance-admin" href="/admin">دخول الإدارة</a>
    </div></main>`;
  document.title = (m.title || 'الموقع قيد الصيانة') + ' | ' + store.settings.siteName;
}

function loadErrorBanner() {
  if (store.hasContent && !store.fromCache) return;
  const bar = $('#preview-bar');
  bar.hidden = false;
  bar.innerHTML = `<div class="container preview-inner is-warn">${icon('alert')}<span>${store.fromCache ? 'تعذر تحديث المحتوى؛ تُعرض آخر نسخة محفوظة على جهازك.' : 'تعذر تحميل محتوى الموقع. تحقق من اتصالك ثم أعد المحاولة.'}</span><button type="button" class="btn btn-sm btn-light" data-reload>إعادة المحاولة</button></div>`;
  bar.querySelector('[data-reload]').addEventListener('click', () => location.reload());
}

/* old "#item/<id>" links from v2.0 */
function resolveLegacyItem() {
  const url = here();
  const id = url.pathname === '/search' && url.searchParams.get('item');
  if (!id) return;
  const order = ['projects', 'posts', 'news', 'works', 'achievements', 'library', 'gallery', 'certificates', 'faq'];
  for (const c of order) {
    const it = store.col(c).find((x) => String(x.id) === id || String(x.legacyId) === id);
    if (it) {
      import('./core/components.js').then(({ pathFor }) => router.navigate(pathFor(c, it), { replace: true, force: true }));
      return true;
    }
  }
}

function wireGlobal() {
  document.addEventListener('click', async (e) => {
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      const [type, ...rest] = fav.dataset.fav.split(':');
      const on = prefs.toggleFav(type, rest.join(':'));
      document.querySelectorAll(`[data-fav="${CSS.escape(fav.dataset.fav)}"]`).forEach((b) => {
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', on ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة');
        const t = b.querySelector('span'); if (t) t.textContent = on ? 'في المفضلة' : 'المفضلة';
      });
      toast(on ? 'أُضيف إلى المفضلة. تجده في صفحة «المفضلة».' : 'أُزيل من المفضلة.', 'info');
      return;
    }
    const copy = e.target.closest('[data-copy-link]');
    if (copy) {
      const ok = await copyText(shareURL(copy.dataset.copyLink, store.settings.siteUrl));
      toast(ok ? 'تم نسخ الرابط.' : 'تعذر النسخ تلقائيًا، انسخ الرابط من شريط العنوان.', ok ? 'success' : 'error');
      return;
    }
    const share = e.target.closest('[data-share-native]');
    if (share) {
      const url = shareURL(share.dataset.path, store.settings.siteUrl);
      if (navigator.share) {
        try { await navigator.share({ title: share.dataset.title, url }); } catch (err) { if (err.name !== 'AbortError') toast('تعذرت المشاركة.', 'error'); }
      } else {
        const ok = await copyText(url);
        toast(ok ? 'تم نسخ الرابط لمشاركته.' : 'انسخ الرابط من شريط العنوان.', ok ? 'success' : 'info');
      }
    }
  });
}

/* one address for the whole site: www.<domain> → <domain> (the server does this too; this covers a
 * missing rule). Sign-in cookies and the Google / GitHub return trip only work on one host. */
function canonicalHost() {
  if (SINGLE) return false;
  const want = (() => { try { return new URL(store.settings.siteUrl || '').hostname; } catch { return ''; } })();
  if (want && !want.startsWith('www.') && location.hostname === 'www.' + want) {
    location.replace(`${location.protocol}//${want}${location.pathname}${location.search}${location.hash}`);
    return true;
  }
  return false;
}
/* older versions of the site may have left a service worker that serves stale pages: remove it */
function dropOldServiceWorkers() {
  try { navigator.serviceWorker?.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {}); } catch { /* ignore */ }
}

// the browser's install prompt (Chrome / Edge) comes once, early: keep it for the «حمّل التطبيق» page
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__fmInstallPrompt = e; document.dispatchEvent(new Event('fm:installable')); });

async function boot() {
  if (IN_APP) document.documentElement.classList.add('in-app');
  setupImageFallback();
  dropOldServiceWorkers();
  watchLinks();
  // back from Google / GitHub (#access_token=…): finish before the router reads the address
  await store.load();
  if (canonicalHost()) return;
  const back = await finishSignIn().catch(() => null);
  const shownInPage = back?.error && (back.next === '/login' || back.next.startsWith('/admin'));
  if (back) history.replaceState(history.state, '', back.next + (shownInPage ? (back.next.includes('?') ? '&' : '?') + 'auth_error=' + encodeURIComponent(back.error) : ''));
  const session = getSession();
  if (session && store.work && store.wantsPreview()) store.preview = true;
  prefs.touchVisit();

  const path = here().pathname;
  const maint = store.settings.maintenance?.enabled && !session && !path.startsWith('/admin');
  if (maint) { maintenanceView(); return; }

  layout.init();
  layout.render(path);
  loadErrorBanner();
  wireGlobal();

  router.configure({
    context: () => ({ store }),
    afterRender: ({ path: p, main }) => {
      document.documentElement.classList.remove('md-focus-open');
      layout.setActive(p);
      if (main.querySelector('[data-ref^="idb:"]')) media.hydrate(main);
    }
  });

  store.on((ev) => {
    const p = here().pathname;
    if (ev.type === 'preview' || (store.preview && ev.type === 'work' && !p.startsWith('/admin'))) layout.render(p);
    if (ev.type === 'work' && p.startsWith('/admin')) layout.render(p);
  });

  // who is signed in (members and staff) — doesn't hold up the first paint
  account.load().then(() => {
    const u = router.loc();
    if (u.searchParams.get('signed_in') && !u.pathname.startsWith('/admin')) {
      u.searchParams.delete('signed_in');
      router.replaceURL(u.pathname + u.search + u.hash);
      if (account.user) toast(`أهلًا ${account.user.name}، تم تسجيل دخولك.`, 'success');
    }
  });

  if (resolveLegacyItem()) { router.start(); return; }
  await router.start();
  document.documentElement.classList.add('is-ready');
  // «ما الجديد» (during the release window) then سؤال اليوم (when one is open)
  if (!back) import('./core/announce.js').then(({ entryPopups }) => entryPopups(router)).catch(() => {});
  if (back?.user) toast(`أهلًا ${back.user.name}، تم تسجيل دخولك.`, 'success');
  else if (back?.error && !shownInPage) toast(back.message || 'تعذر تسجيل الدخول.', 'error');
}

boot().catch((e) => {
  console.error('[boot]', e);
  const v = document.getElementById('view');
  if (v) v.innerHTML = `<div class="container section"><div class="empty empty-error"><h1>تعذر تشغيل الموقع</h1><p>حدث خطأ غير متوقع. حدّث الصفحة أو حاول لاحقًا.</p><a class="btn btn-primary" href="${esc(SINGLE ? location.href.split('#')[0] : location.pathname)}" data-native>تحديث الصفحة</a></div></div>`;
});
