/* extra.js — admin sections added in the final 2.02 release:
 *   seo          الظهور في جوجل: search-result and share-card preview per page, wording, checks
 *   comments     moderation of members' comments (approve, hide, reply, delete)
 *   submissions  articles sent by members → reviewed → become posts in the working copy
 *   members      accounts and roles, community settings (owner)
 *   security     password, sign-out everywhere, activity log, set-up status */
import { $, $$, esc, icon, fmtDate, relTime, fmtNum, slugify, uid, debounce, copyText } from '../core/util.js';
import { store } from '../core/store.js';
import { api, account, ROLE_LABEL, PROVIDER_LABEL } from '../core/account.js';
import { modal, confirmDialog, toast, busy } from '../core/ui.js';
import { badge } from '../core/components.js';
import { renderMarkdown } from '../core/md.js';
import { avatarHTML, logoMark, visibleMenu } from '../core/layout.js';
import { metaForPath, allPaths, pageTitle, STATIC_PAGES, verificationCodes } from '../core/seo.js';
import { router } from '../core/router.js';
import { changePassword, logout } from './auth.js';
import { SINGLE, assetURL } from '../core/env.js';

const W = () => store.ensureWork();
const head = (title, desc = '', actions = '') => `<header class="adm-head"><div><h1>${esc(title)}</h1>${desc ? `<p class="muted">${esc(desc)}</p>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</header>`;
const deviceStrip = (st) => (st.mode === 'device' ? `<div class="adm-strip">${icon('info')}<span>هذه نسخة من الموقع تعمل دون خادم: الحسابات والتعليقات والمقالات هنا محفوظة على هذا الجهاز فقط. النسخة المنشورة على Netlify تحفظها في قاعدة بيانات يراها الجميع.</span></div>` : '');
const usable = (st) => st.mode === 'server' || st.mode === 'device';
const notLive = (what) => `<section class="panel adm-notlive">${icon('info')}<div><h2>${esc(what)} تعمل في الموقع المنشور</h2><p class="muted">${SINGLE
  ? 'هذه نسخة «الملف الواحد» وتعمل دون خادم. الحسابات والتعليقات والمقالات المقترحة محفوظة في قاعدة بيانات الموقع المنشور على Netlify، فادخل إلى لوحة التحكم هناك لإدارتها.'
  : 'يحتاج هذا القسم دوال الخادم وقاعدة البيانات، وهي تعمل عند نشر الموقع من GitHub أو Netlify CLI (لا تعمل مع الرفع بالسحب والإفلات). الخطوات في README.'}</p>${SINGLE && store.settings.siteUrl ? `<a class="btn btn-outline" href="${esc(store.settings.siteUrl.replace(/\/$/, ''))}/admin" target="_blank" rel="noopener">${icon('external')} فتح لوحة الموقع المنشور</a>` : ''}</div></section>`;
const loading = () => '<div class="adm-loading" aria-busy="true"><span class="skel"></span><span class="skel"></span><span class="skel"></span></div>';
const failBox = (e) => `<div class="form-status err">${icon('alert')}<span>${esc(e.message || 'تعذر التحميل.')}</span></div>`;
const roleBadge = (r) => (r === 'owner' ? badge('صاحب الموقع', 'primary', 'star') : r === 'editor' ? badge('محرر', 'info') : '');

/* ---------- counts on the menu + the dashboard panel ---------- */
let overviewCache = { at: 0, data: null };
async function overview(fresh = false) {
  if (!fresh && overviewCache.data && Date.now() - overviewCache.at < 20_000) return overviewCache.data;
  overviewCache = { at: Date.now(), data: await api('/api/admin/overview') };
  return overviewCache.data;
}
export const communityPanel = () => '<section class="panel adm-community" data-community-panel hidden></section>';
export async function navCounts(root) {
  let o;
  try { o = await overview(); } catch { return; }
  const put = (tab, n) => {
    const a = $(`.adm-link[data-tab="${tab}"]`, root);
    if (!a) return;
    a.querySelector('.adm-count')?.remove();
    if (n) a.insertAdjacentHTML('beforeend', `<span class="adm-count" aria-label="${n} بانتظار المراجعة">${n > 99 ? '99+' : n}</span>`);
  };
  put('comments', o.comments.pending);
  put('submissions', o.submissions.pending);
  const panel = $('[data-community-panel]', root);
  if (panel) {
    panel.hidden = false;
    panel.innerHTML = `<h2>${icon('users')} مجتمع الموقع</h2>
      <div class="adm-kpis">
        ${o.users ? `<a class="adm-kpi" href="/admin/members">${icon('users')}<b>${fmtNum(o.users.total)}</b><small>عضو${o.users.week ? ` · ${fmtNum(o.users.week)} جديد هذا الأسبوع` : ''}</small></a>` : ''}
        <a class="adm-kpi${o.comments.pending ? ' is-hot' : ''}" href="/admin/comments">${icon('message')}<b>${fmtNum(o.comments.pending)}</b><small>تعليق بانتظار المراجعة</small></a>
        <a class="adm-kpi${o.submissions.pending ? ' is-hot' : ''}" href="/admin/submissions">${icon('send')}<b>${fmtNum(o.submissions.pending)}</b><small>مقال مقترح بانتظار المراجعة</small></a>
        <a class="adm-kpi" href="/admin/comments?status=approved">${icon('check')}<b>${fmtNum(o.comments.total - o.comments.pending)}</b><small>تعليق منشور</small></a>
      </div>`;
  }
}

/* =====================================================================
   الظهور في جوجل
   ===================================================================== */
const LIMITS = { title: [15, 60], desc: [70, 160] };
const domainOf = (u) => String(u || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
const clipTo = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + ' …' : s);
function autoMeta(path, d) {
  // what the page says by itself, before the admin's wording
  return metaForPath(path, { ...d, settings: { ...d.settings, seoPages: {}, seoTitle: '' } }) || { path, title: '', description: '' };
}
function pageLabel(path, d) {
  const m = autoMeta(path, d);
  return path === '/' ? 'الصفحة الرئيسية' : (m.title || path);
}
function seoRows(d) {
  const paths = ['/', ...allPaths(d).filter((p) => p !== '/')];
  const rows = paths.map((p) => {
    const m = metaForPath(p, d) || { path: p };
    const title = pageTitle(m.title, d.settings, m.fullTitle);
    const desc = String(m.description || d.settings.seoDescription || '').replace(/\s+/g, ' ').trim();
    return { path: p, label: pageLabel(p, d), title, desc, custom: !!(d.settings.seoPages?.[p] || (p === '/' && d.settings.seoTitle)) };
  });
  const seen = {};
  rows.forEach((r) => { seen[r.title] = (seen[r.title] || 0) + 1; });
  rows.forEach((r) => {
    r.issues = [];
    if (r.title.length > LIMITS.title[1] + 5) r.issues.push('العنوان طويل وقد يُقطع');
    if (r.title.length < 12) r.issues.push('العنوان قصير');
    if (!r.desc) r.issues.push('لا يوجد وصف');
    else if (r.desc.length < LIMITS.desc[0]) r.issues.push('الوصف قصير');
    else if (r.desc.length > LIMITS.desc[1] + 40) r.issues.push('الوصف طويل وسيُقطع');
    if (seen[r.title] > 1) r.issues.push('العنوان مكرر في صفحة أخرى');
  });
  return rows;
}
function meter(len, [lo, hi]) {
  const tone = !len ? 'bad' : len < lo ? 'warn' : len <= hi ? 'good' : len <= hi + 15 ? 'warn' : 'bad';
  const label = !len ? 'فارغ' : len < lo ? 'قصير' : len <= hi ? 'مناسب' : 'طويل';
  return `<span class="seo-meter is-${tone}"><span style="--w:${Math.min(100, Math.round((len / (hi + 20)) * 100))}%"></span></span><small class="seo-len is-${tone}">${fmtNum(len)} حرفًا · ${label}</small>`;
}

const EXTRA_TABS = {};
EXTRA_TABS.seo = ({ query }) => {
  const d0 = W();
  let sel = query.get('page') || '/';
  if (sel !== '/' && !allPaths(d0).includes(sel)) sel = '/';
  let device = 'desktop';
  return {
    html: `${head('الظهور في جوجل', 'هكذا تقريبًا تظهر صفحات موقعك في نتائج بحث Google وعند مشاركة روابطها. عدّل العنوان والوصف ثم انشر.')}
      <div class="seo-layout">
        <section class="panel seo-preview">
          <div class="seo-toolbar">
            <label class="field seo-page"><span class="sr-only">الصفحة</span><select class="input" data-page></select></label>
            <div class="seg" role="group" aria-label="الجهاز"><button type="button" class="seg-btn is-active" data-device="desktop" aria-pressed="true">${icon('monitor')}<span>كمبيوتر</span></button><button type="button" class="seg-btn" data-device="mobile" aria-pressed="false">${icon('menu')}<span>جوال</span></button></div>
          </div>
          <p class="seo-q">${icon('search')}<span data-q></span></p>
          <div class="serp-wrap"><div data-serp></div></div>
          <h3 class="seo-sub">${icon('share')} عند مشاركة الرابط (واتساب، X، تيليجرام)</h3>
          <div data-og></div>
          <p class="muted small">${icon('info')} Google يختار ما يعرضه في النهاية، وقد يستغرق ظهور التعديلات أيامًا بعد النشر. هذه معاينة تقريبية.</p>
        </section>
        <section class="panel seo-edit">
          <h2>${icon('edit')} عنوان الصفحة ووصفها</h2>
          <form data-seo-form class="stack" novalidate></form>
        </section>
      </div>
      <section class="panel"><div class="seo-health-head"><h2>${icon('shield')} فحص صفحات الموقع</h2><div data-score></div></div><div data-health></div></section>
      <div class="adm-grid">
        <section class="panel"><h2>${icon('settings')} إعدادات محركات البحث</h2>
          <form data-seo-settings class="stack" novalidate>
            <label class="field"><span>عنوان الموقع (للروابط الكاملة وخريطة الموقع)</span><input class="input" name="siteUrl" dir="ltr" inputmode="url" value="${esc(d0.settings.siteUrl || '')}" placeholder="https://alshanar01.sa"></label>
            <label class="field"><span>رموز التحقق من Google Search Console</span><textarea class="input" name="googleVerification" dir="ltr" rows="2" placeholder='&lt;meta name="google-site-verification" content="…" /&gt;'>${esc(verificationCodes(d0.settings.googleVerification).join('\n'))}</textarea><small class="hint">من Search Console › «علامة HTML»: الصق الوسم كاملًا أو قيمة content فقط. يمكن إضافة أكثر من رمز (سطر لكل رمز)؛ تُضاف كما هي داخل &lt;head&gt; في كل الصفحات.</small></label>
            <label class="field"><span>صورة المشاركة الافتراضية</span><input class="input" name="ogImage" dir="ltr" value="${esc(d0.settings.ogImage || '')}" placeholder="/media/img/og-image.jpg"></label>
            <div class="actions"><button class="btn btn-primary" type="submit">${icon('save')} حفظ</button></div>
          </form></section>
        <section class="panel"><h2>${icon('external')} أدوات Google</h2>
          <ul class="seo-tools" data-tools></ul>
          <p class="muted small">ملف <code>sitemap.xml</code> و<code>robots.txt</code> يُولَّدان تلقائيًا مع كل نشر. أرسل خريطة الموقع مرة واحدة في Search Console.</p>
        </section>
      </div>`,
    mount(root) {
      const pageSel = $('[data-page]', root), form = $('[data-seo-form]', root);
      const fillPages = () => {
        const d = W();
        pageSel.innerHTML = ['/', ...allPaths(d).filter((p) => p !== '/')].map((p) => `<option value="${esc(p)}"${p === sel ? ' selected' : ''}>${esc(pageLabel(p, d))} — ${esc(p)}</option>`).join('');
      };
      const drawPreview = (title, desc) => {
        const d = W(), s = d.settings;
        const dom = domainOf(s.siteUrl) || 'alshanar01.sa';
        const crumbs = sel === '/' ? '' : sel.split('/').filter(Boolean).map((x) => ` › ${esc(decodeURIComponent(x))}`).join('');
        const m = metaForPath(sel, d) || {};
        const date = m.published ? `<span class="serp-date">${esc(fmtDate(m.published))} — </span>` : '';
        const tN = device === 'mobile' ? 75 : 62, dN = device === 'mobile' ? 125 : 158;
        const sitelinks = sel === '/' ? visibleMenu(d).flatMap((x) => (x.children ? x.children : [x])).filter((x) => x.path && x.path !== '/').slice(0, 6) : [];
        $('[data-q]', root).textContent = sel === '/' ? (s.siteName || 'فهد مبارك') : `${pageLabel(sel, d)} ${s.siteName || ''}`;
        $('[data-serp]', root).innerHTML = `<article class="serp is-${device}" dir="rtl">
          <div class="serp-site"><span class="serp-fav">${logoMark()}</span><span class="serp-src"><b>${esc(s.siteName || 'فهد مبارك')}</b><small dir="ltr">https://${esc(dom)}${crumbs}</small></span><span class="serp-more" aria-hidden="true">⋮</span></div>
          <h3 class="serp-title">${esc(clipTo(title, tN))}</h3>
          <p class="serp-desc">${date}${esc(clipTo(desc || 'لا يوجد وصف؛ سيختار Google نصًا من الصفحة.', dN))}</p>
          ${sitelinks.length ? `<div class="serp-links">${sitelinks.map((x) => `<div><b>${esc(x.label)}</b><small>${esc(clipTo((STATIC_PAGES[x.path]?.desc) || '', 70))}</small></div>`).join('')}</div>` : ''}
        </article>`;
        const img0 = m.image || s.ogImage || '';
        // the single file has no /media folder: show only images it carries (or absolute links)
        const imgSrc = SINGLE && img0.startsWith('/') ? (assetURL(img0) !== img0 ? assetURL(img0) : '') : img0;
        $('[data-og]', root).innerHTML = `<div class="og-card">
          <div class="og-img">${imgSrc ? `<img src="${esc(imgSrc)}" alt="" loading="lazy">` : ''}<span class="og-ph">${logoMark()}</span></div>
          <div class="og-text"><small dir="ltr">${esc(dom)}</small><b>${esc(clipTo(m.title || s.siteName || '', 70))}</b><p>${esc(clipTo(desc, 110))}</p></div></div>`;
      };
      const drawForm = () => {
        const d = W(), s = d.settings, auto = autoMeta(sel, d), o = (s.seoPages || {})[sel] || {};
        const isHome = sel === '/';
        const titleVal = isHome ? (s.seoTitle || '') : (o.title || '');
        const descVal = isHome ? (s.seoDescription || '') : (o.description || '');
        const autoTitle = isHome ? pageTitle('', s) : auto.title;
        form.innerHTML = `
          <p class="muted small">${isHome ? 'العنوان الكامل كما يظهر في Google لصفحتك الرئيسية.' : `يُضاف اسم الموقع تلقائيًا بعد العنوان: «… | ${esc(s.siteName || '')}».`} اترك الحقل فارغًا لاستخدام النص التلقائي.</p>
          <label class="field"><span>العنوان</span><input class="input" name="title" maxlength="120" value="${esc(titleVal)}" placeholder="${esc(autoTitle)}"><span class="seo-count" data-count="title"></span></label>
          <label class="field"><span>الوصف</span><textarea class="input" name="description" rows="4" maxlength="320" placeholder="${esc(String(auto.description || s.seoDescription || '').replace(/\s+/g, ' ').trim())}">${esc(descVal)}</textarea><span class="seo-count" data-count="desc"></span></label>
          ${isHome ? '' : `<label class="check"><input type="checkbox" name="noindex"${o.noindex ? ' checked' : ''}> إخفاء هذه الصفحة من نتائج البحث</label>`}
          <div class="actions"><button class="btn btn-primary" type="submit">${icon('save')} حفظ</button>${titleVal || descVal || o.noindex ? `<button type="button" class="btn btn-ghost" data-reset>${icon('undo')} النص التلقائي</button>` : ''}<a class="btn btn-ghost" href="${esc(sel)}" target="_blank" rel="noopener">${icon('external')} فتح الصفحة</a></div>`;
        update();
      };
      const current = () => {
        const d = W(), s = d.settings, auto = autoMeta(sel, d), isHome = sel === '/';
        const t = form.title.value.trim(), ds = form.description.value.trim();
        const title = isHome ? (t || pageTitle('', s)) : pageTitle(t || auto.title, s);
        const desc = (ds || auto.description || s.seoDescription || '').replace(/\s+/g, ' ').trim();
        return { title, desc };
      };
      const update = () => {
        const { title, desc } = current();
        $('[data-count="title"]', form).innerHTML = meter(title.length, LIMITS.title);
        $('[data-count="desc"]', form).innerHTML = meter(desc.length, LIMITS.desc);
        drawPreview(title, desc);
      };
      const drawHealth = () => {
        const rows = seoRows(W());
        const okN = rows.filter((r) => !r.issues.length).length;
        const score = Math.round((okN / rows.length) * 100);
        $('[data-score]', root).innerHTML = `<span class="seo-score is-${score >= 85 ? 'good' : score >= 60 ? 'warn' : 'bad'}"><b>${fmtNum(score)}٪</b><small>${fmtNum(okN)} من ${fmtNum(rows.length)} صفحة بلا ملاحظات</small></span>`;
        $('[data-health]', root).innerHTML = `<ul class="seo-rows">${rows.map((r) => `<li><button type="button" class="seo-row${r.path === sel ? ' is-active' : ''}" data-pick="${esc(r.path)}">
          <span class="seo-row-main"><b>${esc(r.label)}</b><small dir="ltr">${esc(r.path)}</small></span>
          <span class="seo-row-meta">${r.custom ? badge('معدّل', 'info') : ''}${r.issues.length ? r.issues.map((x) => badge(x, 'warning')).join('') : badge('ممتاز', 'success', 'check')}</span></button></li>`).join('')}</ul>`;
      };
      const tools = () => {
        const s = W().settings, base = String(s.siteUrl || '').replace(/\/$/, ''), dom = domainOf(base);
        $('[data-tools]', root).innerHTML = [
          [`https://www.google.com/search?q=${encodeURIComponent('site:' + dom)}`, 'كل صفحات موقعك في Google', 'search'],
          ['https://search.google.com/search-console', 'Google Search Console', 'shield'],
          [`https://search.google.com/test/rich-results?url=${encodeURIComponent(base + sel)}`, 'اختبار النتائج المنسّقة لهذه الصفحة', 'check'],
          [`https://pagespeed.web.dev/analysis?url=${encodeURIComponent(base + sel)}`, 'سرعة الصفحة (PageSpeed)', 'bolt']
        ].map(([href, label, ic]) => `<li><a href="${esc(href)}" target="_blank" rel="noopener">${icon(ic)}<span>${esc(label)}</span>${icon('external')}</a></li>`).join('');
      };
      const select = (p) => { sel = p; pageSel.value = p; router.setQuery({ page: p === '/' ? '' : p }); drawForm(); drawHealth(); tools(); };

      fillPages(); drawForm(); drawHealth(); tools();
      pageSel.addEventListener('change', () => select(pageSel.value));
      form.addEventListener('input', debounce(update, 80));
      root.addEventListener('click', (e) => {
        const dv = e.target.closest('[data-device]');
        if (dv) { device = dv.dataset.device; $$('[data-device]', root).forEach((b) => { b.classList.toggle('is-active', b === dv); b.setAttribute('aria-pressed', String(b === dv)); }); update(); return; }
        const pk = e.target.closest('[data-pick]');
        if (pk) { select(pk.dataset.pick); $('.seo-preview', root).scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        if (e.target.closest('[data-reset]')) {
          const s = W().settings;
          if (sel === '/') store.setSettings({ seoTitle: '' });
          else { const pages = { ...(s.seoPages || {}) }; delete pages[sel]; store.setSettings({ seoPages: pages }); }
          toast('عادت الصفحة إلى النص التلقائي.'); drawForm(); drawHealth();
        }
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const s = W().settings, t = form.title.value.trim(), ds = form.description.value.trim();
        if (sel === '/') store.setSettings({ seoTitle: t, seoDescription: ds || s.seoDescription });
        else {
          const pages = { ...(s.seoPages || {}) };
          const entry = { ...(t ? { title: t } : {}), ...(ds ? { description: ds } : {}), ...(form.noindex?.checked ? { noindex: true } : {}) };
          if (Object.keys(entry).length) pages[sel] = entry; else delete pages[sel];
          store.setSettings({ seoPages: pages });
        }
        toast('حُفظ. يظهر لمحركات البحث بعد النشر.');
        drawForm(); drawHealth();
      });
      $('[data-seo-settings]', root).addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const url = f.siteUrl.value.trim().replace(/\/$/, ''), raw = f.googleVerification.value.trim(), codes = verificationCodes(raw);
        if (url && !/^https:\/\/[\w.-]+\.[a-z]{2,}$/i.test(url)) { toast('عنوان الموقع يجب أن يبدأ بـ https:// دون مسار.', 'error'); return; }
        if (raw && !codes.length) { toast('رمز التحقق غير صحيح؛ الصق وسم meta كاملًا أو قيمة content.', 'error'); return; }
        store.setSettings({ siteUrl: url, googleVerification: codes.join(' '), ogImage: f.ogImage.value.trim() });
        f.googleVerification.value = codes.join('\n');
        toast('حُفظت الإعدادات. تظهر بعد النشر.');
        update(); tools();
      });
    }
  };
};

/* =====================================================================
   التعليقات
   ===================================================================== */
const C_STATUS = { pending: ['بانتظار المراجعة', 'warning'], approved: ['منشور', 'success'], hidden: ['مخفي', 'muted'] };
EXTRA_TABS.comments = ({ st, query }) => {
  if (!usable(st)) return { html: `${head('التعليقات')}${notLive('التعليقات')}` };
  let status = query.get('status') || 'pending';
  return {
    html: `${head('التعليقات', 'تعليقات الأعضاء على المقالات والأخبار والمشاريع. لا يكتب أحد تعليقًا إلا بعد تسجيل الدخول.', '<a class="btn btn-outline" href="/admin/members#community">' + icon('settings') + ' إعدادات التعليقات</a>')}${deviceStrip(st)}
      <div class="chips" role="group" aria-label="الحالة">${[['pending', 'بانتظار المراجعة'], ['approved', 'المنشورة'], ['hidden', 'المخفية'], ['all', 'الكل']].map(([k, l]) => `<button type="button" class="chip${k === status ? ' is-active' : ''}" data-st="${k}" aria-pressed="${k === status}">${l}</button>`).join('')}</div>
      <div data-list>${loading()}</div>`,
    mount(root) {
      const box = $('[data-list]', root);
      const draw = async () => {
        box.innerHTML = loading();
        try {
          const { comments } = await api(`/api/admin/comments?status=${status}`);
          box.innerHTML = comments.length ? `<ul class="mod-list">${comments.map((c) => `<li class="mod-item" data-key="${esc(`${c.type}/${c.itemId}/${c.id}`)}">
              <div class="mod-head">${avatarHTML(c.author)}<span><b>${esc(c.author.name)}</b> ${roleBadge(c.author.role)}<small>${esc(relTime(c.at))}${c.title ? ` · على <a href="${esc(c.path || '#')}#c-${esc(c.id)}" target="_blank" rel="noopener">${esc(c.title)}</a>` : ''}${c.parent ? ' · ردّ' : ''}</small></span>${badge(...(C_STATUS[c.status] || C_STATUS.pending))}</div>
              <p class="mod-body">${esc(c.body)}</p>
              <div class="mod-actions">
                ${c.status !== 'approved' ? `<button type="button" class="btn btn-sm btn-primary" data-act="approve">${icon('check')} نشر</button>` : ''}
                ${c.status !== 'hidden' ? `<button type="button" class="btn btn-sm btn-outline" data-act="hide">${icon('eye')} إخفاء</button>` : ''}
                <button type="button" class="btn btn-sm btn-outline" data-act="reply">${icon('message')} رد</button>
                <button type="button" class="btn btn-sm btn-ghost danger" data-act="delete">${icon('trash')} حذف</button>
              </div></li>`).join('')}</ul>`
            : `<div class="empty empty-sm">${icon('message')}<p>${status === 'pending' ? 'لا توجد تعليقات بانتظار المراجعة. 👌' : 'لا توجد تعليقات هنا.'}</p></div>`;
        } catch (e) { box.innerHTML = failBox(e); }
      };
      root.addEventListener('click', async (e) => {
        const chip = e.target.closest('[data-st]');
        if (chip) { status = chip.dataset.st; $$('[data-st]', root).forEach((b) => { b.classList.toggle('is-active', b === chip); b.setAttribute('aria-pressed', String(b === chip)); }); router.setQuery({ status: status === 'pending' ? '' : status }); draw(); return; }
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const li = b.closest('[data-key]'), key = li.dataset.key, act = b.dataset.act;
        if (act === 'delete' && !(await confirmDialog({ title: 'حذف التعليق', message: 'سيُحذف التعليق وردوده نهائيًا.', confirmLabel: 'حذف', danger: true }))) return;
        let body;
        if (act === 'reply') {
          body = await askText({ title: 'الرد على التعليق', label: 'ردك (يظهر باسمك مع شارة صاحب الموقع)', submit: 'نشر الرد', rows: 4, max: 2000 });
          if (!body) return;
        }
        busy(b, async () => {
          try {
            await api(`/api/admin/comments/${key.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', body: { action: act, body } });
            toast({ approve: 'نُشر التعليق.', hide: 'أُخفي التعليق.', delete: 'حُذف التعليق.', reply: 'نُشر ردك.' }[act]);
            overviewCache.at = 0; draw(); navCounts(document);
          } catch (ex) { toast(ex.message, 'error'); }
        });
      });
      draw();
    }
  };
};

function askText({ title, label, submit = 'حفظ', rows = 3, max = 500, required = true, value = '' }) {
  const m = modal({
    title, size: 'md',
    body: `<label class="field"><span>${esc(label)}</span><textarea class="input" rows="${rows}" maxlength="${max}" data-text>${esc(value)}</textarea></label>`,
    actions: [{ label: 'إلغاء' }, { label: submit, kind: 'btn-primary', onClick: (a) => { const v = $('[data-text]', a.el).value.trim(); if (required && !v) { toast('اكتب النص أولًا.', 'error'); return false; } return v; } }]
  });
  return m.result;
}

/* =====================================================================
   مقالات الأعضاء
   ===================================================================== */
const S_STATUS = { pending: ['بانتظار المراجعة', 'warning'], approved: ['مقبول', 'success'], rejected: ['مرفوض', 'danger'] };
function uniqueSlug(title) {
  const taken = new Set((W().collections.posts || []).map((p) => p.slug));
  const base = slugify(title) || 'article';
  let slug = base, n = 2;
  while (taken.has(slug)) slug = `${base}-${n++}`;
  return slug;
}
EXTRA_TABS.submissions = ({ st, me }) => {
  if (!usable(st)) return { html: `${head('مقالات الأعضاء')}${notLive('المقالات المقترحة')}` };
  let filter = 'pending', all = [];
  return {
    html: `${head('مقالات الأعضاء', 'مقالات يرسلها الأعضاء المسجلون من صفحة «اكتب مقالًا». المقال المقبول يُضاف إلى المقالات باسم كاتبه، ويظهر للزوار بعد النشر.')}${deviceStrip(st)}
      <div class="chips" role="group" aria-label="الحالة">${[['pending', 'بانتظار المراجعة'], ['approved', 'المقبولة'], ['rejected', 'المرفوضة'], ['all', 'الكل']].map(([k, l]) => `<button type="button" class="chip${k === filter ? ' is-active' : ''}" data-st="${k}" aria-pressed="${k === filter}">${l}</button>`).join('')}</div>
      <div data-list>${loading()}</div>`,
    mount(root) {
      const box = $('[data-list]', root);
      const paint = () => {
        const l = all.filter((s) => filter === 'all' || s.status === filter);
        box.innerHTML = l.length ? `<ul class="mod-list">${l.map((s) => `<li class="mod-item" data-sid="${esc(s.id)}">
            <div class="mod-head">${avatarHTML(s.author)}<span><b>${esc(s.title)}</b><small>${esc(s.author.name)}${s.author.email ? ` · <span dir="ltr">${esc(s.author.email)}</span>` : ''} · ${esc(relTime(s.at))} · ${fmtNum(s.body.length)} حرفًا</small></span>${badge(...(S_STATUS[s.status] || S_STATUS.pending))}</div>
            ${s.summary ? `<p class="mod-body">${esc(s.summary)}</p>` : ''}
            ${s.tags?.length ? `<div class="tags">${s.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}</div>` : ''}
            ${s.note ? `<p class="muted small">${icon('info')} ملاحظتك: ${esc(s.note)}</p>` : ''}
            <div class="mod-actions">
              <button type="button" class="btn btn-sm btn-outline" data-act="read">${icon('book')} قراءة</button>
              ${s.status === 'pending' ? `<button type="button" class="btn btn-sm btn-primary" data-act="approve">${icon('check')} قبول وإضافته للمقالات</button><button type="button" class="btn btn-sm btn-outline" data-act="reject">${icon('close')} رفض</button>` : ''}
              ${s.status === 'approved' && s.postSlug ? `<a class="btn btn-sm btn-ghost" href="/admin/posts">${icon('edit')} في المقالات</a>` : ''}
              <button type="button" class="btn btn-sm btn-ghost danger" data-act="delete">${icon('trash')} حذف</button>
            </div></li>`).join('')}</ul>`
          : `<div class="empty empty-sm">${icon('send')}<p>${filter === 'pending' ? 'لا توجد مقالات بانتظار المراجعة.' : 'لا شيء هنا.'}</p></div>`;
      };
      const load = async () => {
        box.innerHTML = loading();
        try { all = (await api('/api/admin/submissions')).submissions; paint(); } catch (e) { box.innerHTML = failBox(e); }
      };
      const act = async (sid, action, extra = {}) => {
        const r = await api(`/api/admin/submissions/${encodeURIComponent(sid)}`, { method: 'POST', body: { action, ...extra } });
        overviewCache.at = 0; navCounts(document);
        return r;
      };
      const approve = async (s) => {
        const slug = uniqueSlug(s.title);
        const post = {
          id: uid('po-'), title: s.title, slug, kind: 'article', category: 'tech', excerpt: s.summary || '', body: s.body, tags: s.tags || [],
          author: s.author.name, publishedAt: new Date().toISOString().slice(0, 10), status: 'published',
          source: { submission: s.id, member: s.author.uid }
        };
        const res = store.upsert('posts', post, me.name || '');
        if (res && res.ok === false) throw new Error(res.error || 'تعذر الحفظ.');
        await act(s.id, 'approve', { postSlug: slug });
        toast('أُضيف المقال إلى «المقالات» باسم كاتبه. انشر الموقع ليظهر للزوار.', 'success');
      };
      root.addEventListener('click', async (e) => {
        const chip = e.target.closest('[data-st]');
        if (chip) { filter = chip.dataset.st; $$('[data-st]', root).forEach((b) => { b.classList.toggle('is-active', b === chip); b.setAttribute('aria-pressed', String(b === chip)); }); paint(); return; }
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const s = all.find((x) => x.id === b.closest('[data-sid]').dataset.sid);
        if (!s) return;
        const a = b.dataset.act;
        if (a === 'read') {
          const { html } = renderMarkdown(s.body);
          modal({ title: s.title, size: 'lg', body: `<p class="muted small">${icon('user')} ${esc(s.author.name)} · ${esc(fmtDate(s.at))}</p>${s.summary ? `<p class="lead">${esc(s.summary)}</p>` : ''}<div class="prose">${html}</div>`,
            actions: s.status === 'pending' ? [{ label: 'إغلاق' }, { label: 'قبول وإضافته للمقالات', kind: 'btn-primary', icon: 'check', onClick: async () => { try { await approve(s); await load(); } catch (ex) { toast(ex.message, 'error'); return false; } } }] : [{ label: 'إغلاق' }] });
          return;
        }
        if (a === 'delete' && !(await confirmDialog({ title: 'حذف المقال المقترح', message: `سيُحذف «${s.title}» من قائمة المقالات المقترحة نهائيًا.`, confirmLabel: 'حذف', danger: true }))) return;
        let note = '';
        if (a === 'reject') { note = await askText({ title: 'رفض المقال', label: 'سبب الرفض (يصل للكاتب في إشعار — اختياري)', submit: 'رفض', required: false }); if (note === undefined) return; }
        busy(b, async () => {
          try {
            if (a === 'approve') await approve(s);
            else { await act(s.id, a, { note }); toast(a === 'reject' ? 'رُفض المقال وأُبلغ كاتبه.' : 'حُذف.'); }
            await load();
          } catch (ex) { toast(ex.message, 'error'); }
        });
      });
      load();
    }
  };
};

/* =====================================================================
   الأعضاء + إعدادات المجتمع
   ===================================================================== */
const MOD = { manual: 'أراجع كل تعليق قبل نشره', first: 'أراجع أول تعليق لكل عضو فقط', auto: 'تُنشر التعليقات مباشرة' };
EXTRA_TABS.members = ({ st, me }) => {
  if (!usable(st)) return { html: `${head('الأعضاء')}${notLive('الحسابات')}` };
  return {
    html: `${head('الأعضاء', st.mode === 'device' ? 'كل من أنشأ حسابًا على هذا الجهاز. حسابات الإدارة تُمنح من هنا.' : 'كل من أنشأ حسابًا بالبريد أو سجّل بحساب Google أو GitHub. حسابات الإدارة تُمنح من هنا.')}${deviceStrip(st)}
      <section class="panel" id="community"><h2>${icon('settings')} إعدادات المجتمع</h2><form data-cset class="stack" novalidate>${loading()}</form></section>
      <section class="panel"><div class="toolbar"><label class="search-field">${icon('search')}<span class="sr-only">بحث</span><input type="search" class="input" data-q placeholder="ابحث بالاسم أو البريد…"></label><span class="muted small" data-total></span></div><div data-list>${loading()}</div></section>`,
    mount(root) {
      const box = $('[data-list]', root), cf = $('[data-cset]', root);
      let users = [];
      const paintSettings = (s) => {
        cf.innerHTML = `<div class="switches">
            ${[['signup', 'السماح بإنشاء حسابات جديدة'], ['comments', 'التعليقات'], ['likes', 'الإعجابات'], ['submissions', 'استقبال مقالات الأعضاء']].map(([k, l]) => `<label class="switch"><input type="checkbox" name="${k}"${s[k] ? ' checked' : ''}><span class="switch-ui" aria-hidden="true"></span><span>${l}</span></label>`).join('')}
          </div>
          <fieldset class="field"><legend>مراجعة التعليقات</legend><div class="radios">${Object.entries(MOD).map(([k, l]) => `<label class="radio"><input type="radio" name="moderation" value="${k}"${s.moderation === k ? ' checked' : ''}> ${l}</label>`).join('')}</div></fieldset>
          <div class="actions"><button class="btn btn-primary" type="submit">${icon('save')} حفظ الإعدادات</button><span class="muted small">تُطبّق فورًا دون نشر.</span></div>`;
      };
      const paint = () => {
        const q = ($('[data-q]', root).value || '').trim().toLowerCase();
        const l = users.filter((u) => !q || `${u.name} ${u.email} ${u.githubLogin}`.toLowerCase().includes(q));
        $('[data-total]', root).textContent = `${fmtNum(users.length)} حساب`;
        box.innerHTML = l.length ? `<ul class="member-list">${l.map((u) => `<li class="member-row${u.status === 'banned' ? ' is-banned' : ''}" data-uid="${esc(u.id)}">
            ${avatarHTML(u)}
            <span class="member-main"><b>${esc(u.name)}</b> ${roleBadge(u.role)}${u.status === 'banned' ? badge('موقوف', 'danger') : ''}
              <small><span dir="ltr">${esc(u.email || (u.githubLogin ? '@' + u.githubLogin : ''))}</span> · ${(u.providers || []).map((p) => PROVIDER_LABEL[p] || p).join('، ')}${u.hasPassword ? ' · كلمة مرور' : ''}</small>
              <small>انضم ${esc(relTime(u.createdAt))}${u.lastLoginAt ? ` · آخر دخول ${esc(relTime(u.lastLoginAt))}` : ''}${u.comments ? ` · ${fmtNum(u.comments)} تعليق` : ''}</small></span>
            ${u.envOwner || u.id === me.id ? `<span class="muted small">${icon('lock')} ${u.envOwner ? 'صاحب الموقع' : 'حسابك'}</span>` : `<span class="member-tools">
              <select class="input input-sm" data-role aria-label="الدور">${['member', 'editor', 'owner'].map((r) => `<option value="${r}"${u.dbRole === r ? ' selected' : ''}>${ROLE_LABEL[r]}</option>`).join('')}</select>
              <button type="button" class="btn btn-sm btn-outline" data-ban>${u.status === 'banned' ? 'إلغاء الإيقاف' : 'إيقاف'}</button>
              <button type="button" class="icon-btn danger" data-del aria-label="حذف الحساب">${icon('trash')}</button></span>`}
          </li>`).join('')}</ul>` : `<div class="empty empty-sm">${icon('users')}<p>${users.length ? 'لا نتائج.' : 'لم يسجّل أحد بعد.'}</p></div>`;
      };
      const load = async () => {
        try {
          const [{ users: u }, { settings }] = await Promise.all([api('/api/admin/users'), api('/api/admin/settings')]);
          users = u; paint(); paintSettings(settings);
        } catch (e) { box.innerHTML = failBox(e); cf.innerHTML = ''; }
      };
      $('[data-q]', root).addEventListener('input', debounce(paint, 120));
      cf.addEventListener('submit', (e) => {
        e.preventDefault();
        busy(cf.querySelector('[type=submit]'), async () => {
          try {
            const body = { signup: cf.signup.checked, comments: cf.comments.checked, likes: cf.likes.checked, submissions: cf.submissions.checked, moderation: cf.moderation.value };
            await api('/api/admin/settings', { method: 'POST', body });
            toast('حُفظت إعدادات المجتمع.');
          } catch (ex) { toast(ex.message, 'error'); }
        });
      });
      box.addEventListener('change', async (e) => {
        const sel = e.target.closest('[data-role]');
        if (!sel) return;
        const u = users.find((x) => x.id === sel.closest('[data-uid]').dataset.uid);
        if (sel.value !== 'member' && !(await confirmDialog({ title: 'منح صلاحيات إدارة', message: `سيتمكن ${u.name} من الدخول إلى لوحة التحكم بصلاحية «${ROLE_LABEL[sel.value]}». هل أنت متأكد؟`, confirmLabel: 'منح الصلاحية' }))) { sel.value = u.dbRole; return; }
        try { await api(`/api/admin/users/${encodeURIComponent(u.id)}`, { method: 'POST', body: { role: sel.value } }); toast('تم تغيير الدور.'); await load(); } catch (ex) { toast(ex.message, 'error'); sel.value = u.dbRole; }
      });
      box.addEventListener('click', async (e) => {
        const row = e.target.closest('[data-uid]');
        if (!row) return;
        const u = users.find((x) => x.id === row.dataset.uid);
        if (e.target.closest('[data-ban]')) {
          const ban = u.status !== 'banned';
          if (ban && !(await confirmDialog({ title: 'إيقاف الحساب', message: `لن يتمكن ${u.name} من الدخول أو التعليق، وسيُسجَّل خروجه فورًا.`, confirmLabel: 'إيقاف', danger: true }))) return;
          busy(e.target.closest('[data-ban]'), async () => { try { await api(`/api/admin/users/${encodeURIComponent(u.id)}`, { method: 'POST', body: { status: ban ? 'banned' : 'active' } }); toast(ban ? 'أُوقف الحساب.' : 'أُلغي الإيقاف.'); await load(); } catch (ex) { toast(ex.message, 'error'); } });
        }
        if (e.target.closest('[data-del]')) {
          if (!(await confirmDialog({ title: 'حذف الحساب', message: `سيُحذف حساب ${u.name} نهائيًا. تبقى تعليقاته باسم «عضو سابق».`, confirmLabel: 'حذف', danger: true, typeToConfirm: 'حذف' }))) return;
          try { await api(`/api/admin/users/${encodeURIComponent(u.id)}`, { method: 'DELETE' }); toast('حُذف الحساب.'); await load(); } catch (ex) { toast(ex.message, 'error'); }
        }
      });
      load();
    }
  };
};

/* =====================================================================
   الأمان والدخول
   ===================================================================== */
const strength = (p) => {
  let n = 0;
  if (p.length >= 8) n++; if (p.length >= 12) n++; if (/[A-Z]/.test(p) && /[a-z]/.test(p)) n++; if (/\d/.test(p)) n++; if (/[^\w\s]/.test(p)) n++;
  return Math.min(4, n);
};
const STRENGTH = ['ضعيفة جدًا', 'ضعيفة', 'مقبولة', 'جيدة', 'قوية'];
function passwordForm({ needCurrent, email = '' }) {
  return `<form data-pwform class="stack" novalidate>
    <input type="email" name="username" value="${esc(email)}" autocomplete="username" hidden>
    ${needCurrent ? `<label class="field"><span>كلمة المرور الحالية</span><input class="input" type="password" name="current" dir="ltr" autocomplete="current-password" required></label>` : ''}
    <label class="field"><span>كلمة المرور الجديدة</span><input class="input" type="password" name="next" dir="ltr" autocomplete="new-password" minlength="8" required><span class="pw-meter" data-meter><span></span></span><small class="hint" data-meter-label>8 أحرف على الأقل، حروف وأرقام معًا.</small></label>
    <label class="field"><span>تأكيد كلمة المرور الجديدة</span><input class="input" type="password" name="confirm" dir="ltr" autocomplete="new-password" required></label>
    <span class="err" data-err role="alert"></span>
    <div class="actions"><button class="btn btn-primary" type="submit">${icon('key')} حفظ كلمة المرور</button></div>
  </form>`;
}
function wireMeter(form) {
  form.next.addEventListener('input', () => {
    const v = form.next.value, sc = strength(v);
    $('[data-meter]', form).dataset.level = v ? sc : '';
    $('[data-meter-label]', form).textContent = v ? `القوة: ${STRENGTH[sc]}` : '8 أحرف على الأقل، حروف وأرقام معًا.';
  });
}
const pwProblem = (p, c) => (p.length < 8 ? 'كلمة المرور 8 أحرف على الأقل.' : !/\d/.test(p) || !/[^\d\s]/.test(p) ? 'استخدم حروفًا وأرقامًا معًا.' : p !== c ? 'كلمتا المرور غير متطابقتين.' : '');

EXTRA_TABS.security = ({ st, me }) => {
  const server = st.mode === 'server', live = usable(st);
  const u = live ? (account.user || st.user || {}) : me;
  const f = st.features || {}, p = st.providers || {}, idt = st.identity || {};
  const apex = (() => { try { return new URL(W().settings.siteUrl || '').hostname.replace(/^www\./, ''); } catch { return ''; } })();
  const ok = (v) => (v ? `<span class="ok">${icon('check')} مفعّل</span>` : `<span class="no">${icon('close')} غير مفعّل</span>`);
  return {
    html: `${head('الأمان والدخول', 'حسابك، كلمة المرور، والأجهزة المسجّلة، وسجل النشاط.')}${deviceStrip(st)}
      <div class="adm-grid">
        <section class="panel"><h2>${icon('user')} حسابك</h2><ul class="facts">
          <li><span>الاسم</span><b>${esc(u.name || '')}</b></li>
          <li><span>البريد</span><b dir="ltr">${esc(u.email || '—')}</b></li>
          <li><span>الصلاحية</span><b>${me.role === 'owner' ? 'صاحب الموقع — صلاحيات كاملة' : 'محرر — المقالات والأخبار والأعمال والصور والمكتبة والتعليقات'}</b></li>
          <li><span>طرق الدخول</span><b>${[...new Set([...(u.providers || []).filter((x) => x !== 'password').map((x) => PROVIDER_LABEL[x] || x), ...(u.hasPassword ? ['البريد وكلمة المرور'] : [])])].join('، ') || '—'}</b></li>
        </ul>${live ? `<div class="actions"><a class="btn btn-outline btn-sm" href="/account">${icon('user')} صفحة حسابي</a><button type="button" class="btn btn-outline btn-sm" data-everywhere>${icon('logout')} تسجيل الخروج من كل الأجهزة</button></div>` : ''}</section>
        <section class="panel"><h2>${icon('key')} ${u.hasPassword ? 'تغيير كلمة المرور' : 'إضافة كلمة مرور'}</h2>
          ${live ? passwordForm({ needCurrent: !!u.hasPassword, email: u.email }) : '<p class="muted">غير متاح دون اتصال.</p>'}
          ${live && !u.hasPassword ? `<p class="muted small">${icon('info')} بعد إضافة كلمة مرور يمكنك الدخول بالبريد <span dir="ltr">${esc(u.email || '')}</span> أيضًا.</p>` : ''}
          <p class="muted small">${icon('shield')} بعد التغيير يُسجَّل الخروج من الأجهزة الأخرى تلقائيًا.</p></section>
      </div>
      ${server ? `<section class="panel"><h2>${icon('shield')} حالة الإعداد على Netlify</h2><ul class="adm-check">
          <li>${ok(true)}<b>قاعدة البيانات (Netlify Blobs)</b><code>تلقائي</code></li>
          <li>${ok(f.password)}<b>دخول الإدارة بالبريد وكلمة المرور</b><code>ADMIN_EMAIL · ADMIN_PASSWORD_HASH</code></li>
          <li>${ok(idt.enabled)}<b>Netlify Identity (وسيط Google وGitHub)</b><code>Netlify › Identity › Enable</code></li>
          <li>${ok(idt.signup)}<b>تسجيل الأعضاء الجدد مفتوح</b><code>Identity › Registration › Open</code></li>
          <li>${ok(p.google)}<b>تسجيل الدخول عبر Google</b><code>Identity › External providers › Google</code></li>
          <li>${ok(p.github)}<b>تسجيل الدخول عبر GitHub</b><code>Identity › External providers › GitHub</code></li>
          <li>${ok(location.hostname === apex)}<b>عنوان الموقع الموحّد</b><code dir="ltr">${esc(apex || location.hostname)}${apex ? ` ← www.${esc(apex)}` : ''}</code></li>
          <li>${ok(f.inbox)}<b>صندوق الرسائل</b><code>NETLIFY_API_TOKEN</code></li>
          <li>${ok(f.publish)}<b>النشر المباشر من اللوحة</b><code>GITHUB_PUBLISH_TOKEN · GITHUB_PUBLISH_REPO</code></li>
        </ul>${!p.google || !p.github || !idt.signup ? `<p class="muted small">${icon('info')} لتفعيل Google وGitHub: من لوحة Netlify افتح Identity واضغط Enable، واجعل Registration «Open»، ثم External providers › Add provider › Google ثم GitHub واختر <b>Default configuration</b> (بلا مفاتيح أو أسرار). تظهر الأزرار خلال 5 دقائق.</p>` : ''}</section>
      <section class="panel"><h2>${icon('key')} إن أردت تطبيقك الخاص في Google أو GitHub (اختياري)</h2>
        <p class="muted small">بالإعداد الافتراضي تعمل Google وGitHub مباشرة ويظهر للزائر اسم «Netlify Identity». لإظهار اسم موقعك بدلًا منه أنشئ تطبيق OAuth واختر في Netlify «Use my own credentials». هذه القيم الصحيحة للنسخ:</p>
        <ul class="copy-list">
          ${[
            ['Google › Authorized redirect URIs / GitHub › Authorization callback URL', 'https://identity.services.netlify.com/callback'],
            ['Google › Authorized JavaScript origins', `https://${apex || location.hostname}`],
            ['Google › Authorized JavaScript origins', `https://www.${apex || location.hostname}`],
            ['Google › Authorized domains', apex || location.hostname],
            ['GitHub › Homepage URL', `https://${apex || location.hostname}`]
          ].map(([l, v]) => `<li><small>${esc(l)}</small><span><code dir="ltr">${esc(v)}</code><button type="button" class="btn btn-ghost btn-sm" data-copy-val="${esc(v)}">${icon('copy')} نسخ</button></span></li>`).join('')}
        </ul>
        <p class="muted small">${icon('alert')} إن ظهر في Google الخطأ <code dir="ltr">redirect_uri_mismatch</code> فاضغط «تفاصيل الخطأ» وانسخ قيمة <code dir="ltr">redirect_uri</code> المذكورة كما هي إلى Authorized redirect URIs. بعد الحفظ في Google انتظر بضع دقائق.</p>
      </section>` : ''}
      ${live && me.role === 'owner' ? `<section class="panel"><h2>${icon('clock')} سجل النشاط</h2><div data-audit>${loading()}</div></section>` : ''}`,
    mount(root) {
      const form = $('[data-pwform]', root);
      if (form) {
        wireMeter(form);
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const err = $('[data-err]', form);
          const problem = pwProblem(form.next.value, form.confirm.value);
          if (problem) { err.textContent = problem; return; }
          busy(form.querySelector('[type=submit]'), async () => {
            try {
              err.textContent = '';
              await changePassword(form.current?.value || '', form.next.value);
              await account.load({ fresh: true });
              form.reset(); toast('حُفظت كلمة المرور الجديدة.');
              router.refresh();
            } catch (ex) { err.textContent = ex.message; }
          });
        });
      }
      root.addEventListener('click', async (e) => {
        const c = e.target.closest('[data-copy-val]');
        if (!c) return;
        const done = await copyText(c.dataset.copyVal);
        toast(done ? 'نُسخت القيمة.' : 'تعذر النسخ؛ حدّد النص وانسخه يدويًا.', done ? 'success' : 'error');
      });
      $('[data-everywhere]', root)?.addEventListener('click', async (e) => {
        if (!(await confirmDialog({ title: 'تسجيل الخروج من كل الأجهزة', message: 'سيُسجَّل خروجك من كل الأجهزة والمتصفحات، بما فيها هذا الجهاز.', confirmLabel: 'تسجيل الخروج' }))) return;
        busy(e.target.closest('button'), async () => { await logout(st.mode, { everywhere: true }); toast('سُجّل الخروج من كل الأجهزة.'); router.navigate('/admin', { force: true }); });
      });
      const audit = $('[data-audit]', root);
      if (audit) {
        api('/api/admin/audit').then(({ items }) => {
          audit.innerHTML = items.length ? `<ul class="audit-list">${items.slice(0, 120).map((a) => `<li><span class="audit-when" title="${esc(fmtDate(a.at))}">${esc(relTime(a.at))}</span><b>${esc(a.action)}</b><span>${esc(a.who || '')}${a.detail ? ` · ${esc(a.detail)}` : ''}</span></li>`).join('')}</ul>` : '<p class="muted">لا يوجد نشاط مسجّل بعد.</p>';
        }).catch((e) => { audit.innerHTML = failBox(e); });
      }
    }
  };
};

export { EXTRA_TABS };
