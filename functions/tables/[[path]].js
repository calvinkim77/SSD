/* ============================================================
   Cloudflare Pages Function — tables/*  (Genspark 테이블 API 대체)
   프론트(js/site.js, js/checkout.js, js/pg.js)가 호출하는 경로를 그대로 받아 D1 에 저장한다.

   POST  tables/subscribers | inquiries | orders | payments   → 201 { id }
   PATCH tables/orders/{id}  { status }                        → 200 { id, status }
   그 외 메서드(GET 포함)                                       → 405  (개인정보 목록 노출 방지)

   보안 원칙 (docs/BACKEND.md 2장)
   - 필드는 화이트리스트만 저장, created 는 서버 시각.
   - 주문 금액은 서버가 상품 가격·쿠폰으로 다시 계산해 다르면 거부.
   - '결제 완료' 상태와 approved 결제 기록은 브라우저가 쓸 수 없다.
     오직 functions/api/toss/confirm.js 가 토스 승인 성공 후에 기록한다.

   바인딩: D1 데이터베이스를 변수명 DB 로 연결 (docs/DEPLOY.md)
   ============================================================ */

/* 서버측 가격표 — js/products.js 와 같아야 한다 (tools/check_site.py 가 검사) */
const CATALOG = {
  'ebook-full': { price: 59000, type: 'ebook' },
  'ebook-supply-101': { price: 29000, type: 'ebook' },
  'ebook-supply-pro': { price: 49000, type: 'ebook' },
  'course-basic': { price: 149000, type: 'course' },
  'course-master': { price: 590000, type: 'course' },
  'package-all': { price: 790000, type: 'package' },
  'report-monthly': { price: 39000, type: 'membership' }
};

/* 쿠폰 — js/checkout.js computeTotals() 와 같은 규칙 */
function couponOff(code, price) {
  const c = String(code || '').trim().toUpperCase();
  if (c === 'RADAR10') return Math.round(price * 0.1);
  if (c === 'KRW5000' && price > 5000) return 5000;
  return 0;
}

const TABLES = {
  subscribers: {
    fields: ['email', 'market', 'interest', 'source', 'agree'],
    required: ['email']
  },
  inquiries: {
    fields: ['name', 'email', 'category', 'message', 'status'],
    required: ['name', 'email', 'message']
  },
  orders: {
    fields: ['order_no', 'product_id', 'product_name', 'product_type', 'amount', 'currency',
      'payment_region', 'payment_method', 'buyer_name', 'buyer_email', 'buyer_phone',
      'market_interest', 'memo', 'status', 'agree_terms', 'agree_privacy', 'agree_refund'],
    required: ['order_no', 'product_id', 'amount', 'buyer_name', 'buyer_email',
      'agree_terms', 'agree_privacy', 'agree_refund']
  },
  payments: {
    fields: ['provider', 'mode', 'order_no', 'payment_key', 'status', 'amount', 'currency',
      'method', 'payment_region', 'order_name', 'failure_message', 'approved_at'],
    required: ['order_no']
  }
};

const BOOL_FIELDS = new Set(['agree', 'agree_terms', 'agree_privacy', 'agree_refund']);
const INT_FIELDS = new Set(['amount']);
const LONG_FIELDS = new Set(['message', 'memo']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* 브라우저가 설정할 수 있는 주문 상태 */
const CLIENT_ORDER_STATUS = new Set(['접수', '결제 대기', '결제 대기(샌드박스)', '결제 실패']);
const CLIENT_PAYMENT_STATUS = new Set(['sandbox', 'requested', 'failed']);

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function clean(table, input) {
  const spec = TABLES[table];
  const row = {};
  for (const f of spec.fields) {
    let v = input[f];
    if (v === undefined || v === null) continue;
    if (BOOL_FIELDS.has(f)) v = v === true || v === 'true' || v === 1 ? 1 : 0;
    else if (INT_FIELDS.has(f)) {
      v = Number(v);
      if (!Number.isFinite(v)) return { error: f + ' 값이 숫자가 아닙니다.' };
      v = Math.round(v);
    } else {
      v = String(v).slice(0, LONG_FIELDS.has(f) ? 5000 : 300);
    }
    row[f] = v;
  }
  for (const f of spec.required) {
    if (row[f] === undefined || row[f] === '') return { error: f + ' 이(가) 필요합니다.' };
  }
  for (const f of ['email', 'buyer_email']) {
    if (row[f] !== undefined && !EMAIL_RE.test(row[f])) return { error: '이메일 형식이 올바르지 않습니다.' };
  }
  return { row: row };
}

/* 주문 금액 검증: KRW 는 정확히, USD 는 환율 변동을 감안해 ±25% */
function validateOrder(row, input) {
  const p = CATALOG[row.product_id];
  if (!p) return '알 수 없는 상품입니다.';
  if (row.agree_terms !== 1 || row.agree_privacy !== 1 || row.agree_refund !== 1) {
    return '필수 약관 동의가 필요합니다.';
  }
  const expected = p.price - couponOff(input.coupon, p.price);
  if (row.currency === 'USD') {
    const krwEquivalent = row.amount * 1385;
    if (Math.abs(krwEquivalent - expected) / expected > 0.25) return '결제 금액이 상품 가격과 맞지 않습니다.';
  } else {
    row.currency = 'KRW';
    if (row.amount !== expected) return '결제 금액이 상품 가격과 맞지 않습니다.';
  }
  row.product_type = p.type;
  if (!CLIENT_ORDER_STATUS.has(row.status)) row.status = '접수';
  return '';
}

async function insert(env, table, row) {
  const id = crypto.randomUUID();
  const data = Object.assign({ id: id }, row, { created: new Date().toISOString() });
  const cols = Object.keys(data);
  const sql = (table === 'subscribers' ? 'INSERT OR IGNORE' : 'INSERT') + ' INTO ' + table +
    ' (' + cols.join(', ') + ') VALUES (' + cols.map(() => '?').join(', ') + ')';
  await env.DB.prepare(sql).bind(...cols.map((c) => data[c])).run();
  return id;
}

async function readBody(request) {
  const text = await request.text();
  if (text.length > 20000) return null;
  try {
    const data = JSON.parse(text);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch (err) {
    return null;
  }
}

export async function onRequestPost(context) {
  const { request, env, params } = context;
  const path = [].concat(params.path || []);
  const table = path[0];
  if (path.length !== 1 || !TABLES[table]) return json(404, { message: '없는 테이블입니다.' });
  if (!env.DB) return json(503, { message: '데이터베이스가 연결되지 않았습니다.' });

  const input = await readBody(request);
  if (!input) return json(400, { message: '요청 본문이 올바르지 않습니다.' });

  const { row, error } = clean(table, input);
  if (error) return json(400, { message: error });

  if (table === 'orders') {
    const msg = validateOrder(row, input);
    if (msg) return json(400, { message: msg });
  }
  if (table === 'inquiries') row.status = '접수';
  if (table === 'payments') {
    if (!CLIENT_PAYMENT_STATUS.has(row.status)) {
      return json(403, { message: '승인 기록은 서버만 남길 수 있습니다.' });
    }
    row.approved_at = '';
  }

  try {
    const id = await insert(env, table, row);
    return json(201, { id: id });
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) return json(409, { message: '이미 존재하는 주문번호입니다.' });
    return json(500, { message: '저장에 실패했습니다.' });
  }
}

export async function onRequestPatch(context) {
  const { request, env, params } = context;
  const path = [].concat(params.path || []);
  if (path.length !== 2 || path[0] !== 'orders') return json(405, { message: '허용되지 않는 요청입니다.' });
  if (!env.DB) return json(503, { message: '데이터베이스가 연결되지 않았습니다.' });

  const input = await readBody(request);
  if (!input || Object.keys(input).join() !== 'status') {
    return json(400, { message: 'status 만 변경할 수 있습니다.' });
  }
  if (!CLIENT_ORDER_STATUS.has(input.status)) {
    return json(403, { message: '이 상태는 서버만 변경할 수 있습니다.' });
  }
  const res = await env.DB.prepare(
    "UPDATE orders SET status = ? WHERE id = ? AND status != '결제 완료'"
  ).bind(input.status, path[1]).run();
  if (!res.meta || !res.meta.changes) return json(404, { message: '변경할 수 있는 주문이 없습니다.' });
  return json(200, { id: path[1], status: input.status });
}

export async function onRequest() {
  return json(405, { message: '허용되지 않는 요청입니다.' });
}
