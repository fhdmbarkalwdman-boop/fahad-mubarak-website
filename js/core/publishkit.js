/* publishkit.js — the files derived from the content (per-page HTML shells, 404, sitemap, robots,
 * web manifest). Shared by the build script and the admin "publish package", so both always produce
 * the same thing. Environment-agnostic (no DOM). */
import { applyShell, metaForPath, allPaths, sitemapXML, feedXML, STATIC_PAGES } from './seo.js';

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
  const base = (data.settings.siteUrl || '').replace(/\/$/, '');
  out['robots.txt'] = `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /account\nDisallow: /write\nDisallow: /api/\n${base ? `\nSitemap: ${base}/sitemap.xml\n` : ''}`;
  out['site.webmanifest'] = JSON.stringify({
    name: data.settings.siteName, short_name: data.settings.siteName, lang: 'ar', dir: 'rtl', start_url: '/', display: 'standalone',
    background_color: '#0a0d0c', theme_color: '#0e9f7e', description: data.settings.seoDescription,
    icons: [{ src: '/media/img/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/media/img/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }]
  }, null, 2);
  return out;
}

/* files that are derived, never copied from the running site */
export const isGenerated = (rel) => /(^|\/)index\.html$|^404\.html$|^sitemap\.xml$|^feed\.xml$|^robots\.txt$|^site\.webmanifest$|^data\/site\.json$|^data\/files\.json$/.test(rel);
