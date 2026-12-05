/* router.js — clean URLs (History API) with:
 *  - scroll restoration per history entry (back/forward returns to the same spot, new pages start
 *    at the top instantly — no smooth-scroll "jumps"),
 *  - navigation guards for unsaved edits,
 *  - redirects from the v2.0 hash links (#projects, #item/…),
 *  - one render at a time (a newer navigation cancels an older one). */
import { $, $$, esc, icon, reducedMotion } from './util.js';
import { safeSS } from './store.js';
import { applyMeta } from './seo.js';
import { SINGLE, here, parseApp, historyURL } from './env.js';

const ROUTES = [
  ['/', 'home', 'home'],
  ['/about', 'profile', 'about'], ['/cv', 'profile', 'cv'], ['/skills', 'profile', 'skills'],
  ['/interests', 'profile', 'interests'], ['/goals', 'profile', 'goals'], ['/learning', 'profile', 'learning'], ['/tools', 'profile', 'tools'],
  ['/achievements', 'portfolio', 'achievements'], ['/projects', 'portfolio', 'projects'], ['/projects/:slug', 'portfolio', 'project'],
  ['/works', 'portfolio', 'works'], ['/works/:id', 'portfolio', 'works'], ['/initiatives', 'portfolio', 'initiatives'],
  ['/certificates', 'portfolio', 'certificates'], ['/gallery', 'portfolio', 'gallery'],
  ['/articles', 'content', 'articles'], ['/articles/:slug', 'content', 'post'], ['/blog', 'content', 'blog'], ['/blog/:slug', 'content', 'post'],
  ['/news', 'content', 'news'], ['/news/:id', 'content', 'newsItem'], ['/library', 'content', 'library'],
  ['/tech', 'topics', 'tech'], ['/ai', 'topics', 'ai'], ['/cybersecurity', 'topics', 'cyber'],
  ['/services', 'misc', 'services'], ['/contests', 'play', 'contests'], ['/contests/:id', 'play', 'contest'], ['/daily', 'play', 'daily'], ['/contact', 'misc', 'contact'], ['/versions', 'misc', 'versions'], ['/faq', 'misc', 'faq'],
  ['/about-site', 'misc', 'aboutSite'], ['/privacy', 'misc', 'privacy'], ['/terms', 'misc', 'terms'], ['/favorites', 'misc', 'favorites'],
  ['/app', 'getapp', 'app'], ['/search', 'misc', 'search'], ['/sitemap', 'misc', 'sitemap'], ['/p/:slug', 'misc', 'customPage'],
  ['/login', 'members', 'login'], ['/account', 'members', 'account'], ['/write', 'members', 'write'],
  ['/admin', 'admin', 'admin'], ['/admin/:tab', 'admin', 'admin'], ['/admin/:tab/:id', 'admin', 'admin']
].map(([pattern, module, view]) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:([a-z]+)/gi, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  return { pattern, module, view, re, keys };
});

const LOADERS = {
  home: () => import('../pages/home.js'),
  profile: () => import('../pages/profile.js'),
  portfolio: () => import('../pages/portfolio.js'),
  content: () => import('../pages/content.js'),
  topics: () => import('../pages/topics.js'),
  misc: () => import('../pages/misc.js'),
  getapp: () => import('../pages/getapp.js'),
  play: () => import('../pages/play.js'),
  members: () => import('../pages/members.js'),
  admin: () => import('../admin/admin.js')
};

/* v2.0 used hash routes; keep old shared links working */
const LEGACY = {
  home: '/', news: '/news', articles: '/articles', projects: '/projects', gallery: '/works', services: '/services',
  about: '/about', contact: '/contact', terms: '/terms', privacy: '/privacy', achievements: '/achievements',
  notes: '/blog', library: '/library', journey: '/achievements', faq: '/faq', community: '/', notifications: '/news',
  login: '/login', register: '/login', setup: '/admin', forgot: '/admin', reset: '/admin', profile: '/account', admin: '/admin', write: '/write'
};

export function normalizePath(p) {
  let path = String(p || '/').replace(/\/index\.html$/, '/').replace(/\/{2,}/g, '/');
  if (path.length > 1) path = path.replace(/\/$/, '');
  return path || '/';
}

export function match(path) {
  for (const r of ROUTES) {
    const m = r.re.exec(path);
    if (m) {
      const params = {};
      r.keys.forEach((k, i) => { try { params[k] = decodeURIComponent(m[i + 1]); } catch { params[k] = m[i + 1]; } });
      return { ...r, params };
    }
  }
  return null;
}

const guards = new Set();
const dirtyChecks = new Set();
let current = null;
let token = 0;
let currentURL = '';
let pendingURL = '';
let started = false;
let ctxProvider = () => ({});
let onAfterRender = () => {};

/* ---------- scroll memory ---------- */
const SCROLL_KEY = 'fm202:scroll';
const scrollMap = (() => { try { return JSON.parse(safeSS.get(SCROLL_KEY) || '{}'); } catch { return {}; } })();
const newKey = () => Math.random().toString(36).slice(2, 10);
function entryKey() { return history.state && history.state.k; }
function rememberScroll() {
  const k = entryKey();
  if (!k) return;
  scrollMap[k] = Math.round(window.scrollY);
  const keys = Object.keys(scrollMap);
  if (keys.length > 80) delete scrollMap[keys[0]];
  safeSS.set(SCROLL_KEY, JSON.stringify(scrollMap));
}
let scrollTimer = 0;
window.addEventListener('scroll', () => { clearTimeout(scrollTimer); scrollTimer = setTimeout(rememberScroll, 120); }, { passive: true });

function scrollToTarget(hash, smooth) {
  if (!hash || hash === '#') return false;
  let el = null;
  try { el = document.getElementById(decodeURIComponent(hash.slice(1))); } catch { el = null; }
  if (!el) return false;
  el.scrollIntoView({ behavior: smooth && !reducedMotion() ? 'smooth' : 'auto', block: 'start' });
  if (!el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA|H1|H2|H3)$/.test(el.tagName)) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
  if (el.tagName === 'DETAILS') el.open = true;
  return true;
}

async function passGuards() {
  for (const g of guards) {
    try { if ((await g()) === false) return false; } catch { /* a failing guard never blocks */ }
  }
  return true;
}

export const router = {
  configure({ context, afterRender }) { if (context) ctxProvider = context; if (afterRender) onAfterRender = afterRender; },

  guard(fn) { guards.add(fn); return () => guards.delete(fn); },
  dirty(fn) { dirtyChecks.add(fn); return () => dirtyChecks.delete(fn); },
  isDirty() { for (const f of dirtyChecks) { try { if (f()) return true; } catch { /* ignore */ } } return false; },

  async navigate(to, { replace = false, force = false } = {}) {
    const url = resolve(to);
    if (url.external) { location.href = url.external; return; }
    const cur = here();
    const target = normalizePath(url.pathname) + url.search + url.hash;
    const same = normalizePath(url.pathname) + url.search === normalizePath(cur.pathname) + cur.search;
    if (same && !force) {
      if (url.hash) { history.replaceState(history.state, '', historyURL(target)); scrollToTarget(url.hash, true); }
      else window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
      return;
    }
    if (!force && !(await passGuards())) return;
    rememberScroll();
    const state = { k: newKey() };
    if (replace) history.replaceState(state, '', historyURL(target)); else history.pushState(state, '', historyURL(target));
    await this.render({ scroll: url.hash ? 'hash' : 'top' });
  },

  /** the current in-app location (works for clean URLs and for the single-file #/ routes) */
  loc() { return here(); },
  /** rewrite the current address without rendering (filters, search terms) */
  replaceURL(appPath) { history.replaceState(history.state, '', historyURL(appPath)); },
  /** add a history entry without rendering (e.g. a modal with its own address) */
  pushURL(appPath) { history.pushState(history.state, '', historyURL(appPath)); },
  /** update query parameters in place */
  setQuery(changes) {
    const u = here();
    Object.entries(changes).forEach(([k, v]) => { if (v === '' || v == null || v === 'all') u.searchParams.delete(k); else u.searchParams.set(k, v); });
    this.replaceURL(u.pathname + u.search + u.hash);
  },

  refresh() { return this.render({ scroll: 'keep' }); },

  async render({ scroll = 'top', initial = false } = {}) {
    const my = ++token;
    const url = here();
    const path = normalizePath(url.pathname);
    const m = match(path) || { module: 'misc', view: 'notFound', params: {} };
    document.documentElement.classList.add('is-routing');
    let view;
    try {
      const mod = await LOADERS[m.module]();
      if (my !== token) return;
      const fn = mod.views[m.view];
      view = await fn({ params: m.params, query: url.searchParams, path, hash: url.hash, ...ctxProvider() });
    } catch (e) {
      console.error('[router]', e);
      view = errorView(e);
    }
    if (my !== token) return;
    if (view && view.redirect) { document.documentElement.classList.remove('is-routing'); return this.navigate(view.redirect, { replace: true, force: true }); }
    try { current?.unmount?.(); } catch (e) { console.error(e); }
    // a fresh #view element per page: listeners a previous page added in mount() leave with it
    // (otherwise they pile up and one click runs every page's handler — e.g. a toggle fires twice)
    const old = $('#view');
    const main = old.cloneNode(false);
    const keepY = window.scrollY;
    main.innerHTML = view.html;
    main.dataset.route = m.module + ':' + m.view;
    old.replaceWith(main);
    currentURL = url.pathname + url.search + url.hash;
    pendingURL = '';
    const ctx = ctxProvider();
    applyMeta({ title: view.title, description: view.description, path, noindex: view.noindex }, ctx.store?.settings || {});
    current = view;
    try { await view.mount?.(main); } catch (e) { console.error('[mount]', e); }
    try { onAfterRender({ path, view, main, initial }); } catch (e) { console.error(e); }
    document.documentElement.classList.remove('is-routing');

    if (scroll === 'restore') {
      const y = scrollMap[entryKey()] ?? 0;
      window.scrollTo({ top: y, behavior: 'instant' in document.documentElement.style ? 'instant' : 'auto' });
      requestAnimationFrame(() => window.scrollTo(0, y));
    } else if (scroll === 'keep') {
      window.scrollTo(0, keepY);
    } else if ((scroll === 'hash' || initial) && url.hash) {
      requestAnimationFrame(() => scrollToTarget(url.hash, false));
    } else if (!initial) {
      window.scrollTo(0, 0);
    }
    if (!initial) {
      const h1 = main.querySelector('h1');
      if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
      const live = $('#route-announcer');
      if (live) live.textContent = view.title ? `صفحة ${view.title}` : 'الصفحة الرئيسية';
    }
  },

  start() {
    if (started) return;
    started = true;
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    if (!history.state || !history.state.k) history.replaceState({ k: newKey() }, '', location.href);
    migrateLegacyHash();

    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest('a[href]');
      if (!a || a.hasAttribute('download') || a.dataset.native !== undefined) return;
      if (a.target && a.target !== '_self') return;
      const href = a.getAttribute('href') || '';
      if (/^(mailto|tel):/i.test(href)) return;
      let url;
      if (SINGLE) {
        if (href.startsWith('#/') || (href.startsWith('/') && !href.startsWith('//'))) url = parseApp(href.replace(/^#/, ''));
        else if (href.startsWith('#') && href.length > 1) { url = here(); url.hash = href; }
        else return; // external, data: or blob: links behave natively
      } else {
        url = new URL(href, location.href);
        if (url.origin !== location.origin) return;
      }
      if (/\.(xml|txt|json|pdf|zip|png|jpe?g|webp|gif|svg|ico)$/i.test(url.pathname)) return;
      e.preventDefault();
      // in-page anchors (skip link, table of contents)
      const cur = here();
      if (normalizePath(url.pathname) + url.search === normalizePath(cur.pathname) + cur.search && url.hash) {
        history.replaceState(history.state, '', historyURL(cur.pathname + cur.search + url.hash));
        scrollToTarget(url.hash, true);
        return;
      }
      this.navigate(url.pathname + url.search + url.hash);
    });

    const onMove = async () => {
      const h = location.hash;
      if (SINGLE && h.length > 1 && !h.startsWith('#/') && !migrateLegacyHash(false)) {
        // "#section" typed or followed natively: keep the page, scroll to it
        const cur = parseApp(currentURL || '/');
        currentURL = cur.pathname + cur.search + h;
        history.replaceState(history.state, '', historyURL(currentURL));
        scrollToTarget(h, false);
        return;
      }
      const u = here();
      const target = u.pathname + u.search + u.hash;
      if (target === pendingURL || (SINGLE && target === currentURL)) return; // popstate + hashchange for one move
      const cur = parseApp(currentURL || '/');
      if (normalizePath(u.pathname) + u.search === normalizePath(cur.pathname) + cur.search) {
        // only the #fragment changed: no re-render
        currentURL = target;
        if (u.hash) scrollToTarget(u.hash, false);
        return;
      }
      pendingURL = target;
      if (!(await passGuards())) {
        // stay: put the URL back without rendering
        pendingURL = '';
        history.pushState({ k: newKey() }, '', historyURL(currentURL));
        return;
      }
      this.render({ scroll: 'restore' });
    };
    window.addEventListener('popstate', onMove);
    if (SINGLE) window.addEventListener('hashchange', onMove);

    window.addEventListener('beforeunload', (e) => {
      rememberScroll();
      if (this.isDirty()) { e.preventDefault(); e.returnValue = ''; }
    });

    return this.render({ initial: true });
  }
};

function migrateLegacyHash(initial = true) {
  const h = location.hash;
  if (SINGLE) {
    // the single file keeps its routes in the fragment: "#/projects"; "#projects" is a v2.0 link
    if (!h || h.length < 2 || h.startsWith('#/')) return false;
    let key = '';
    try { key = decodeURIComponent(h.slice(1)); } catch { key = ''; }
    const known = key.startsWith('item/') || key.startsWith('write') || Object.hasOwn(LEGACY, key);
    if (!known && !initial) return false; // a plain in-page anchor
    const to = key.startsWith('item/') ? '/search?item=' + encodeURIComponent(key.slice(5))
      : key.startsWith('write') ? '/write' : LEGACY[key] || '/';
    history.replaceState(history.state, '', historyURL(to));
    return true;
  }
  if (!h || h.length < 2 || normalizePath(location.pathname) !== '/') return;
  let key = '';
  try { key = decodeURIComponent(h.slice(1)); } catch { return; }
  if (/^(access_token|refresh_token|error|type)=/.test(key)) { history.replaceState(history.state, '', '/'); return; }
  if (key.startsWith('item/')) { history.replaceState(history.state, '', '/search?item=' + encodeURIComponent(key.slice(5))); return; }
  if (key.startsWith('write')) { history.replaceState(history.state, '', '/write'); return; }
  if (LEGACY[key]) history.replaceState(history.state, '', LEGACY[key]);
}

/* a navigation target: in-app address, or an external URL */
function resolve(to) {
  const s = String(to ?? '/');
  if (SINGLE) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith('//')) return { external: s };
    if (s.startsWith('#/')) return parseApp(s.slice(1));
    if (s.startsWith('#')) { const u = here(); u.hash = s; return u; }
    if (s.startsWith('?')) return parseApp(here().pathname + s);
    return parseApp(s);
  }
  const u = new URL(s, location.href);
  return u.origin !== location.origin ? { external: u.href } : u;
}

function errorView(e) {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return {
    title: 'تعذر عرض الصفحة',
    noindex: true,
    html: `<section class="section"><div class="container narrow"><div class="empty empty-error">${icon('alert')}
      <h1>تعذر عرض هذه الصفحة</h1>
      <p>${offline ? 'يبدو أنك غير متصل بالإنترنت. تحقق من الاتصال ثم أعد المحاولة.' : 'حدث خطأ غير متوقع أثناء تحميل الصفحة.'}</p>
      <p class="muted small" dir="ltr">${esc(e && e.message || '')}</p>
      <div class="actions center"><button class="btn btn-primary" type="button" data-retry>${icon('refresh')} إعادة المحاولة</button><a class="btn btn-outline" href="/">الرئيسية</a></div>
    </div></div></section>`,
    mount(root) { $('[data-retry]', root)?.addEventListener('click', () => location.reload()); }
  };
}

export const routeList = () => ROUTES.map((r) => r.pattern);
