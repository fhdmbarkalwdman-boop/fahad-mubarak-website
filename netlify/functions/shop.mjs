// Store orders sent from the order form (the internal way; the other way is WhatsApp, which needs
// no server). Kept in Netlify Blobs (store "shop"); only staff can read them.
//
//   POST   /api/shop/orders            { serviceId, serviceTitle, name, phone, email, details, contactBy, website(honeypot) }
//   GET    /api/shop/orders            (signed in) my orders and their status
//   owner:
//   GET    /api/shop/admin/orders      POST /api/shop/admin/orders/<id> { status?, note? }   DELETE /api/shop/admin/orders/<id>
import { db } from '../lib/db.mjs';
import { json, errorResponse, HttpError, body, requireSameOrigin, limiter, audit, nowISO, clientIp, shortId } from '../lib/core.mjs';
import { getSession, requireUser, requireStaff, notify } from '../lib/users.mjs';
import { RuleError, cleanOrder, ORDER_STATUSES, clean } from '../../js/core/playlogic.js';

const shop = () => db('shop');
const oK = (id) => 'order/' + id;
const ID_RE = /^o[\w-]{4,40}$/;
const STATUS_TEXT = { new: 'جديد', contacted: 'تم التواصل', in_progress: 'قيد التنفيذ', done: 'مكتمل', cancelled: 'ملغي' };
const wrap = (e) => (e instanceof RuleError ? new HttpError(e.status, e.code, e.message) : e);

async function allOrders() {
  const s = await shop();
  return (await Promise.all((await s.keys('order/')).map((k) => s.get(k)))).filter(Boolean).sort((a, b) => b.at.localeCompare(a.at));
}
const mine = (o) => ({ id: o.id, ref: o.ref, serviceTitle: o.serviceTitle, status: o.status, at: o.at, updatedAt: o.updatedAt || '' });

export default async (req, context) => {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/shop\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const method = req.method;
  try {
    if (method !== 'GET') requireSameOrigin(req);
    if (parts[0] === 'orders' && !parts[1]) {
      if (method === 'POST') {
        const input = await body(req, 16 * 1024);
        if (input.website) return json({ ok: true, ref: '—' }); // a bot filled the hidden field
        await limiter('order-ip:' + clientIp(req, context), 6, 3600, 'أرسلت طلبات كثيرة خلال وقت قصير، حاول بعد قليل.').hit();
        const me = await getSession(req);
        const o = cleanOrder({ ...input, name: input.name || me?.name, email: input.email || '' });
        const id = shortId('o');
        const order = { id, ref: id.slice(-6).toUpperCase(), ...o, uid: me?.id || '', status: 'new', note: '', at: nowISO(), updatedAt: '' };
        await (await shop()).set(oK(id), order);
        return json({ ok: true, ref: order.ref, id });
      }
      if (method === 'GET') {
        const u = await requireUser(req);
        return json({ orders: (await allOrders()).filter((o) => o.uid === u.id).map(mine) });
      }
    }
    if (parts[0] === 'admin' && parts[1] === 'orders') {
      const staff = await requireStaff(req, ['owner']); // orders hold phone numbers and e-mails: the owner only
      const id = parts[2];
      if (!id && method === 'GET') return json({ orders: await allOrders() });
      if (!ID_RE.test(id || '')) throw new HttpError(404, 'not_found', 'الطلب غير موجود.');
      const s = await shop();
      if (method === 'DELETE') {
        await s.del(oK(id));
        await audit(staff, 'حذف طلب', id);
        return json({ ok: true });
      }
      if (method === 'POST') {
        const { status, note } = await body(req, 8 * 1024);
        if (status !== undefined && !ORDER_STATUSES.includes(status)) throw new HttpError(400, 'invalid', 'حالة غير معروفة.');
        let before;
        const o = await s.update(oK(id), (cur) => {
          if (!cur) throw new HttpError(404, 'not_found', 'الطلب غير موجود.');
          before = cur.status;
          if (status !== undefined) cur.status = status;
          if (note !== undefined) cur.note = clean(note, 1000);
          cur.updatedAt = nowISO();
          return cur;
        });
        if (status && status !== before && o.uid) await notify(o.uid, { kind: 'order', text: `حالة طلبك «${o.serviceTitle || 'خدمة'}»: ${STATUS_TEXT[status]}.`, link: '/account' });
        if (status && status !== before) await audit(staff, 'تحديث حالة طلب', `${o.ref}: ${STATUS_TEXT[status]}`);
        return json({ order: o });
      }
    }
    throw new HttpError(404, 'not_found', 'غير موجود.');
  } catch (e) { return errorResponse(wrap(e)); }
};

export const config = { path: ['/api/shop', '/api/shop/*'] };
