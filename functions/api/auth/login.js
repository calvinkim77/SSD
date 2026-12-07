/* POST /api/auth/login  { email, order_no } → 세션 쿠키
   결제 승인(또는 관리자 부여)된 주문의 이메일 + 주문번호가 맞아야 한다. 틀리면 이유를 구분하지 않는다(계정 존재 여부 노출 방지). */
import { json, normEmail, EMAIL_RE, makeSessionCookie, productsOf, accessOf } from '../../../server/auth.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB || !env.SESSION_SECRET) return json(503, { message: '로그인 설정이 완료되지 않았습니다.' });
  let body;
  try { body = await request.json(); } catch (err) { body = {}; }
  const email = normEmail(body.email);
  const orderNo = String(body.order_no || '').trim().toUpperCase();
  if (!EMAIL_RE.test(email) || !/^[A-Z0-9-]{4,40}$/.test(orderNo)) {
    return json(400, { message: '이메일과 주문번호를 확인해 주세요.' });
  }
  const hit = await env.DB.prepare('SELECT 1 AS ok FROM grants WHERE email = ? AND order_no = ? AND revoked = 0 LIMIT 1')
    .bind(email, orderNo).first();
  if (!hit) return json(401, { message: '일치하는 구매 내역이 없습니다. 결제에 쓴 이메일과 주문번호를 확인해 주세요.' });
  const products = await productsOf(env, email);
  return json(200, { ok: true, email: email, products: products, access: accessOf(products) },
    { 'Set-Cookie': await makeSessionCookie(env, email) });
}

export async function onRequest() {
  return json(405, { message: '허용되지 않는 요청입니다.' });
}
