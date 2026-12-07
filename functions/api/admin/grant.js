/* POST /api/admin/grant — 운영자 수동 권한 부여·취소 (무통장 입금, 법인 결제, 환불 처리)
   헤더: Authorization: Bearer {env.ADMIN_KEY}
   본문: { action: 'grant' | 'revoke' | 'list', email, product_id, order_no, note }
   예) curl -X POST https://사이트/api/admin/grant -H "Authorization: Bearer $ADMIN_KEY" \
         -d '{"action":"grant","email":"a@b.com","product_id":"course-basic","order_no":"BANK-20261207-01"}' */
import { json, normEmail, EMAIL_RE, addGrant } from '../../../server/auth.js';

const PRODUCTS = ['ebook-full', 'ebook-supply-101', 'ebook-supply-pro', 'course-basic', 'course-master', 'package-all', 'report-monthly'];

function authorized(request, env) {
  if (!env.ADMIN_KEY || env.ADMIN_KEY.length < 24) return false;
  const h = request.headers.get('Authorization') || '';
  const given = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (given.length !== env.ADMIN_KEY.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ env.ADMIN_KEY.charCodeAt(i);
  return diff === 0;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!authorized(request, env)) return json(401, { message: '권한이 없습니다.' });
  if (!env.DB) return json(503, { message: '데이터베이스가 연결되지 않았습니다.' });
  let b;
  try { b = await request.json(); } catch (err) { return json(400, { message: 'JSON 본문이 필요합니다.' }); }
  const email = normEmail(b.email);
  if (b.action === 'list') {
    if (!EMAIL_RE.test(email)) return json(400, { message: '이메일을 확인해 주세요.' });
    const res = await env.DB.prepare('SELECT product_id, order_no, source, revoked, created FROM grants WHERE email = ? ORDER BY created')
      .bind(email).all();
    /* 유료 본문 최초 열람 기록 — 환불 요청 시 "미열람" 여부 확인 */
    let access = [];
    try {
      const a = await env.DB.prepare('SELECT content_key, file, first_at FROM access_log WHERE email = ? ORDER BY first_at').bind(email).all();
      access = a.results || [];
    } catch (e) { /* 0003 미적용 */ }
    return json(200, { email: email, grants: res.results || [], access: access });
  }
  const orderNo = String(b.order_no || '').trim().toUpperCase();
  if (!EMAIL_RE.test(email) || !PRODUCTS.includes(b.product_id) || !/^[A-Z0-9-]{4,40}$/.test(orderNo)) {
    return json(400, { message: 'email, product_id, order_no 를 확인해 주세요.' });
  }
  if (b.action === 'grant') {
    await addGrant(env, { email: email, product_id: b.product_id, order_no: orderNo, source: 'admin', note: String(b.note || '').slice(0, 200) });
    return json(200, { ok: true, action: 'grant', email: email, product_id: b.product_id, order_no: orderNo });
  }
  if (b.action === 'revoke') {
    const r = await env.DB.prepare('UPDATE grants SET revoked = 1 WHERE email = ? AND product_id = ? AND order_no = ?')
      .bind(email, b.product_id, orderNo).run();
    return json(r.meta && r.meta.changes ? 200 : 404, { ok: !!(r.meta && r.meta.changes), action: 'revoke' });
  }
  return json(400, { message: 'action 은 grant · revoke · list 중 하나입니다.' });
}

export async function onRequest() {
  return json(405, { message: '허용되지 않는 요청입니다.' });
}
