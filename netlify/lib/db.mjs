// The site's database: Netlify Blobs — storage built into every Netlify site (no external service,
// nothing to set up, free tier). Stores:
//   accounts   users, sign-in indexes, password hashes (never the passwords themselves)
//   community  comments, likes, article submissions
//   meta       signing key, community settings, rate-limit counters, activity log
//   play       contests and their entries, questions of the day and their answers, winners log
//   shop       orders sent from the store's order form
//   content    the site's content as published from the control panel (+ previous versions)
//   media      files uploaded from the control panel (served at /media/uploads/<key>)
// Local tests replace it with an in-memory store (globalThis.__FM_DB__).
import { HttpError } from './errors.mjs';

let getStore = null;

// A store is opened for every request and never kept between requests: Netlify hands each
// invocation a short-lived Blobs token, and a store cached in a warm function instance keeps
// the old token ("Failed to decode token: Token expired" → every request fails).
async function open(name) {
  if (globalThis.__FM_DB__) return globalThis.__FM_DB__(name);
  if (!getStore) {
    try { ({ getStore } = await import('@netlify/blobs')); }
    catch { throw new HttpError(503, 'db_unavailable', 'قاعدة البيانات غير متاحة في هذا النشر.'); }
  }
  return getStore({ name, consistency: 'strong' });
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

/** raw files (images, PDFs): bytes + a little metadata */
export async function files(name) {
  const s = await open(name);
  return {
    async get(key) {
      const r = await s.getWithMetadata(key, { type: 'arrayBuffer' });
      return r ? { data: r.data, metadata: r.metadata || {} } : null;
    },
    put: (key, bytes, metadata = {}) => s.set(key, bytes, { metadata }),
    del: (key) => s.delete(key),
    async keys(prefix = '') {
      const out = [];
      for await (const page of s.list({ prefix, paginate: true })) out.push(...page.blobs.map((b) => b.key));
      return out;
    }
  };
}
