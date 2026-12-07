#!/usr/bin/env node
/* ============================================================
   Cloudflare Pages Functions 테스트 — npm 없이 Node 22+ 만으로 실행
       node tools/test_functions.mjs
   - D1 은 Node 내장 SQLite(node:sqlite)로 흉내 낸다 (migrations/0001_init.sql 그대로 적용).
   - 토스·Yahoo 외부 호출은 globalThis.fetch 를 바꿔 가짜 응답을 준다.
   ============================================================ */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const tables = await load('functions/tables/[[path]].js');
const confirm = await load('functions/api/toss/confirm.js');
const yahoo = await load('functions/api/yahoo.js');
const middleware = await load('functions/_middleware.js');
const login = await load('functions/api/auth/login.js');
const logout = await load('functions/api/auth/logout.js');
const me = await load('functions/api/me.js');
const content = await load('functions/api/content/[[path]].js');
const admin = await load('functions/api/admin/grant.js');
const auth = await load('server/auth.js');

/* ---------- D1 흉내 ---------- */
function makeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(path.join(ROOT, 'migrations/0001_init.sql'), 'utf8'));
  db.exec(readFileSync(path.join(ROOT, 'migrations/0002_grants.sql'), 'utf8'));
  db.exec(readFileSync(path.join(ROOT, 'migrations/0003_access_log.sql'), 'utf8'));
  return {
    raw: db,
    prepare(sql) {
      let args = [];
      const stmt = {
        bind(...a) { args = a; return stmt; },
        async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
        async first() { return db.prepare(sql).get(...args) || null; },
        async all() { return { results: db.prepare(sql).all(...args) }; }
      };
      return stmt;
    }
  };
}

/* ---------- 실행 도우미 ---------- */
let failures = 0;
function check(cond, msg) {
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg);
  if (!cond) failures++;
}
function req(method, url, body) {
  return new Request('https://supply-radar.pages.dev' + url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
  });
}
async function call(mod, method, url, body, env, params) {
  const handler = mod['onRequest' + method[0] + method.slice(1).toLowerCase()] || mod.onRequest;
  const res = await handler({ request: req(method, url, body), env: env || {}, params: params || {}, next: async () => new Response('page') });
  let data = null;
  const text = await res.text();
  try { data = JSON.parse(text); } catch (err) { data = text; }
  return { status: res.status, data, headers: res.headers };
}
const T = (method, sub, body, env) =>
  call(tables, method, '/tables/' + sub, body, env, { path: sub.split('/') });

const order = (over) => Object.assign({
  order_no: 'SR-20261201-TEST', product_id: 'course-basic', product_name: '수급 레이더 입문 과정',
  product_type: 'course', amount: 149000, currency: 'KRW', payment_region: 'KR', payment_method: '카드',
  buyer_name: '홍길동', buyer_email: 'buyer@example.com', buyer_phone: '', market_interest: '둘 다',
  memo: '', status: '접수', agree_terms: true, agree_privacy: true, agree_refund: true,
  created: '1999-01-01T00:00:00Z', coupon: ''
}, over);

/* ---------- tables/* ---------- */
console.log('■ tables/* (폼·주문 저장)');
{
  const DB = makeD1();
  const env = { DB };
  let r = await T('POST', 'subscribers', { email: 'a@example.com', market: '국내', agree: true });
  check(r.status === 503, 'DB 미연결 시 503');

  r = await T('POST', 'subscribers', { email: 'a@example.com', market: '국내', agree: true, evil: 'x' }, env);
  check(r.status === 201 && r.data.id, '구독 저장 201 + id');
  r = await T('POST', 'subscribers', { email: 'a@example.com' }, env);
  check(r.status === 201, '중복 구독은 조용히 무시 (이메일 존재 여부 노출 안 함)');
  check(DB.raw.prepare('SELECT COUNT(*) n FROM subscribers').get().n === 1, '구독 1건만 저장');
  r = await T('POST', 'subscribers', { email: 'not-an-email' }, env);
  check(r.status === 400, '잘못된 이메일 400');
  r = await T('POST', 'subscribers', '{bad json', env);
  check(r.status === 400, '깨진 JSON 400');
  r = await T('GET', 'subscribers', undefined, env);
  check(r.status === 405, 'GET 목록 조회 차단 405 (개인정보)');
  r = await T('POST', 'secrets', { a: 1 }, env);
  check(r.status === 404, '없는 테이블 404');

  r = await T('POST', 'inquiries', { name: '홍길동', email: 'q@example.com', message: '문의합니다', status: '처리완료' }, env);
  check(r.status === 201, '문의 저장 201');
  check(DB.raw.prepare('SELECT status FROM inquiries').get().status === '접수', '문의 상태는 서버가 접수로 고정');

  r = await T('POST', 'orders', order(), env);
  check(r.status === 201, '정상 주문 201');
  const orderId = r.data.id;
  const row = DB.raw.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  check(row.created !== '1999-01-01T00:00:00Z', 'created 는 서버 시각으로 덮어씀');
  r = await T('POST', 'orders', order(), env);
  check(r.status === 409, '같은 주문번호 409');
  r = await T('POST', 'orders', order({ order_no: 'SR-2', amount: 1000 }), env);
  check(r.status === 400, '금액 조작(₩1,000) 거부 400');
  r = await T('POST', 'orders', order({ order_no: 'SR-3', amount: 134100, coupon: 'radar10' }), env);
  check(r.status === 201, '쿠폰 RADAR10 적용 금액 허용');
  r = await T('POST', 'orders', order({ order_no: 'SR-4', amount: 134100, coupon: 'FAKE' }), env);
  check(r.status === 400, '가짜 쿠폰 할인 거부');
  r = await T('POST', 'orders', order({ order_no: 'SR-5', product_id: 'free-stuff' }), env);
  check(r.status === 400, '없는 상품 거부');
  r = await T('POST', 'orders', order({ order_no: 'SR-5B', product_id: 'course-master', amount: 590000 }), env);
  check(r.status === 400, '준비 중 상품(마스터 클래스) 주문 거부');
  r = await T('POST', 'orders', order({ order_no: 'SR-6', agree_refund: false }), env);
  check(r.status === 400, '필수 약관 미동의 거부');
  r = await T('POST', 'orders', order({ order_no: 'SR-7', status: '결제 완료' }), env);
  check(r.status === 201 && DB.raw.prepare("SELECT status FROM orders WHERE order_no='SR-7'").get().status === '접수',
    '주문 생성 시 결제 완료 상태 주입 불가 (접수로 저장)');
  r = await T('POST', 'orders', order({ order_no: 'SR-8', currency: 'USD', amount: 108 }), env);
  check(r.status === 201, 'USD 주문 (환율 범위 내) 허용');

  r = await T('PATCH', 'orders/' + orderId, { status: '결제 대기(샌드박스)' }, env);
  check(r.status === 200, 'PATCH 샌드박스 상태 허용');
  r = await T('PATCH', 'orders/' + orderId, { status: '결제 완료' }, env);
  check(r.status === 403, 'PATCH 결제 완료 거부 403');
  r = await T('PATCH', 'orders/' + orderId, { status: '결제 실패', amount: 1 }, env);
  check(r.status === 400, 'PATCH 다른 필드 동시 변경 거부');
  r = await T('PATCH', 'orders/nope', { status: '결제 실패' }, env);
  check(r.status === 404, 'PATCH 없는 주문 404');

  r = await T('POST', 'payments', { order_no: 'SR-20261201-TEST', status: 'approved', amount: 149000 }, env);
  check(r.status === 403, '브라우저의 approved 결제 기록 거부 403');
  r = await T('POST', 'payments', { order_no: 'SR-20261201-TEST', status: 'sandbox', amount: 149000, approved_at: 'x' }, env);
  check(r.status === 201, 'sandbox 결제 기록 허용');
  check(DB.raw.prepare("SELECT approved_at FROM payments").get().approved_at === '', 'approved_at 은 비움');
}

/* ---------- /api/toss/confirm ---------- */
console.log('■ /api/toss/confirm (결제 승인)');
{
  const DB = makeD1();
  const env = { DB, TOSS_SECRET_KEY: 'test_sk_dummy' };
  await T('POST', 'orders', order(), env);
  const C = (body, e) => call(confirm, 'POST', '/api/toss/confirm', body, e || env);
  let tossCalls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    tossCalls.push({ url: String(url), init });
    const body = JSON.parse(init.body);
    if (body.paymentKey === 'pk_fail') {
      return new Response(JSON.stringify({ code: 'REJECT_CARD_PAYMENT', message: '한도 초과' }), { status: 400 });
    }
    return new Response(JSON.stringify({ status: 'DONE', method: '카드', approvedAt: '2026-12-01T10:00:00+09:00' }), { status: 200 });
  };

  let r = await C({ paymentKey: 'pk', orderId: 'SR-20261201-TEST', amount: 149000 }, { DB });
  check(r.status === 503, '시크릿 키 없으면 503');
  r = await C({ paymentKey: 'pk', orderId: 'NOPE', amount: 149000 });
  check(r.status === 404, '없는 주문 404');
  r = await C({ paymentKey: 'pk', orderId: 'SR-20261201-TEST', amount: 100 });
  check(r.status === 400 && tossCalls.length === 0, '금액 불일치는 토스 호출 전에 거부');
  r = await C({ paymentKey: 'pk', orderId: 'SR-20261201-TEST', amount: 149000 });
  check(r.status === 200 && r.data.ok, '정상 승인 200');
  const auth = tossCalls[0] && tossCalls[0].init.headers.Authorization;
  check(auth === 'Basic ' + Buffer.from('test_sk_dummy:').toString('base64'), '토스에 시크릿 키 Basic 인증');
  check(DB.raw.prepare("SELECT status FROM orders WHERE order_no='SR-20261201-TEST'").get().status === '결제 완료', '주문 결제 완료');
  check(DB.raw.prepare("SELECT COUNT(*) n FROM payments WHERE status='approved'").get().n === 1, 'approved 결제 기록 1건');
  r = await C({ paymentKey: 'pk', orderId: 'SR-20261201-TEST', amount: 149000 });
  check(r.status === 200 && r.data.already && tossCalls.length === 1, '중복 승인 요청은 토스 재호출 없이 성공');

  await T('POST', 'orders', order({ order_no: 'SR-FAIL' }), env);
  r = await C({ paymentKey: 'pk_fail', orderId: 'SR-FAIL', amount: 149000 });
  check(r.status === 400 && r.data.message === '한도 초과', '토스 거절 메시지 전달');
  check(DB.raw.prepare("SELECT status FROM orders WHERE order_no='SR-FAIL'").get().status === '결제 실패', '거절 시 주문 결제 실패');

  const paid = DB.raw.prepare("SELECT id FROM orders WHERE order_no='SR-20261201-TEST'").get().id;
  r = await T('PATCH', 'orders/' + paid, { status: '결제 실패' }, env);
  check(r.status === 404, '결제 완료된 주문은 브라우저가 되돌릴 수 없음');
  globalThis.fetch = realFetch;
}

/* ---------- /api/yahoo ---------- */
console.log('■ /api/yahoo (시세 프록시)');
{
  const realFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url) => { seen.push(String(url)); return new Response('{"ok":1}', { status: 200 }); };
  const Y = (target) => call(yahoo, 'GET', '/api/yahoo?url=' + encodeURIComponent(target));
  let r = await Y('https://query1.finance.yahoo.com/v8/finance/spark?symbols=005930.KS&range=1d&interval=1d');
  check(r.status === 200 && r.data.ok === 1, 'Yahoo spark 허용');
  r = await Y('https://query2.finance.yahoo.com/v8/finance/chart/NVDA?range=6mo');
  check(r.status === 200, 'Yahoo chart 허용');
  for (const bad of ['https://evil.example.com/v8/finance/spark', 'http://query1.finance.yahoo.com/v8/finance/spark',
    'https://query1.finance.yahoo.com/v1/user/secret', 'https://query1.finance.yahoo.com.evil.com/v8/finance/spark', 'not a url']) {
    r = await Y(bad);
    check(r.status === 400, '차단: ' + bad);
  }
  check(seen.length === 2, '차단된 요청은 외부로 나가지 않음');
  globalThis.fetch = realFetch;
}

/* ---------- 미들웨어 ---------- */
console.log('■ _middleware (비공개 경로 차단)');
{
  const M = (p) => call(middleware, 'GET', p);
  for (const p of ['/content/ebook-full.js', '/docs/BACKEND.md', '/tools/check_site.py', '/migrations/0001_init.sql',
    '/CLAUDE.md', '/.github/workflows/ci.yml', '/research/flows/000660.json', '/server/auth.js', '/content/course-basic/l02.json', '/%63ontent/ebook-full.js', '//content/ebook-full.js', '/functions/api/yahoo.js']) {
    const r = await M(p);
    check(r.status === 404, '차단: ' + p);
  }
  for (const p of ['/', '/index.html', '/js/ebook-content.js', '/css/style.css', '/contents.html']) {
    const r = await M(p);
    check(r.status === 200 && r.data === 'page', '통과: ' + p);
  }
  const r = await M('/index.html');
  check(r.headers.get('X-Content-Type-Options') === 'nosniff', '보안 헤더 추가');
}

/* ---------- 구매자 계정 · 권한 · 유료 콘텐츠 ---------- */
console.log('■ 구매자 로그인 · 권한 · 콘텐츠 제공');
{
  const DB = makeD1();
  const ASSETS = { async fetch(req) {
    const p = new URL(req.url).pathname;
    try { return new Response(readFileSync(path.join(ROOT, p))); } catch (e) { return new Response('nf', { status: 404 }); }
  } };
  const env = { DB, ASSETS, SESSION_SECRET: 'test-secret-0123456789abcdef', TOSS_SECRET_KEY: 'test_sk_dummy', ADMIN_KEY: 'admin-key-0123456789abcdef-XYZ' };
  const withCookie = (method, url, body, cookie, mod, params, extraHeaders) => {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, cookie ? { Cookie: cookie } : {}, extraHeaders || {});
    const request = new Request('https://supply-radar.pages.dev' + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const h = mod['onRequest' + method[0] + method.slice(1).toLowerCase()] || mod.onRequest;
    return h({ request, env, params: params || {} });
  };
  const cookieOf = (res) => (res.headers.get('Set-Cookie') || '').split(';')[0];

  // 1) 주문 → 토스 승인 → 권한 자동 부여
  await T('POST', 'orders', order({ order_no: 'SR-20261207-AAAA', product_id: 'course-basic', amount: 149000, buyer_email: 'Buyer@Example.com' }), env);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ status: 'DONE', approvedAt: '2026-12-07T10:00:00+09:00' }), { status: 200 });
  await call(confirm, 'POST', '/api/toss/confirm', { paymentKey: 'pk', orderId: 'SR-20261207-AAAA', amount: 149000 }, env);
  globalThis.fetch = realFetch;
  check(DB.raw.prepare("SELECT COUNT(*) n FROM grants WHERE email='buyer@example.com' AND product_id='course-basic'").get().n === 1, '토스 승인 시 권한 부여 (이메일 소문자)');

  // 2) 로그인
  let res = await withCookie('POST', '/api/auth/login', { email: 'buyer@example.com', order_no: 'SR-WRONG' }, null, login);
  check(res.status === 401, '틀린 주문번호 401');
  res = await withCookie('POST', '/api/auth/login', { email: 'BUYER@example.com ', order_no: 'sr-20261207-aaaa' }, null, login);
  const cookie = cookieOf(res);
  const loginBody = await res.json();
  check(res.status === 200 && cookie.startsWith('sr_session='), '이메일 대소문자·주문번호 소문자 허용, 쿠키 발급');
  check((res.headers.get('Set-Cookie') || '').includes('HttpOnly') && res.headers.get('Set-Cookie').includes('Secure'), '쿠키 HttpOnly · Secure');
  check(loginBody.access.includes('course-basic') && loginBody.access.includes('ebook-full'), '입문 과정 = 강의 + 전자책 열람');

  // 3) /api/me
  res = await withCookie('GET', '/api/me', undefined, cookie, me);
  check(res.status === 200 && (await res.json()).products.includes('course-basic'), '/api/me 보유 상품');
  res = await withCookie('GET', '/api/me', undefined, null, me);
  check(res.status === 401, '쿠키 없으면 401');
  const forged = cookie.replace(/\.[^.]+$/, '.AAAA');
  res = await withCookie('GET', '/api/me', undefined, forged, me);
  check(res.status === 401, '서명 위조 쿠키 401');
  const tampered = 'sr_session=' + btoa(JSON.stringify({ e: 'evil@x.com', x: 9999999999 })).replace(/=+$/, '') + '.' + cookie.split('.')[1];
  res = await withCookie('GET', '/api/me', undefined, tampered, me);
  check(res.status === 401, '다른 이메일로 바꾼 쿠키 401');
  const old = (await auth.makeSessionCookie(env, 'buyer@example.com', Date.now() - 40 * 86400 * 1000)).split(';')[0];
  res = await withCookie('GET', '/api/me', undefined, old, me);
  check(res.status === 401, '만료 쿠키 401');

  // 4) 유료 콘텐츠
  const C = (key, file, ck) => withCookie('GET', '/api/content/' + key + '/' + file, undefined, ck, content, { path: [key, file] });
  res = await C('ebook-full', 'ebook-full.js', cookie);
  check(res.status === 200 && (await res.text()).includes('window.SR.ebook'), '전자책 전체 원고 제공 (입문 과정 포함 혜택)');
  res = await C('course-basic', 'l02.json', cookie);
  check(res.status === 200 && (await res.json()).lesson === 2, '강의 2강 제공');
  res = await C('course-basic', 'l02.json', null);
  check(res.status === 401, '미로그인 콘텐츠 401');
  res = await C('course-basic', '..%2Fsecret.json', cookie);
  check(res.status === 404, '경로 조작 거부');
  res = await C('research', 'flows.json', cookie);
  check(res.status === 404, '목록에 없는 콘텐츠 키 404');

  // 5) 관리자 부여 · 취소
  const A = (body, key) => withCookie('POST', '/api/admin/grant', body, null, admin, {}, key ? { Authorization: 'Bearer ' + key } : {});
  res = await A({ action: 'grant', email: 'bank@example.com', product_id: 'ebook-full', order_no: 'BANK-0001' });
  check(res.status === 401, '관리자 키 없으면 401');
  res = await A({ action: 'grant', email: 'bank@example.com', product_id: 'ebook-full', order_no: 'BANK-0001' }, 'wrong-key-0123456789abcdef-XYZ');
  check(res.status === 401, '틀린 관리자 키 401');
  res = await A({ action: 'grant', email: 'bank@example.com', product_id: 'ebook-full', order_no: 'BANK-0001' }, env.ADMIN_KEY);
  check(res.status === 200, '무통장 입금 수동 부여');
  res = await withCookie('POST', '/api/auth/login', { email: 'bank@example.com', order_no: 'BANK-0001' }, null, login);
  const bankCookie = cookieOf(res);
  res = await C('course-basic', 'l02.json', bankCookie);
  check(res.status === 403, '전자책 구매자는 강의 403');
  res = await C('ebook-full', 'ebook-full.js', bankCookie);
  check(res.status === 200, '전자책 구매자는 원고 200');
  await C('ebook-full', 'ebook-full.js', bankCookie);
  res = await A({ action: 'list', email: 'bank@example.com' }, env.ADMIN_KEY);
  const listed = await res.json();
  check(listed.access && listed.access.length === 1 && listed.access[0].content_key === 'ebook-full' && listed.access[0].first_at,
    '최초 열람 기록 1건만 남음 (환불 요건 확인용)');
  res = await A({ action: 'revoke', email: 'bank@example.com', product_id: 'ebook-full', order_no: 'BANK-0001' }, env.ADMIN_KEY);
  check(res.status === 200, '환불 시 권한 취소');
  res = await C('ebook-full', 'ebook-full.js', bankCookie);
  check(res.status === 403, '취소 후 원고 403 (쿠키가 남아 있어도)');

  // 6) 로그아웃
  res = await withCookie('POST', '/api/auth/logout', {}, cookie, logout);
  check((res.headers.get('Set-Cookie') || '').includes('Max-Age=0'), '로그아웃 쿠키 삭제');
}

console.log(failures ? `\n✗ Functions 테스트 실패 ${failures}건` : '\n✓ Functions 테스트 통과');
process.exit(failures ? 1 : 0);
