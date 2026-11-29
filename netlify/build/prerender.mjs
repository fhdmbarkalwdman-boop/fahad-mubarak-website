// Runs on Netlify for GitHub / CLI deploys (netlify.toml → build.command): rebuilds every page's
// HTML shell (title, description, share image) plus sitemap.xml from data/site.json, so content
// published from the control panel gets correct SEO with no manual step. It never fails the deploy:
// on any problem it logs a warning and keeps the shells already in the folder.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
try {
  const { generatedFiles } = await import(pathToFileURL(join(ROOT, 'js/core/publishkit.js')).href);
  let data = JSON.parse(readFileSync(join(ROOT, 'data/site.json'), 'utf8'));
  // content published from the control panel (Netlify Blobs) wins when it is newer
  try {
    const { getStore } = await import('@netlify/blobs');
    const pub = await getStore('content').get('site', { type: 'json' });
    if (pub?.data && String(pub.data.meta?.updatedAt || '') > String(data.meta?.updatedAt || '')) { data = pub.data; console.log('[prerender] using the control-panel version', pub.rev); }
  } catch (e) { console.log('[prerender] control-panel content not read:', e.message); }
  const template = readFileSync(join(ROOT, 'index.html'), 'utf8');
  if (!template.includes('<!--SEO:START-->')) throw new Error('index.html has no SEO markers');
  const files = generatedFiles(data, template);
  for (const [rel, content] of Object.entries(files)) {
    const f = join(ROOT, rel);
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, content);
  }
  console.log(`[prerender] ${Object.keys(files).length} files generated`);
} catch (e) {
  console.warn('[prerender] skipped:', e.message);
}
