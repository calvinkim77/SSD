/* ============================================================
   Cloudflare Pages Function — POST /api/toss/confirm
   토스페이먼츠 결제 승인. js/pg.js handleReturn() 이 successUrl 복귀 후 호출한다.

   요청: { paymentKey, orderId, amount }
   1) D1 의 주문(order_no = orderId)을 찾아 금액이 일치하는지 확인 (tables/orders 저장 시 서버가 이미 검증한 금액)
   2) 시크릿 키로 토스 승인 API 호출
   3) 성공 시 주문을 '결제 완료' 로 바꾸고 approved 결제 기록을 남긴다 — 이 경로만 할 수 있다.

   환경변수(암호화): TOSS_SECRET_KEY  (test_sk_... / live_sk_...)   바인딩: DB (D1)
   ============================================================ */

import { addGrant } from '../../../server/auth.js';

const TOSS_CONFIRM = 'https://api.tosspayments.com/v1/payments/confirm';

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

async function recordPayment(env, row) {
  await env.DB.prepare(
    'INSERT INTO payments (id, provider, mode, order_no, payment_key, status, amount, currency, method, ' +
    'payment_region, order_name, failure_message, approved_at, created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
  ).bind(
    crypto.randomUUID(), 'toss', String(env.TOSS_SECRET_KEY || '').startsWith('live_') ? 'live' : 'test',
    row.order_no, row.payment_key, row.status, row.amount, 'KRW', row.method || '', 'KR',
    row.order_name || '', row.failure_message || '', row.approved_at || '', new Date().toISOString()
  ).run();
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) return json(503, { message: '데이터베이스가 연결되지 않았습니다.' });
  if (!env.TOSS_SECRET_KEY) return json(503, { message: '결제 승인 키가 설정되지 않았습니다.' });

  let body;
  try { body = await request.json(); } catch (err) { body = null; }
  const paymentKey = body && String(body.paymentKey || '');
  const orderId = body && String(body.orderId || '');
  const amount = body && Number(body.amount);
  if (!paymentKey || !orderId || !Number.isFinite(amount)) {
    return json(400, { message: '결제 정보가 올바르지 않습니다.' });
  }

  const order = await env.DB.prepare('SELECT id, amount, currency, status, product_id, product_name, buyer_email FROM orders WHERE order_no = ?')
    .bind(orderId).first();
  if (!order) return json(404, { message: '주문을 찾을 수 없습니다.' });
  if (order.status === '결제 완료') return json(200, { ok: true, orderId: orderId, already: true });
  if (order.currency !== 'KRW' || Number(order.amount) !== amount) {
    return json(400, { message: '결제 금액이 주문 금액과 다릅니다.' });
  }

  const res = await fetch(TOSS_CONFIRM, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + btoa(env.TOSS_SECRET_KEY + ':'),
      'Content-Type': 'application/json',
      'Idempotency-Key': orderId
    },
    body: JSON.stringify({ paymentKey: paymentKey, orderId: orderId, amount: amount })
  });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    await recordPayment(env, {
      order_no: orderId, payment_key: paymentKey, status: 'failed', amount: amount,
      order_name: order.product_name, failure_message: String(data.message || ('HTTP ' + res.status)).slice(0, 300)
    });
    await env.DB.prepare("UPDATE orders SET status = '결제 실패' WHERE id = ? AND status != '결제 완료'")
      .bind(order.id).run();
    return json(400, { message: data.message || '결제 승인에 실패했습니다.' });
  }

  const approvedAt = data.approvedAt || new Date().toISOString();
  await recordPayment(env, {
    order_no: orderId, payment_key: paymentKey, status: 'approved', amount: amount,
    method: data.method || '', order_name: order.product_name, approved_at: approvedAt
  });
  await env.DB.prepare("UPDATE orders SET status = '결제 완료' WHERE id = ?").bind(order.id).run();
  /* 수강·열람 권한 부여 — 내 강의실 로그인은 이 이메일 + 주문번호로 한다 */
  await addGrant(env, { email: order.buyer_email, product_id: order.product_id, order_no: orderId, source: 'toss' });
  return json(200, { ok: true, orderId: orderId, approvedAt: approvedAt });
}

export async function onRequest() {
  return json(405, { message: '허용되지 않는 요청입니다.' });
}
