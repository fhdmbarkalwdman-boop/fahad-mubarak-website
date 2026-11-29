// One-click publishing from the control panel, with no GitHub token: the owner's content goes to
// the "content" Blobs store and uploaded files to the "media" store. Visitors get whichever is newer,
// this or the deploy's data/site.json (see lib/content.mjs and store.js), so changes are live at once.
//
//   GET    /api/content                 the published content ({ rev, publishedAt, data } — data null if none)
//   GET    /api/content/status          owner: current version, previous versions, rebuild hook on/off
//   POST   /api/content/publish         owner: { siteJson, expectRev? } → { rev, publishedAt, updatedAt, rebuild }
//   POST   /api/content/restore         owner: { rev } → that previous version becomes current again
//   DELETE /api/content                 owner: stop using the control-panel version (back to the deploy's file)
//   GET    /api/content/media           owner: keys of the uploaded files (so publishing only sends new ones)
//   POST   /api/content/media?key=<k>   staff: raw file body → stored, served at /media/uploads/<k>
//   GET    /media/uploads/<k>           anyone: the file (static files of the same name win: preferStatic)
import { db, files } from '../lib/db.mjs';
import { json, errorResponse, HttpError, body, requireSameOrigin, audit, nowISO, shortId, env } from '../lib/core.mjs';
import { requireStaff } from '../lib/users.mjs';
import { blobContent } from '../lib/content.mjs';

const KEY_RE = /^[A-Za-z0-9_-]{1,80}\.(webp|jpe?g|png|gif|avif|pdf|zip|txt|docx?|pptx?|xlsx?|bin)$/;
const TYPES = {
  webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', avif: 'image/avif',
  pdf: 'application/pdf', zip: 'application/zip', txt: 'text/plain; charset=utf-8',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', bin: 'application/octet-stream'
};
const MAX_FILE = 4.5 * 1024 * 1024;
const MAX_SITE = 5 * 1024 * 1024;
const KEEP = 10; // previous versions kept for "restore"

const extOf = (k) => k.split('.').pop().toLowerCase();
/* magic bytes: an image key must hold an image (no HTML/SVG smuggled in under a .png name) */
function looksRight(ext, u8) {
  const b = (i) => u8[i];
  const ascii = (i, s) => [...s].every((c, k) => u8[i + k] === c.charCodeAt(0));
  switch (ext) {
    case 'png': return b(0) === 0x89 && ascii(1, 'PNG');
    case 'jpg': case 'jpeg': return b(0) === 0xff && b(1) === 0xd8;
    case 'gif': return ascii(0, 'GIF8');
    case 'webp': return ascii(0, 'RIFF') && ascii(8, 'WEBP');
    case 'avif': return ascii(4, 'ftyp');
    case 'pdf': return ascii(0, '%PDF');
    case 'zip': case 'docx': case 'pptx': case 'xlsx': return b(0) === 0x50 && b(1) === 0x4b;
    default: return true;
  }
}

function checkSite(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError(400, 'bad_json', 'ملف المحتوى غير صالح.');
  if (!data.settings || typeof data.settings !== 'object' || !data.collections || typeof data.collections !== 'object') throw new HttpError(400, 'bad_shape', 'ملف المحتوى ناقص (الإعدادات أو الأقسام).');
  for (const [k, v] of Object.entries(data.collections)) if (!Array.isArray(v)) throw new HttpError(400, 'bad_shape', `القسم «${k}» غير صالح.`);
  // only /media/uploads/ links point at uploaded files; local device references must not leak out
  if (/"idb:[A-Za-z0-9_-]+\./.test(JSON.stringify(data))) throw new HttpError(400, 'local_media', 'بعض الصور ما زالت محفوظة على جهازك فقط؛ أعد المحاولة من لوحة التحكم.');
}

async function rebuild() {
  const hook = env('BUILD_HOOK_URL');
  if (!/^https:\/\/api\.netlify\.com\/build_hooks\/[\w-]+$/.test(hook)) return false;
  try { const r = await fetch(hook + '?trigger_title=' + encodeURIComponent('نشر من لوحة التحكم'), { method: 'POST' }); return r.ok; } catch { return false; }
}

export default async (req) => {
  const url = new URL(req.url);
  const method = req.method;
  try {
    /* ---------- the uploaded files ---------- */
    if (url.pathname.startsWith('/media/uploads/')) {
      let key = '';
      try { key = decodeURIComponent(url.pathname.slice('/media/uploads/'.length)); } catch { key = ''; }
      if (method !== 'GET' && method !== 'HEAD') return new Response(null, { status: 405 });
      const f = KEY_RE.test(key) ? await (await files('media')).get(key) : null;
      if (!f) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
      const ext = extOf(key);
      return new Response(method === 'HEAD' ? null : f.data, {
        status: 200,
        headers: {
          'Content-Type': TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'public, max-age=31536000, immutable', // keys are unique per upload
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
          ...(/^(webp|jpe?g|png|gif|avif|pdf|txt)$/.test(ext) ? {} : { 'Content-Disposition': `attachment; filename="${key}"` })
        }
      });
    }

    const parts = url.pathname.replace(/^\/api\/content\/?/, '').split('/').filter(Boolean);
    const action = parts[0] || '';
    if (method !== 'GET') requireSameOrigin(req);

    if (!action && method === 'GET') {
      const cur = await blobContent();
      const etag = `"${cur?.rev || 'none'}"`;
      if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'no-cache' } });
      return new Response(JSON.stringify({ rev: cur?.rev || '', publishedAt: cur?.publishedAt || '', data: cur?.data || null }), {
        status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache', ETag: etag, 'X-Robots-Tag': 'noindex' }
      });
    }

    if (action === 'media') {
      if (method === 'POST') {
        const staff = await requireStaff(req);
        const key = url.searchParams.get('key') || '';
        if (!KEY_RE.test(key)) throw new HttpError(400, 'bad_key', 'اسم الملف غير صالح.');
        const len = Number(req.headers.get('content-length') || 0);
        if (len > MAX_FILE) throw new HttpError(413, 'too_large', 'الملف أكبر من 4.5 ميغابايت.');
        const buf = new Uint8Array(await req.arrayBuffer());
        if (!buf.length) throw new HttpError(400, 'empty', 'الملف فارغ.');
        if (buf.length > MAX_FILE) throw new HttpError(413, 'too_large', 'الملف أكبر من 4.5 ميغابايت.');
        if (!looksRight(extOf(key), buf)) throw new HttpError(400, 'bad_file', 'محتوى الملف لا يطابق نوعه.');
        const store = await files('media');
        if (!(await store.get(key))) await store.put(key, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { size: buf.length, by: staff.id, at: nowISO() });
        return json({ ok: true, url: '/media/uploads/' + key });
      }
      if (method === 'GET') {
        await requireStaff(req, ['owner']);
        return json({ keys: await (await files('media')).keys() });
      }
    }

    const owner = await requireStaff(req, ['owner']);
    const s = await db('content');

    if (action === 'status' && method === 'GET') {
      const cur = await s.get('site');
      const hist = await Promise.all((await s.keys('history/')).map((k) => s.get(k)));
      return json({
        rev: cur?.rev || '', publishedAt: cur?.publishedAt || '', by: cur?.by || '', updatedAt: cur?.data?.meta?.updatedAt || '',
        history: hist.filter(Boolean).map((h) => ({ rev: h.rev, publishedAt: h.publishedAt, by: h.by })).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
        rebuild: !!env('BUILD_HOOK_URL')
      });
    }

    const put = async (data, note) => {
      const prev = await s.get('site');
      const rev = shortId('r');
      const at = nowISO();
      data.meta = { ...(data.meta || {}), updatedAt: at, rev };
      await s.set('site', { rev, publishedAt: at, by: owner.name || '', data });
      if (prev?.rev) {
        await s.set('history/' + prev.rev, prev);
        const old = await Promise.all((await s.keys('history/')).map(async (k) => ({ k, at: (await s.get(k))?.publishedAt || '' })));
        for (const x of old.sort((a, b) => b.at.localeCompare(a.at)).slice(KEEP)) await s.del(x.k);
      }
      await audit(owner, note, rev);
      return { rev, publishedAt: at, updatedAt: at, rebuild: await rebuild() };
    };

    if (action === 'publish' && method === 'POST') {
      const input = await body(req, MAX_SITE + 4096);
      if (typeof input.siteJson !== 'string') throw new HttpError(400, 'bad_request', 'ملف المحتوى مفقود.');
      let data;
      try { data = JSON.parse(input.siteJson); } catch { throw new HttpError(400, 'bad_json', 'ملف المحتوى غير صالح.'); }
      checkSite(data);
      const cur = await s.get('site');
      if (input.expectRev !== undefined && (cur?.rev || '') !== String(input.expectRev || '')) {
        throw new HttpError(409, 'conflict', 'نُشرت نسخة أحدث من جهاز آخر بعد فتحك للوحة. حدّث الصفحة لتراها، ثم انشر من جديد.');
      }
      return json(await put(data, 'نشر المحتوى من لوحة التحكم'));
    }

    if (action === 'restore' && method === 'POST') {
      const { rev } = await body(req, 1024);
      if (!/^r[\w-]{4,40}$/.test(String(rev || ''))) throw new HttpError(400, 'bad_rev', 'نسخة غير معروفة.');
      const old = await s.get('history/' + rev);
      if (!old) throw new HttpError(404, 'not_found', 'هذه النسخة غير موجودة.');
      return json(await put(old.data, 'استعادة نسخة سابقة من المحتوى'));
    }

    if (!action && method === 'DELETE') {
      const cur = await s.get('site');
      if (cur) { await s.set('history/' + cur.rev, cur); await s.del('site'); }
      await audit(owner, 'إيقاف نسخة لوحة التحكم (العودة لملف النشر)', cur?.rev || '');
      return json({ ok: true });
    }

    throw new HttpError(404, 'not_found', 'غير موجود.');
  } catch (e) { return errorResponse(e); }
};

export const config = { path: ['/api/content', '/api/content/*', '/media/uploads/*'], preferStatic: true };
