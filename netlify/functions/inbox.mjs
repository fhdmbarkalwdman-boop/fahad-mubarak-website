// Messages inbox: reads the "contact" form submissions that Netlify Forms received, owner only.
// Needs NETLIFY_API_TOKEN (a Netlify personal access token) in the site's environment variables.
//   GET    /api/inbox            → list
//   DELETE /api/inbox/:id        → delete one submission
import { env, json, errorResponse, HttpError, requireSameOrigin } from '../lib/core.mjs';
import { requireStaff } from '../lib/users.mjs';

const API = 'https://api.netlify.com/api/v1';

async function netlify(path, init = {}) {
  const token = env('NETLIFY_API_TOKEN');
  if (!token) throw new HttpError(503, 'not_configured', 'صندوق الرسائل غير مفعّل: أضف NETLIFY_API_TOKEN.');
  const res = await fetch(API + path, { ...init, headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'fahad-mubarak-site', ...(init.headers || {}) } });
  if (!res.ok) throw new HttpError(502, 'netlify_api', `Netlify API: HTTP ${res.status}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}

export default async (req, context) => {
  try {
    await requireStaff(req, ['owner']);
    const siteId = env('SITE_ID') || context?.site?.id;
    if (!siteId) throw new HttpError(503, 'not_configured', 'لم يُعثر على معرّف الموقع.');
    const id = new URL(req.url).pathname.split('/')[3];

    if (req.method === 'GET' && !id) {
      const list = await netlify(`/sites/${siteId}/submissions?per_page=200`);
      const items = (list || []).filter((s) => !s.form_name || s.form_name === 'contact').map((s) => {
        const d = s.data || {};
        return { id: s.id, name: d.name || s.name || '', email: d.email || s.email || '', subject: d.subject || '', message: d.message || s.body || '', createdAt: s.created_at };
      });
      return json({ items });
    }
    if (req.method === 'DELETE' && id) {
      requireSameOrigin(req);
      if (!/^[a-f0-9]{24}$/i.test(id)) throw new HttpError(400, 'bad_id', 'معرّف غير صالح.');
      await netlify(`/submissions/${id}`, { method: 'DELETE' });
      return json({ ok: true });
    }
    return json({ error: 'not_found' }, 404);
  } catch (e) {
    return errorResponse(e);
  }
};

export const config = { path: ['/api/inbox', '/api/inbox/:id'] };
