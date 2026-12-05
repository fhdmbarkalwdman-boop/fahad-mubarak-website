/* seo.js — page titles, descriptions, Open Graph and structured data.
 * Environment-agnostic: used by the browser at runtime AND by the publish step to prerender a
 * static HTML shell per page, so crawlers and link previews get the right title and image. */

const E = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => E[c]);
const clip = (s, n = 160) => { const t = String(s || '').replace(/[#>*_`\[\]]/g, '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };

export const STATIC_PAGES = {
  '/': { title: '', desc: '' },
  '/about': { title: 'من أنا', desc: 'تعرّف على فهد مبارك الدوسري، طالب شغوف بالتقنية: بدايته مع البرمجة، واهتمامه بتطوير المواقع والذكاء الاصطناعي والروبوتات، ورؤيته وقيمه وأهدافه.' },
  '/cv': { title: 'سيرتي الذاتية', desc: 'السيرة الذاتية لفهد مبارك الدوسري: المهارات التقنية والمشاريع والإنجازات والمشاركات في البرمجة والذكاء الاصطناعي والروبوت.' },
  '/achievements': { title: 'إنجازاتي', desc: 'إنجازات فهد مبارك الدوسري ومشاركاته وتجاربه في التقنية والتعليم والروبوتات، معروضة بترتيب زمني مع البحث والتصفية حسب النوع والمجال.' },
  '/projects': { title: 'مشاريعي', desc: 'مشاريع فهد مبارك الرقمية مثل رفيق – Rafiq AI ومنصة أتعلم ومنصة وصول: فكرة كل مشروع وحالته الحالية ومراحل تطويره وروابطه.' },
  '/skills': { title: 'خبراتي ومهاراتي', desc: 'مهارات فهد مبارك في البرمجة وتطوير المواقع والذكاء الاصطناعي والأدوات التقنية، مصنّفة حسب المجال ومستوى الإتقان.' },
  '/works': { title: 'أعمالي', desc: 'معرض أعمال فهد مبارك: مواقع وواجهات وتصاميم ومشاريع تعليمية وأعمال روبوت، مع وصف مختصر ورابط لكل عمل.' },
  '/articles': { title: 'مقالاتي', desc: 'مقالات تقنية وتعليمية في البرمجة وتطوير المواقع والذكاء الاصطناعي والأمن السيبراني، يكتبها فهد مبارك وأعضاء الموقع.' },
  '/blog': { title: 'مدونتي', desc: 'تدوينات قصيرة وتجارب شخصية وأفكار وملاحظات من رحلة فهد مبارك مع التقنية والبرمجة والتعلّم، بأسلوب بسيط ومباشر.' },
  '/news': { title: 'أخباري', desc: 'آخر أخبار فهد مبارك وتحديثات مشاريعه مثل رفيق – Rafiq AI، وإصدارات الموقع الجديدة، وما يستجد في رحلته مع التقنية.' },
  '/gallery': { title: 'معرض الصور', desc: 'صور توثيقية من مشاريع فهد مبارك ومشاركاته وأنشطته في التقنية والروبوتات والتعليم، في معرض سهل التصفح.' },
  '/tech': { title: 'التقنية والبرمجة', desc: 'التقنية والبرمجة في موقع فهد مبارك: مشاريع تطوير المواقع، والمهارات البرمجية، ومقالات ومصادر مختارة لتعلّم البرمجة.' },
  '/ai': { title: 'الذكاء الاصطناعي', desc: 'الذكاء الاصطناعي في موقع فهد مبارك: مشروع رفيق – Rafiq AI، وتجاربه مع أدوات الذكاء الاصطناعي، ومصادر مختارة لتعلّمه.' },
  '/cybersecurity': { title: 'الأمن السيبراني', desc: 'ما يتعلمه فهد مبارك في الأمن السيبراني: مفاهيم أساسية ومصادر موثوقة ومسار تعلّم خطوة بخطوة.' },
  '/initiatives': { title: 'مبادراتي', desc: 'مبادرات ومشاركات فهد مبارك الطلابية والتعليمية والتقنية، وما قدّمه فيها وما تعلّمه منها.' },
  '/certificates': { title: 'شهاداتي ودوراتي', desc: 'الشهادات والدورات التدريبية والجوائز وشهادات التقدير التي حصل عليها فهد مبارك في التقنية والتعليم.' },
  '/library': { title: 'مكتبتي الرقمية', desc: 'مكتبة رقمية مختارة لتعلّم البرمجة والذكاء الاصطناعي والأمن السيبراني: مصادر تعلّم وكتب ومراجع وأدوات ومواقع مفيدة.' },
  '/services': { title: 'المتجر والخدمات', desc: 'خدمات فهد مبارك: تصميم وتطوير المواقع والمتاجر الإلكترونية، والمنصات التعليمية، وبوتات Telegram، وحلول الذكاء الاصطناعي. اطلب خدمتك عبر واتساب أو نموذج الطلب في الموقع.' },
  '/contests': { title: 'المسابقات', desc: 'مسابقات موقع فهد مبارك: مسابقات داخلية تشارك فيها بحسابك وتُحتسب نتائجها تلقائيًا مع ترتيب المشاركين والفائزين، ومسابقات خارجية بروابط المشاركة.' },
  '/daily': { title: 'سؤال اليوم', desc: 'سؤال اليوم في موقع فهد مبارك: أجب بحسابك مرة واحدة، وبعد إغلاق السؤال تظهر الإجابة الصحيحة والإحصائيات والفائز بالسحب العشوائي العادل.' },
  '/contact': { title: 'تواصل معي', desc: 'تواصل مع فهد مبارك عبر نموذج التواصل أو البريد الإلكتروني أو حساباته في X وإنستغرام، لفكرة أو سؤال أو تعاون.' },
  '/goals': { title: 'أهدافي المستقبلية', desc: 'الأهداف التي يعمل عليها فهد مبارك في التقنية والمشاريع والتعلّم، وما أنجزه منها حتى الآن.' },
  '/learning': { title: 'ماذا أتعلم الآن؟', desc: 'ماذا يتعلم فهد مبارك الآن؟ الموضوعات التي يدرسها هذه الفترة في البرمجة والذكاء الاصطناعي والأمن السيبراني ومصادرها.' },
  '/tools': { title: 'أدواتي المفضلة', desc: 'الأدوات والبرامج التي يستخدمها فهد مبارك في البرمجة وتطوير المواقع والنشر والتعلّم والإنتاجية.' },
  '/interests': { title: 'اهتماماتي', desc: 'مجالات اهتمام فهد مبارك: تطوير المواقع، الذكاء الاصطناعي، الأمن السيبراني، الروبوتات وغيرها.' },
  '/versions': { title: 'إصدارات الموقع', desc: 'سجل إصدارات موقع فهد مبارك: ما الجديد في كل إصدار، من البدايات حتى الإصدار 2.03 الحالي.' },
  '/faq': { title: 'الأسئلة الشائعة', desc: 'إجابات عن الأسئلة المتكررة حول فهد مبارك وموقعه ومشاريعه مثل رفيق – Rafiq AI، وطرق التواصل والتعاون.' },
  '/about-site': { title: 'حول الموقع', desc: 'كيف بُني موقع فهد مبارك: التقنيات المستخدمة والتصميم والحسابات والخصوصية، ومعلومات الإصدار 2.03.' },
  '/app': { title: 'حمّل التطبيق', desc: 'تطبيق فهد مبارك للجوال: مشاريعي ومقالاتي والمسابقات وسؤال اليوم في تطبيق خفيف يفتح بلمسة. متوفر لهواوي عبر AppGallery ولأجهزة أندرويد والآيفون والكمبيوتر.' },
  '/privacy': { title: 'سياسة الخصوصية', desc: 'سياسة الخصوصية في موقع فهد مبارك: ما يُحفظ عند تسجيل الدخول والتعليق، وكيف يُستخدم، وكيف تحذف حسابك.' },
  '/terms': { title: 'شروط الاستخدام', desc: 'شروط استخدام موقع فهد مبارك: الحسابات وقواعد التعليق ونشر المقالات، وحقوق المحتوى والروابط الخارجية.' },
  '/favorites': { title: 'المفضلة', desc: 'العناصر التي حفظتها في المفضلة على هذا الجهاز.', noindex: true },
  '/search': { title: 'البحث', desc: 'ابحث في مشاريع ومقالات وإنجازات فهد مبارك.', noindex: true },
  '/sitemap': { title: 'خريطة الموقع', desc: 'جميع صفحات موقع فهد مبارك في مكان واحد: المشاريع والإنجازات والمقالات والأخبار والصفحات التعريفية.' },
  '/login': { title: 'تسجيل الدخول', desc: 'سجّل الدخول أو أنشئ حسابًا لتعلّق وتشارك مقالاتك وتحفظ ما يعجبك.', noindex: true },
  '/account': { title: 'حسابي', desc: 'حسابك في موقع فهد مبارك: الإشعارات والتعليقات والمقالات.', noindex: true },
  '/write': { title: 'اكتب مقالًا', desc: 'شارك مقالًا في موقع فهد مبارك؛ يُنشر بعد المراجعة.', noindex: true }
};

/* the address Google should index: Netlify serves a prerendered folder page (about/index.html) at
 * "/about/" and redirects "/about" there (Pretty URLs), so canonical URLs and the sitemap use "/". */
export const canonicalPath = (p = '/') => { const x = String(p || '/').split(/[?#]/)[0] || '/'; return x.endsWith('/') ? x : x + '/'; };
const canon = (p, base) => String(base || '').replace(/\/$/, '') + canonicalPath(p);

/* Google Search Console verification: one or more codes, or the whole <meta> tag pasted as is */
export function verificationCodes(v) {
  const s = String(v || '');
  const tagged = [...s.matchAll(/content\s*=\s*["']?([\w-]{10,100})/g)].map((m) => m[1]);
  const list = tagged.length ? tagged : s.split(/[\s,،;]+/);
  return [...new Set(list.filter((x) => /^[\w-]{10,100}$/.test(x)))].slice(0, 5);
}

const COLLECTION_PAGES = new Set(['/projects', '/articles', '/blog', '/news', '/achievements', '/works', '/gallery', '/library', '/certificates', '/skills', '/initiatives', '/services', '/tools', '/learning', '/goals', '/interests', '/versions', '/tech', '/ai', '/cybersecurity', '/sitemap']);
const SECTION = { projects: ['/projects', 'مشاريعي'], articles: ['/articles', 'مقالاتي'], blog: ['/blog', 'مدونتي'], news: ['/news', 'أخباري'] };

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
  const home = ['الرئيسية', '/'];
  const sp = STATIC_PAGES[path];
  if (sp) {
    if (path === '/') return { path, title: '', description: s.seoDescription || s.heroText, type: 'website', page: 'home' };
    const out = { path, title: sp.title, description: sp.desc, noindex: sp.noindex || emptyListings(data)[path], crumbs: [home, [sp.title, path]] };
    if (path === '/about') out.page = 'profile';
    else if (path === '/contact') out.page = 'contact';
    else if (path === '/search') out.page = 'search';
    else if (path === '/faq') { out.page = 'faq'; out.faq = pub('faq').sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((f) => ({ q: clip(f.question, 300), a: clip(f.answer, 1200) })).filter((f) => f.q && f.a); }
    else if (COLLECTION_PAGES.has(path)) out.page = 'collection';
    return out;
  }
  let m;
  if ((m = path.match(/^\/projects\/([^/]+)$/))) {
    const p = pub('projects').find((x) => x.slug === m[1] || x.id === m[1]);
    if (p) return { path, title: p.title, description: clip((p.summary || '').length >= 120 ? p.summary : [p.summary, p.description].filter(Boolean).join(' ')), image: imgUrl(p.cover || (p.images || [])[0]), type: 'article', page: 'project', published: p.date || '', modified: p.updatedAt || '', crumbs: [home, SECTION.projects.slice().reverse(), [p.title, path]] };
  }
  if ((m = path.match(/^\/(articles|blog)\/([^/]+)$/))) {
    const p = pub('posts').find((x) => x.slug === m[2] || x.id === m[2]);
    if (p) return { path, title: p.seoTitle || p.title, headline: p.title, description: clip(p.seoDescription || p.excerpt || p.body), image: imgUrl(p.cover), type: 'article', page: p.kind === 'blog' ? 'blogpost' : 'post', published: p.publishedAt || p.createdAt, modified: p.updatedAt, author: p.author, tags: p.tags || [], crumbs: [home, SECTION[m[1]].slice().reverse(), [p.title, path]] };
  }
  if ((m = path.match(/^\/news\/([^/]+)$/))) {
    const n = pub('news').find((x) => x.id === m[1]);
    if (n) return { path, title: n.title, description: clip(n.body), image: imgUrl(n.image), type: 'article', page: 'news', published: n.date || n.createdAt, modified: n.updatedAt, crumbs: [home, SECTION.news.slice().reverse(), [n.title, path]] };
  }
  if ((m = path.match(/^\/p\/([^/]+)$/))) {
    const pg = pub('pages').find((x) => x.slug === m[1]);
    if (pg) return { path, title: pg.title, description: clip(pg.description || pg.body), crumbs: [home, [pg.title, path]] };
  }
  return null;
}
const imgUrl = (v) => (/^(https?:)?\/[^/]/.test(v || '') || /^https?:\/\//.test(v || '') ? v : '');

/* listing pages with nothing published yet: kept out of search results until they have content */
function emptyListings(data) {
  const C = data.collections || {};
  const pub = (c) => (C[c] || []).filter((x) => x.status === 'published' && !x.deletedAt);
  return {
    '/gallery': !pub('gallery').length,
    '/articles': !pub('posts').some((p) => p.kind !== 'blog'),
    '/blog': !pub('posts').some((p) => p.kind === 'blog'),
    '/initiatives': !pub('initiatives').length,
    '/services': !pub('services').length
  };
}

/* every indexable path (for sitemap and prerendering) */
export function allPaths(data) {
  const C = data.collections || {};
  const pub = (c) => (C[c] || []).filter((x) => x.status === 'published' && !x.deletedAt);
  const emptyListing = emptyListings(data);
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

const ROBOTS_INDEX = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const ROBOTS_NOINDEX = 'noindex, follow';
const isoDate = (d) => (/^\d{4}-\d{2}-\d{2}/.test(String(d || '')) ? String(d) : '');

/* schema.org graph for a page: the site, its owner, the page, its breadcrumb, and the article /
 * project / FAQ it shows. Only facts from the site's own data; nothing invented. */
function structuredData(meta, settings, { title, desc, url, image, base }) {
  const B = String(base || '').replace(/\/$/, '');
  const home = B + '/';
  const personId = home + '#person', siteId = home + '#website', pageId = url + '#webpage';
  const owner = settings.fullName || settings.siteName || 'فهد مبارك';
  const sameAs = (settings.socials || []).map((x) => x.url).filter((u) => /^https:\/\//.test(u || ''));
  const avatar = /^(https?:)?\/[^/]/.test(settings.avatar || '') || /^https:\/\//.test(settings.avatar || '') ? absolute(settings.avatar, B) : '';
  const person = {
    '@type': 'Person', '@id': personId, name: owner,
    alternateName: [settings.siteName, settings.nameEn].filter((x) => x && x !== owner),
    url: B ? canon('/about', B) : undefined, image: avatar || undefined,
    description: clip(settings.bioShort, 300) || undefined, sameAs: sameAs.length ? sameAs : undefined
  };
  const website = {
    '@type': 'WebSite', '@id': siteId, url: home, name: settings.siteName || owner, alternateName: settings.nameEn || undefined,
    description: clip(settings.seoDescription, 300) || undefined, inLanguage: 'ar', publisher: { '@id': personId }
  };
  const graph = [website, person];
  const crumbs = meta.crumbs || [];
  const pageType = { home: 'WebPage', profile: 'ProfilePage', contact: 'ContactPage', faq: 'FAQPage', collection: 'CollectionPage', search: 'SearchResultsPage' }[meta.page] || 'WebPage';
  const page = {
    '@type': pageType, '@id': pageId, url, name: title, description: desc || undefined, inLanguage: 'ar',
    isPartOf: { '@id': siteId }, primaryImageOfPage: image ? { '@type': 'ImageObject', url: image } : undefined,
    breadcrumb: crumbs.length > 1 ? { '@id': url + '#breadcrumb' } : undefined
  };
  if (meta.page === 'home') { page.about = { '@id': personId }; page.mainEntity = { '@id': personId }; }
  if (meta.page === 'profile') page.mainEntity = { '@id': personId };
  if (meta.page === 'faq' && (meta.faq || []).length) {
    page.mainEntity = meta.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }));
  }
  graph.push(page);
  if (crumbs.length > 1) {
    graph.push({ '@type': 'BreadcrumbList', '@id': url + '#breadcrumb', itemListElement: crumbs.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: canon(p, B) })) });
  }
  const pub = isoDate(meta.published), mod = isoDate(meta.modified) || pub;
  if (['post', 'blogpost', 'news'].includes(meta.page)) {
    const own = !meta.author || [settings.siteName, settings.fullName].includes(meta.author);
    graph.push({
      '@type': meta.page === 'blogpost' ? 'BlogPosting' : meta.page === 'news' ? 'NewsArticle' : 'Article', '@id': url + '#article',
      headline: clip(meta.headline || meta.title, 110), description: desc || undefined, image: image ? [image] : undefined,
      datePublished: pub || undefined, dateModified: mod || undefined, inLanguage: 'ar',
      author: own ? { '@id': personId } : { '@type': 'Person', name: meta.author },
      publisher: { '@id': personId }, mainEntityOfPage: { '@id': pageId }, isPartOf: { '@id': siteId },
      keywords: (meta.tags || []).length ? meta.tags.join('، ') : undefined
    });
  }
  if (meta.page === 'project') {
    graph.push({
      '@type': 'CreativeWork', '@id': url + '#project', name: meta.title, description: desc || undefined, url, image: image || undefined,
      creator: { '@id': personId }, dateCreated: pub || undefined, dateModified: mod || undefined, inLanguage: 'ar', mainEntityOfPage: { '@id': pageId }
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

/* the <head> block between the SEO markers */
export function headHTML(meta, settings = {}) {
  const base = settings.siteUrl || '';
  const title = pageTitle(meta.title, settings, meta.fullTitle);
  const ogTitle = meta.title || settings.seoTitle || settings.siteName || 'فهد مبارك';
  const desc = clip(meta.description || settings.seoDescription || '', 200);
  const url = base ? canon(meta.path || '/', base) : '';
  const usesDefaultImage = !meta.image && (!settings.ogImage || settings.ogImage === '/media/img/og-image.jpg');
  const image = absolute(meta.image || settings.ogImage || '/media/img/og-image.jpg', base);
  const x = (settings.socials || []).find((s) => s.platform === 'x' && /^@?\w{1,15}$/.test(s.handle || ''));
  const handle = x ? '@' + x.handle.replace(/^@/, '') : '';
  const ld = structuredData(meta, settings, { title: ogTitle, desc, url: url || meta.path || '/', image, base });
  const art = meta.type === 'article' && meta.page !== 'project';
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<meta name="robots" content="${meta.noindex ? ROBOTS_NOINDEX : ROBOTS_INDEX}">`,
    ...verificationCodes(settings.googleVerification).map((c) => `<meta name="google-site-verification" content="${esc(c)}" />`),
    `<meta name="author" content="${esc(settings.fullName || settings.siteName || 'فهد مبارك')}">`,
    url && !meta.noindex ? `<link rel="canonical" href="${esc(url)}">` : '',
    `<link rel="alternate" type="application/rss+xml" title="${esc((settings.siteName || 'فهد مبارك') + ' — المقالات')}" href="/feed.xml">`,
    `<meta property="og:type" content="${art ? 'article' : 'website'}">`,
    `<meta property="og:site_name" content="${esc(settings.siteName || 'فهد مبارك')}">`,
    `<meta property="og:locale" content="ar_SA">`,
    `<meta property="og:title" content="${esc(ogTitle)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    url ? `<meta property="og:url" content="${esc(url)}">` : '',
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:alt" content="${esc(ogTitle)}">`,
    usesDefaultImage ? '<meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">' : '',
    art && isoDate(meta.published) ? `<meta property="article:published_time" content="${esc(isoDate(meta.published))}">` : '',
    art && isoDate(meta.modified) ? `<meta property="article:modified_time" content="${esc(isoDate(meta.modified))}">` : '',
    ...(art ? (meta.tags || []).slice(0, 8).map((t) => `<meta property="article:tag" content="${esc(t)}">`) : []),
    `<meta name="twitter:card" content="summary_large_image">`,
    handle ? `<meta name="twitter:site" content="${esc(handle)}">` : '',
    `<meta name="twitter:title" content="${esc(ogTitle)}">`,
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
  const crumbs = (meta.crumbs || []).length > 1 ? `<nav aria-label="مسار التنقل"><ol>${meta.crumbs.map(([n, p], i) => `<li>${i < meta.crumbs.length - 1 ? `<a href="${esc(canonicalPath(p))}">${esc(n)}</a>` : esc(n)}</li>`).join('')}</ol></nav>` : '';
  return `<div class="ssr container">${crumbs}<h1>${esc(meta.headline || meta.title || s.fullName || s.siteName)}</h1><p>${esc(clip(meta.description || s.seoDescription, 300))}</p><nav aria-label="روابط الموقع"><ul>${links.map(([p, l]) => `<li><a href="${esc(/^\//.test(p) ? canonicalPath(p) : p)}">${esc(l)}</a></li>`).join('')}</ul></nav></div>`;
}

export function applyShell(template, meta, data) {
  return template
    .replace(/<!--SEO:START-->[\s\S]*?<!--SEO:END-->/, `<!--SEO:START-->\n  ${headHTML(meta, data.settings)}\n  <!--SEO:END-->`)
    .replace(/<!--SSR:START-->[\s\S]*?<!--SSR:END-->/, `<!--SSR:START-->${ssrHTML(meta, data)}<!--SSR:END-->`);
}

export function sitemapXML(data, lastmod) {
  const base = (data.settings?.siteUrl || '').replace(/\/$/, '');
  const C = data.collections || {};
  const day = (lastmod || new Date().toISOString()).slice(0, 10);
  const pub = (c) => (C[c] || []).filter((x) => x.status === 'published' && !x.deletedAt);
  const info = new Map(); // path → { mod, img }
  const d10 = (...v) => { const x = v.find((y) => isoDate(y)); return x ? String(x).slice(0, 10) : ''; };
  pub('projects').forEach((p) => info.set('/projects/' + (p.slug || p.id), { mod: d10(p.updatedAt, p.date), img: imgUrl(p.cover || (p.images || [])[0]) }));
  pub('posts').forEach((p) => info.set(`/${p.kind === 'blog' ? 'blog' : 'articles'}/${p.slug || p.id}`, { mod: d10(p.updatedAt, p.publishedAt), img: imgUrl(p.cover) }));
  pub('news').forEach((n) => info.set('/news/' + n.id, { mod: d10(n.updatedAt, n.date), img: imgUrl(n.image) }));
  pub('pages').forEach((p) => info.set('/p/' + p.slug, { mod: d10(p.updatedAt) }));
  const urls = allPaths(data).map((p) => {
    const i = info.get(p) || {};
    const mod = i.mod && i.mod <= day ? i.mod : day;
    const img = i.img ? `\n    <image:image><image:loc>${esc(absolute(i.img, base))}</image:loc></image:image>` : '';
    return `  <url>\n    <loc>${esc(canon(p, base))}</loc>\n    <lastmod>${mod}</lastmod>${img}\n  </url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>\n`;
}

/* robots.txt: everything public may be crawled; the control panel, the functions and Netlify's own
 * paths may not. Sign-in, account, writing, search and favourites stay crawlable on purpose: they
 * carry "noindex" (in the page and in an HTTP header), which Google can only see if it may fetch them. */
export function robotsTXT(data) {
  const base = (data.settings?.siteUrl || '').replace(/\/$/, '');
  return [
    `# robots.txt — ${data.settings?.siteName || ''} (${base || 'site'})`,
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    'Disallow: /.netlify/',
    'Disallow: /netlify/',
    '',
    base ? `Sitemap: ${base}/sitemap.xml` : '',
    ''
  ].join('\n');
}

/* RSS 2.0: the latest articles and blog posts (/feed.xml) */
export function feedXML(data, now = new Date().toISOString()) {
  const s = data.settings || {};
  const base = (s.siteUrl || '').replace(/\/$/, '');
  const posts = (data.collections?.posts || []).filter((x) => x.status === 'published' && !x.deletedAt)
    .sort((a, b) => String(b.publishedAt || b.createdAt || '').localeCompare(String(a.publishedAt || a.createdAt || ''))).slice(0, 30);
  const rfc = (d) => { const t = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d + 'T09:00:00Z' : d || now); return (isNaN(t) ? new Date(now) : t).toUTCString(); };
  const items = posts.map((p) => {
    const url = base + canonicalPath((p.kind === 'blog' ? '/blog/' : '/articles/') + encodeURIComponent(p.slug || p.id));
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
    <link>${esc((base || '') + '/')}</link>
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
  // fixed pages keep the same wording as their prerendered HTML (what Google read first)
  const sp = (meta0.path || '/') !== '/' ? STATIC_PAGES[meta0.path] : null;
  const meta = seoOverride(sp ? { ...meta0, title: sp.title || meta0.title, description: sp.desc || meta0.description, noindex: meta0.noindex || sp.noindex } : meta0, settings);
  document.title = pageTitle(meta.title, settings, meta.fullTitle);
  const desc = clip(meta.description || settings.seoDescription || '', 200);
  const set = (sel, attr, val) => { const el = document.head.querySelector(sel); if (el) el.setAttribute(attr, val); };
  const ogTitle = meta.title || settings.seoTitle || settings.siteName;
  set('meta[name="description"]', 'content', desc);
  set('meta[property="og:title"]', 'content', ogTitle);
  set('meta[property="og:description"]', 'content', desc);
  set('meta[name="twitter:title"]', 'content', ogTitle);
  set('meta[name="twitter:description"]', 'content', desc);
  const base = settings.siteUrl || (/^https?:/.test(location.origin) ? location.origin : '');
  if (base) {
    let link = document.head.querySelector('link[rel="canonical"]');
    if (meta.noindex) link?.remove();
    else {
      if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.append(link); }
      link.href = canon(meta.path || '/', base);
    }
    set('meta[property="og:url"]', 'content', canon(meta.path || '/', base));
  }
  let robots = document.head.querySelector('meta[name="robots"]');
  if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; document.head.append(robots); }
  robots.content = meta.noindex ? ROBOTS_NOINDEX : ROBOTS_INDEX;
}
