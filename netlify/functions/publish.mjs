// Direct publishing from the control panel: commits data/site.json (and uploaded files) to the
// site's GitHub repository in one commit; Netlify then rebuilds and deploys automatically.
// Owner only. Needs GITHUB_PUBLISH_TOKEN (fine-grained token, "Contents: read & write" on one repo)
// and GITHUB_PUBLISH_REPO ("owner/repo"); optional GITHUB_PUBLISH_BRANCH (main) and GITHUB_PUBLISH_DIR.
//   GET  /api/publish/status
//   POST /api/publish/blob     { content: base64 }                              → { sha }
//   POST /api/publish/commit   { message, files: [{ path, sha }], siteJson }    → { commit, url }
import { env, json, errorResponse, HttpError, requireSameOrigin, features } from '../lib/core.mjs';
import { requireStaff } from '../lib/users.mjs';

const GH = 'https://api.github.com';
const ALLOWED = /^media\/uploads\/[A-Za-z0-9_-]+\.(?:webp|jpe?g|png|gif|avif|pdf|zip|txt|docx?|pptx?|xlsx?|bin)$/;

function cfg() {
  if (!features().publish) throw new HttpError(503, 'not_configured', 'النشر المباشر غير مفعّل.');
  return {
    repo: env('GITHUB_PUBLISH_REPO'),
    branch: env('GITHUB_PUBLISH_BRANCH') || 'main',
    dir: env('GITHUB_PUBLISH_DIR').replace(/^\/+|\/+$/g, ''),
    token: env('GITHUB_PUBLISH_TOKEN')
  };
}
async function gh(c, path, init = {}) {
  const res = await fetch(`${GH}/repos/${c.repo}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${c.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'fahad-mubarak-site', 'Content-Type': 'application/json', ...(init.headers || {}) }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status === 409 ? 409 : 502, 'github', `GitHub: ${data.message || 'HTTP ' + res.status}`);
  return data;
}
const full = (c, p) => (c.dir ? `${c.dir}/${p}` : p);

export default async (req) => {
  try {
    const s = await requireStaff(req, ['owner']);
    const action = new URL(req.url).pathname.split('/')[3] || '';

    if (action === 'status' && req.method === 'GET') {
      const c = cfg();
      const ref = await gh(c, `/git/ref/heads/${encodeURIComponent(c.branch)}`);
      return json({ repo: c.repo, branch: c.branch, head: ref.object.sha });
    }

    if (req.method !== 'POST') return json({ error: 'not_found' }, 404);
    requireSameOrigin(req);
    const c = cfg();
    let body;
    try { body = await req.json(); } catch { throw new HttpError(400, 'bad_json', 'بيانات غير صالحة.'); }

    if (action === 'blob') {
      if (typeof body.content !== 'string' || !body.content || body.content.length > 5_500_000) throw new HttpError(413, 'too_large', 'الملف كبير جدًا (الحد 4 ميغابايت).');
      const blob = await gh(c, '/git/blobs', { method: 'POST', body: JSON.stringify({ content: body.content, encoding: 'base64' }) });
      return json({ sha: blob.sha });
    }

    if (action === 'commit') {
      if (typeof body.siteJson !== 'string') throw new HttpError(400, 'bad_request', 'ملف البيانات مفقود.');
      let parsed;
      try { parsed = JSON.parse(body.siteJson); } catch { throw new HttpError(400, 'bad_json', 'ملف البيانات غير صالح.'); }
      if (!parsed || !parsed.settings || !parsed.collections) throw new HttpError(400, 'bad_data', 'ملف البيانات ناقص.');
      const files = Array.isArray(body.files) ? body.files : [];
      if (files.length > 200) throw new HttpError(413, 'too_many', 'عدد الملفات كبير جدًا.');
      files.forEach((f) => { if (!ALLOWED.test(f.path || '') || !/^[a-f0-9]{40}$/.test(f.sha || '')) throw new HttpError(400, 'bad_path', `مسار غير مسموح: ${f.path}`); });

      const ref = await gh(c, `/git/ref/heads/${encodeURIComponent(c.branch)}`);
      if (body.expectHead && body.expectHead !== ref.object.sha) throw new HttpError(409, 'conflict', 'تغيّر المستودع أثناء النشر. أعد المحاولة.');
      const head = await gh(c, `/git/commits/${ref.object.sha}`);
      const tree = await gh(c, '/git/trees', {
        method: 'POST',
        body: JSON.stringify({
          base_tree: head.tree.sha,
          tree: [
            { path: full(c, 'data/site.json'), mode: '100644', type: 'blob', content: body.siteJson },
            ...files.map((f) => ({ path: full(c, f.path), mode: '100644', type: 'blob', sha: f.sha }))
          ]
        })
      });
      const message = `${String(body.message || 'تحديث المحتوى من لوحة التحكم').slice(0, 200)}\n\nنُشر من لوحة التحكم بواسطة ${s.name || s.email}`;
      const commit = await gh(c, '/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: tree.sha, parents: [ref.object.sha] }) });
      await gh(c, `/git/refs/heads/${encodeURIComponent(c.branch)}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
      return json({ commit: commit.sha, url: `https://github.com/${c.repo}/commit/${commit.sha}` });
    }
    return json({ error: 'not_found' }, 404);
  } catch (e) {
    return errorResponse(e);
  }
};

export const config = { path: ['/api/publish/status', '/api/publish/blob', '/api/publish/commit'] };
