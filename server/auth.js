/* ============================================================
   server/auth.js — Pages Functions 공용 인증·권한 도우미 (정적 배포에서는 _middleware 가 차단)

   · 세션: 서명 쿠키 sr_session = base64url(JSON{e: email, x: 만료 epoch초}) + '.' + base64url(HMAC-SHA256)
     비밀값 env.SESSION_SECRET (Cloudflare Secret). 서버에 세션 저장소가 없다 — 비밀번호도 없다.
   · 권한: D1 grants 테이블 (email, product_id, revoked=0)
   · 콘텐츠 → 이를 여는 상품 목록 (CONTENT_ACCESS). 상품 구성은 courses/pricing 페이지 문구와 같아야 한다.
   ============================================================ */

export const COOKIE = 'sr_session';
export const SESSION_DAYS = 30;

/* 콘텐츠 키 → 이 콘텐츠를 볼 수 있는 상품 */
export const CONTENT_ACCESS = {
  'ebook-full': ['ebook-full', 'course-basic', 'course-master', 'package-all'],
  'course-basic': ['course-basic', 'course-master', 'package-all']
};

/* 콘텐츠 키 → 정적 자산 경로 (사이트 직접 접근은 _middleware 가 404) */
export function contentPath(key, file) {
  if (key === 'ebook-full') return file === 'ebook-full.js' ? '/content/ebook-full.js' : null;
  if (key === 'course-basic') return /^[a-z0-9-]+\.json$/.test(file) ? '/content/course-basic/' + file : null;
  return null;
}

export function json(status, body, headers) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {})
  });
}

export const normEmail = (v) => String(v || '').trim().toLowerCase();
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function b64url(bytes) {
  let s = '';
  bytes.forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function makeSessionCookie(env, email, now) {
  const exp = Math.floor((now || Date.now()) / 1000) + SESSION_DAYS * 86400;
  const body = b64url(new TextEncoder().encode(JSON.stringify({ e: email, x: exp })));
  const sig = b64url(await hmac(env.SESSION_SECRET, body));
  return COOKIE + '=' + body + '.' + sig + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + SESSION_DAYS * 86400;
}

export function clearSessionCookie() {
  return COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
}

/** 요청의 세션 쿠키를 검증해 이메일을 돌려준다. 실패하면 null */
export async function readSession(env, request, now) {
  if (!env.SESSION_SECRET) return null;
  const raw = (request.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  if (!raw) return null;
  const [body, sig] = raw.slice(COOKIE.length + 1).split('.');
  if (!body || !sig) return null;
  try {
    const expect = await hmac(env.SESSION_SECRET, body);
    if (!sameBytes(expect, fromB64url(sig))) return null;
    const p = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    if (!p.e || !p.x || p.x < Math.floor((now || Date.now()) / 1000)) return null;
    return p.e;
  } catch (err) {
    return null;
  }
}

/** 이메일이 가진 상품 목록 (취소되지 않은 권한) */
export async function productsOf(env, email) {
  const res = await env.DB.prepare('SELECT DISTINCT product_id FROM grants WHERE email = ? AND revoked = 0').bind(email).all();
  return (res.results || []).map((r) => r.product_id);
}

/** 상품 목록 → 열람 가능한 콘텐츠 키 */
export function accessOf(products) {
  return Object.keys(CONTENT_ACCESS).filter((k) => CONTENT_ACCESS[k].some((p) => products.includes(p)));
}

export async function addGrant(env, g) {
  await env.DB.prepare(
    'INSERT OR IGNORE INTO grants (id, email, product_id, order_no, source, note, revoked, created) VALUES (?,?,?,?,?,?,0,?)'
  ).bind(crypto.randomUUID(), normEmail(g.email), g.product_id, g.order_no, g.source, g.note || '', new Date().toISOString()).run();
}
