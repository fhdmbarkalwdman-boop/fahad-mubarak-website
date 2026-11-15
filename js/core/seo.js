/* seo.js — page titles, descriptions, Open Graph and structured data.
 * Environment-agnostic: used by the browser at runtime AND by the publish step to prerender a
 * static HTML shell per page, so crawlers and link previews get the right title and image. */

const E = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => E[c]);
const clip = (s, n = 160) => { const t = String(s || '').replace(/[#>*_`\[\]]/g, '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };

export const STATIC_PAGES = {
  '/': { title: '', desc: '' },
  '/about': { title: 'من أنا', desc: 'تعرّف على فهد مبارك الدوسري: اهتماماته وبدايته مع التقنية ورؤيته وقيمه وأهدافه.' },
  '/cv': { title: 'سيرتي الذاتية', desc: 'السيرة الذاتية لفهد مبارك الدوسري: المهارات التقنية والمشاريع والإنجازات والمشاركات في البرمجة والذكاء الاصطناعي والروبوت.' },
  '/achievements': { title: 'إنجازاتي', desc: 'إنجازات فهد مبارك ومشاركاته وتجاربه في التقنية والتعليم والروبوت، بعرض زمني مع البحث والتصفية.' },
  '/projects': { title: 'مشاريعي', desc: 'مشاريع فهد مبارك الرقمية: منصة أتعلم، منصة وصول، رفيق – Rafiq AI، وغيرها، مع حالة كل مشروع.' },
  '/skills': { title: 'خبراتي ومهاراتي', desc: 'مهارات فهد مبارك في البرمجة والأدوات التقنية والذكاء الاصطناعي ومجالات اهتمامه.' },
  '/works': { title: 'أعمالي', desc: 'معرض أعمال فهد مبارك: مواقع وواجهات وتصاميم ومشاريع تعليمية وأعمال روبوت.' },
  '/articles': { title: 'مقالاتي', desc: 'مقالات تقنية وتعليمية في البرمجة وتطوير المواقع والذكاء الاصطناعي والأمن السيبراني، يكتبها فهد مبارك وأعضاء الموقع.' },
  '/blog': { title: 'مدونتي', desc: 'تدوينات قصيرة وتجارب شخصية وأفكار وملاحظات من رحلة فهد مبارك مع التقنية والبرمجة والتعلّم.' },
  '/news': { title: 'أخباري', desc: 'آخر أخبار فهد مبارك وتحديثات مشاريعه مثل رفيق – Rafiq AI، وإصدارات الموقع الجديدة وما يستجد فيه.' },
  '/gallery': { title: 'معرض الصور', desc: 'صور توثيقية من مشاريع فهد مبارك ومشاركاته وأنشطته في التقنية والروبوت والتعليم.' },
  '/tech': { title: 'التقنية والبرمجة', desc: 'كل ما يخص البرمجة وتطوير المواقع في موقع فهد مبارك: مشاريع ومهارات ومصادر.' },
  '/ai': { title: 'الذكاء الاصطناعي', desc: 'مشاريع ومصادر واهتمامات فهد مبارك في الذكاء الاصطناعي والمساعدات الذكية.' },
  '/cybersecurity': { title: 'الأمن السيبراني', desc: 'ما يتعلمه فهد مبارك في الأمن السيبراني: مفاهيم أساسية ومصادر موثوقة ومسار تعلّم خطوة بخطوة.' },
  '/initiatives': { title: 'مبادراتي', desc: 'مبادرات ومشاركات فهد مبارك الطلابية والتعليمية والتقنية، وما قدّمه فيها وما تعلّمه منها.' },
  '/certificates': { title: 'شهاداتي ودوراتي', desc: 'الشهادات والدورات التدريبية والجوائز وشهادات التقدير التي حصل عليها فهد مبارك في التقنية والتعليم.' },
  '/library': { title: 'مكتبتي الرقمية', desc: 'مصادر مختارة لتعلم البرمجة والذكاء الاصطناعي والأمن السيبراني، وأدوات وروابط مفيدة.' },
  '/services': { title: 'خدماتي', desc: 'كيف يمكنني مساعدتك: مواقع تعريفية، نشر المواقع، محتوى تعليمي رقمي، وأدوات الذكاء الاصطناعي.' },
  '/contact': { title: 'تواصل معي', desc: 'تواصل مع فهد مبارك عبر نموذج التواصل أو البريد الإلكتروني أو حساباته في X وإنستغرام، لفكرة أو سؤال أو تعاون.' },
  '/goals': { title: 'أهدافي المستقبلية', desc: 'الأهداف التي يعمل عليها فهد مبارك في التقنية والمشاريع والتعلّم، وما أنجزه منها حتى الآن.' },
  '/learning': { title: 'ماذا أتعلم الآن؟', desc: 'ما يتعلمه فهد مبارك هذه الفترة في البرمجة والذكاء الاصطناعي والأمن السيبراني.' },
  '/tools': { title: 'أدواتي المفضلة', desc: 'الأدوات والبرامج التي يستخدمها فهد مبارك في البرمجة وتطوير المواقع والنشر والتعلّم والإنتاجية.' },
  '/interests': { title: 'اهتماماتي', desc: 'مجالات اهتمام فهد مبارك: تطوير المواقع، الذكاء الاصطناعي، الأمن السيبراني، الروبوتات وغيرها.' },
  '/versions': { title: 'إصدارات الموقع', desc: 'سجل إصدارات موقع فهد مبارك: ما الجديد في كل إصدار، من البدايات حتى الإصدار 2.02 الحالي.' },
  '/faq': { title: 'الأسئلة الشائعة', desc: 'إجابات عن الأسئلة المتكررة حول فهد مبارك وموقعه ومشاريعه مثل رفيق – Rafiq AI، وطرق التواصل والتعاون.' },
  '/about-site': { title: 'حول الموقع', desc: 'كيف بُني موقع فهد مبارك: التقنيات المستخدمة والتصميم والحسابات والخصوصية، ومعلومات الإصدار 2.02.' },
  '/privacy': { title: 'سياسة الخصوصية', desc: 'سياسة الخصوصية في موقع فهد مبارك: ما يُحفظ عند تسجيل الدخول والتعليق، وكيف يُستخدم، وكيف تحذف حسابك.' },
  '/terms': { title: 'شروط الاستخدام', desc: 'شروط استخدام موقع فهد مبارك: الحسابات وقواعد التعليق ونشر المقالات، وحقوق المحتوى والروابط الخارجية.' },
  '/favorites': { title: 'المفضلة', desc: 'العناصر التي حفظتها في المفضلة على هذا الجهاز.', noindex: true },
  '/search': { title: 'البحث', desc: 'ابحث في مشاريع ومقالات وإنجازات فهد مبارك.', noindex: true },
  '/sitemap': { title: 'خريطة الموقع', desc: 'جميع صفحات موقع فهد مبارك في مكان واحد: المشاريع والإنجازات والمقالات والأخبار والصفحات التعريفية.' },
  '/login': { title: 'تسجيل الدخول', desc: 'سجّل الدخول بحساب Google أو GitHub لتعلّق وتشارك مقالاتك وتحفظ ما يعجبك.', noindex: true },
  '/account': { title: 'حسابي', desc: 'حسابك في موقع فهد مبارك: الإشعارات والتعليقات والمقالات.', noindex: true },
  '/write': { title: 'اكتب مقالًا', desc: 'شارك مقالًا في موقع فهد مبارك؛ يُنشر بعد المراجعة.', noindex: true }
};

/* the admin's own wording for a page in search results (admin › الظهور في جوجل) */
export function seoOverride(meta, settings = {}) {
  const o = (settings.seoPages || {})[meta.path || '/'];
  const out = { ...meta };
  if ((meta.path || '/') === '/' && settings.seoTitle) out.fullTitle = settings.seoTitle;
  if (o) {
    if (o.title) out.title = o.title;
    if (o.description) out.description = o.description;
    if (o.noindex) out.noindex = true;
  }
  return out;
}

export function pageTitle(title, settings = {}, fullTitle = '') {
  if (fullTitle) return fullTitle;
  const site = settings.siteName || 'فهد مبارك';
  return title ? `${title} | ${site}` : `${site} | ${settings.heroTitle ? clip(settings.heroTitle, 60).replace(/[.。]$/, '') : 'المساحة الرقمية'}`;
}

/* meta for a path, using the data file (for prerendering & sitemap) */
export function metaForPath(path, data) {
  const m = rawMeta(path, data);
  return m ? seoOverride(m, data.settings || {}) : null;
}
function rawMeta(path, data) {
  const s = data.settings || {};
  const C = data.collections || {};
  const pub = (c) => (C[c] || []).filter((x) => x.status === 'published' && !x.deletedAt);
  const sp = STATIC_PAGES[path];
  if (sp) {
    if (path === '/') return { path, title: '', description: s.seoDescription || s.heroText, type: 'website' };
    return { path, title: sp.title, description: sp.desc, noindex: sp.noindex };
  }
  let m;
  if ((m = path.match(/^\/projects\/([^/]+)$/))) {
    const p = pub('projects').find((x) => x.slug === m[1] || x.id === m[1]);
    if (p) return { path, title: p.title, description: clip(p.summary || p.description), image: imgUrl(p.cover || (p.images || [])[0]), type: 'article' };
  }
  if ((m = path.match(/^\/(articles|blog)\/([^/]+)$/))) {
    const p = pub('posts').find((x) => x.slug === m[2] || x.id === m[2]);
    if (p) return { path, title: p.seoTitle || p.title, description: clip(p.seoDescription || p.excerpt || p.body), image: imgUrl(p.cover), type: 'article', published: p.publishedAt || p.createdAt, modified: p.updatedAt, author: p.author, tags: p.tags || [] };
  }
  if ((m = path.match(/^\/news\/([^/]+)$/))) {
    const n = pub('news').find((x) => x.id === m[1]);
    if (n) return { path, title: n.title, description: clip(n.body), image: imgUrl(n.image), type: 'article' };
  }
  if ((m = path.match(/^\/p\/([^/]+)$/))) {
    const pg = pub('pages').find((x) => x.slug === m[1]);
    if (pg) return { path, title: pg.title, description: clip(pg.description || pg.body) };
  }
  return null;
}
const imgUrl = (v) => (/^(https?:)?\/[^/]/.test(v || '') || /^https?:\/\//.test(v || '') ? v : '');

/* every indexable path (for sitemap and prerendering) */
export function allPaths(data) {
  const C = data.collections || {};
  const pub = (c) => (C[c] || []).filter((x) => x.status === 'published' && !x.deletedAt);
  const emptyListing = {
    '/gallery': !pub('gallery').length,
    '/articles': !pub('posts').some((p) => p.kind !== 'blog'),
    '/blog': !pub('posts').some((p) => p.kind === 'blog'),
    '/initiatives': !pub('initiatives').length,
    '/services': !pub('services').length
  };
  const out = Object.keys(STATIC_PAGES).filter((p) => !STATIC_PAGES[p].noindex && !emptyListing[p]);
  pub('projects').forEach((p) => out.push('/projects/' + (p.slug || p.id)));
  pub('posts').forEach((p) => out.push(`/${p.kind === 'blog' ? 'blog' : 'articles'}/${p.slug || p.id}`));
  pub('news').forEach((n) => out.push('/news/' + n.id));
  pub('pages').forEach((p) => out.push('/p/' + p.slug));
  const hidden = data.settings?.seoPages || {};
  return out.filter((p) => !hidden[p]?.noindex);
}

function absolute(u, base) {
  if (!u) return '';
  if (/^https?:\/\//.test(u)) return u;
  return (base || '').replace(/\/$/, '') + u;
}

/* the <head> block between the SEO markers */
export function headHTML(meta, settings = {}) {
  const base = settings.siteUrl || '';
  const title = pageTitle(meta.title, settings, meta.fullTitle);
  const desc = clip(meta.description || settings.seoDescription || '', 200);
  const verify = String(settings.googleVerification || '').trim();
  const url = absolute(meta.path || '/', base);
  const image = absolute(meta.image || settings.ogImage || '/media/img/og-image.jpg', base);
  const ld = meta.path === '/'
    ? { '@context': 'https://schema.org', '@graph': [
      { '@type': 'WebSite', name: settings.siteName, alternateName: settings.nameEn || undefined, url: base || undefined, inLanguage: 'ar', potentialAction: base ? { '@type': 'SearchAction', target: `${base.replace(/\/$/, '')}/search?q={search_term_string}`, 'query-input': 'required name=search_term_string' } : undefined },
      { '@type': 'Person', name: settings.fullName || settings.siteName, alternateName: settings.nameEn || undefined, url: base || undefined, description: settings.bioShort || desc, sameAs: (settings.socials || []).map((x) => x.url).filter(Boolean) }
    ] }
    : meta.type === 'article'
      ? { '@context': 'https://schema.org', '@type': 'Article', headline: meta.title, description: desc, url, image, inLanguage: 'ar', author: { '@type': 'Person', name: meta.author || settings.fullName || settings.siteName }, publisher: { '@type': 'Person', name: settings.fullName || settings.siteName }, keywords: (meta.tags || []).join('، ') || undefined, datePublished: meta.published || undefined, dateModified: meta.modified || undefined }
      : { '@context': 'https://schema.org', '@type': 'WebPage', name: meta.title, description: desc, url };
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<link rel="alternate" type="application/rss+xml" title="${esc((settings.siteName || 'فهد مبارك') + ' — المقالات')}" href="/feed.xml">`,
    meta.noindex ? '<meta name="robots" content="noindex">' : '',
    /^[\w-]{10,100}$/.test(verify) ? `<meta name="google-site-verification" content="${esc(verify)}">` : '',
    base ? `<link rel="canonical" href="${esc(url)}">` : '',
    `<meta property="og:type" content="${meta.type === 'article' ? 'article' : 'website'}">`,
    `<meta property="og:site_name" content="${esc(settings.siteName || 'فهد مبارك')}">`,
    `<meta property="og:locale" content="ar_SA">`,
    `<meta property="og:title" content="${esc(meta.title || settings.siteName || 'فهد مبارك')}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    base ? `<meta property="og:url" content="${esc(url)}">` : '',
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(meta.title || settings.siteName || 'فهد مبارك')}">`,
    `<meta name="twitter:description" content="${esc(desc)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`
  ].filter(Boolean).join('\n  ');
}

/* a minimal, readable body for crawlers and no-JS visitors */
export function ssrHTML(meta, data) {
  const s = data.settings || {};
  const links = [];
  (data.menu || []).forEach((m) => {
    if (m.visible === false) return;
    if (m.path) links.push([m.path, m.label]);
    (m.children || []).forEach((c) => { if (c.visible !== false && c.path) links.push([c.path, c.label]); });
  });
  return `<div class="ssr container"><h1>${esc(meta.title || s.fullName || s.siteName)}</h1><p>${esc(clip(meta.description || s.seoDescription, 300))}</p><nav aria-label="روابط الموقع"><ul>${links.map(([p, l]) => `<li><a href="${esc(p)}">${esc(l)}</a></li>`).join('')}</ul></nav></div>`;
}

export function applyShell(template, meta, data) {
  return template
    .replace(/<!--SEO:START-->[\s\S]*?<!--SEO:END-->/, `<!--SEO:START-->\n  ${headHTML(meta, data.settings)}\n  <!--SEO:END-->`)
    .replace(/<!--SSR:START-->[\s\S]*?<!--SSR:END-->/, `<!--SSR:START-->${ssrHTML(meta, data)}<!--SSR:END-->`);
}

export function sitemapXML(data, lastmod) {
  const base = (data.settings?.siteUrl || '').replace(/\/$/, '');
  const day = (lastmod || new Date().toISOString()).slice(0, 10);
  const urls = allPaths(data).map((p) => `  <url><loc>${esc(base + p)}</loc><lastmod>${day}</lastmod><priority>${p === '/' ? '1.0' : p.split('/').length > 2 ? '0.6' : '0.8'}</priority></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

/* RSS 2.0: the latest articles and blog posts (/feed.xml) */
export function feedXML(data, now = new Date().toISOString()) {
  const s = data.settings || {};
  const base = (s.siteUrl || '').replace(/\/$/, '');
  const posts = (data.collections?.posts || []).filter((x) => x.status === 'published' && !x.deletedAt)
    .sort((a, b) => String(b.publishedAt || b.createdAt || '').localeCompare(String(a.publishedAt || a.createdAt || ''))).slice(0, 30);
  const rfc = (d) => { const t = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d + 'T09:00:00Z' : d || now); return (isNaN(t) ? new Date(now) : t).toUTCString(); };
  const items = posts.map((p) => {
    const url = base + (p.kind === 'blog' ? '/blog/' : '/articles/') + encodeURIComponent(p.slug || p.id);
    return `    <item>
      <title>${esc(p.title)}</title>
      <link>${esc(url)}</link>
      <guid isPermaLink="true">${esc(url)}</guid>
      <pubDate>${rfc(p.publishedAt || p.createdAt)}</pubDate>
      <dc:creator>${esc(p.author || s.fullName || s.siteName || '')}</dc:creator>
${(p.tags || []).map((t) => `      <category>${esc(t)}</category>`).join('\n')}
      <description>${esc(clip(p.excerpt || p.body, 400))}</description>
    </item>`.replace(/\n\n/g, '\n');
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${esc((s.siteName || 'فهد مبارك') + ' — المقالات')}</title>
    <link>${esc(base || '/')}</link>
    <description>${esc(s.seoDescription || '')}</description>
    <language>ar</language>
    <lastBuildDate>${rfc(now)}</lastBuildDate>
    ${base ? `<atom:link href="${esc(base)}/feed.xml" rel="self" type="application/rss+xml"/>` : ''}
${items.join('\n')}
  </channel>
</rss>
`;
}

/* runtime: update <head> in place after a client-side navigation */
export function applyMeta(meta0, settings) {
  if (typeof document === 'undefined') return;
  const meta = seoOverride(meta0, settings);
  document.title = pageTitle(meta.title, settings, meta.fullTitle);
  const desc = clip(meta.description || settings.seoDescription || '', 200);
  const set = (sel, attr, val) => { const el = document.head.querySelector(sel); if (el) el.setAttribute(attr, val); };
  set('meta[name="description"]', 'content', desc);
  set('meta[property="og:title"]', 'content', meta.title || settings.siteName);
  set('meta[property="og:description"]', 'content', desc);
  set('meta[name="twitter:title"]', 'content', meta.title || settings.siteName);
  set('meta[name="twitter:description"]', 'content', desc);
  const base = settings.siteUrl || (/^https?:/.test(location.origin) ? location.origin : '');
  if (base) {
    set('link[rel="canonical"]', 'href', base.replace(/\/$/, '') + (meta.path || '/'));
    set('meta[property="og:url"]', 'content', base.replace(/\/$/, '') + (meta.path || '/'));
  }
  let robots = document.head.querySelector('meta[name="robots"]');
  if (meta.noindex) {
    if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; document.head.append(robots); }
    robots.content = 'noindex';
  } else if (robots) robots.remove();
}
