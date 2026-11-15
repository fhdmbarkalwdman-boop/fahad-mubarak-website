// The site's database: Netlify Blobs — storage built into every Netlify site (no external service,
// nothing to set up, free tier). Three stores:
//   accounts   users, sign-in indexes, password hashes (never the passwords themselves)
//   community  comments, likes, article submissions
//   meta       signing key, community settings, rate-limit counters, activity log
// Local tests replace it with an in-memory store (globalThis.__FM_DB__).
import { HttpError } from './errors.mjs';

let getStore = null;
const opened = new Map();

async function open(name) {
  if (globalThis.__FM_DB__) return globalThis.__FM_DB__(name);
  if (opened.has(name)) return opened.get(name);
  if (!getStore) {
    try { ({ getStore } = await import('@netlify/blobs')); }
    catch { throw new HttpError(503, 'db_unavailable', 'قاعدة البيانات غير متاحة في هذا النشر.'); }
  }
  const s = getStore({ name, consistency: 'strong' });
  opened.set(name, s);
  return s;
}

export async function db(name) {
  const s = await open(name);
  return {
    get: (key) => s.get(key, { type: 'json' }),
    set: (key, value) => s.setJSON(key, value),
    del: (key) => s.delete(key),
    async keys(prefix) {
      const out = [];
      for await (const page of s.list({ prefix, paginate: true })) out.push(...page.blobs.map((b) => b.key));
      return out;
    },
    /** atomic read-modify-write: fn(current) returns the new value, or undefined to leave it */
    async update(key, fn, tries = 6) {
      for (let i = 0; i < tries; i++) {
        const cur = await s.getWithMetadata(key, { type: 'json' });
        const next = await fn(cur ? structuredClone(cur.data) : null);
        if (next === undefined) return cur ? cur.data : null;
        const r = cur ? await s.setJSON(key, next, { onlyIfMatch: cur.etag }) : await s.setJSON(key, next, { onlyIfNew: true });
        if (!r || r.modified !== false) return next;
        await new Promise((ok) => setTimeout(ok, 40 + Math.random() * 80));
      }
      throw new HttpError(409, 'busy', 'الخادم مشغول الآن، حاول مرة أخرى.');
    }
  };
}
