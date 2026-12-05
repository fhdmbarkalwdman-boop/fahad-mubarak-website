/* publishkit.js — the files derived from the content (per-page HTML shells, 404, sitemap, robots,
 * web manifest). Shared by the build script and the admin "publish package", so both always produce
 * the same thing. Environment-agnostic (no DOM). */
import { applyShell, metaForPath, allPaths, sitemapXML, feedXML, robotsTXT, STATIC_PAGES } from './seo.js';

const routeFile = (path) => (path === '/' ? 'index.html' : path.replace(/^\//, '') + '/index.html');

export function generatedFiles(data, template) {
  const out = {};
  const paths = new Set([...allPaths(data), ...Object.keys(STATIC_PAGES)]);
  for (const p of paths) {
    const meta = metaForPath(p, data);
    if (meta) out[routeFile(p)] = applyShell(template, meta, data);
  }
  out['admin/index.html'] = applyShell(template, { path: '/admin', title: 'لوحة التحكم', description: 'لوحة تحكم الموقع.', noindex: true }, data);
  out['404.html'] = applyShell(template, { path: '/404', title: 'الصفحة غير موجودة', description: 'الصفحة التي تبحث عنها غير موجودة.', noindex: true }, data);
  out['sitemap.xml'] = sitemapXML(data, data.meta?.updatedAt);
  out['feed.xml'] = feedXML(data, data.meta?.updatedAt);
  out['robots.txt'] = robotsTXT(data);
  out['site.webmanifest'] = JSON.stringify({
    id: '/', name: data.settings.siteName, short_name: data.settings.siteName, lang: 'ar', dir: 'rtl', start_url: '/', scope: '/', display: 'standalone',
    background_color: '#0b1714', theme_color: '#0b1714', description: data.settings.seoDescription, categories: ['education', 'personalization'],
    icons: [
      { src: '/media/img/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/media/img/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/media/img/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }
    ],
    screenshots: [
      { src: '/media/img/app/screen-1.webp', sizes: '780x1688', type: 'image/webp', form_factor: 'narrow', label: 'الصفحة الرئيسية' },
      { src: '/media/img/app/screen-2.webp', sizes: '780x1688', type: 'image/webp', form_factor: 'narrow', label: 'المشاريع' }
    ]
  }, null, 2);
  return out;
}

/* files that are derived, never copied from the running site */
export const isGenerated = (rel) => /(^|\/)index\.html$|^404\.html$|^sitemap\.xml$|^feed\.xml$|^robots\.txt$|^site\.webmanifest$|^data\/site\.json$|^data\/files\.json$/.test(rel);
