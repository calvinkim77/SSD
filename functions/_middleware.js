/* ============================================================
   Cloudflare Pages 미들웨어 — 모든 요청(정적 파일 포함)에 먼저 실행된다.

   1) 비공개 경로 차단: 저장소 루트를 그대로 배포하므로, 사이트가 아닌 파일
      (전자책 원고 전체, 문서, 도구, DB 스키마, 설정)은 404 로 막는다.
   2) 보안 헤더 추가.
   ============================================================ */

const BLOCKED_PREFIXES = [
  '/content/',      // 전자책 원고 전체 (content/ebook-full.js) — 구매자 전용
  '/research/',     // 수급 원천 데이터 전체 — 사이트에는 사례 구간만 싣는다
  '/server/',       // Functions 공용 코드 (server/auth.js)
  '/docs/', '/tools/', '/migrations/', '/functions/',
  '/.github/', '/.claude/', '/.preview/', '/.git/'
];
const BLOCKED_FILES = new Set([
  '/CLAUDE.md', '/README.md', '/HANDOFF.md', '/_READ_ME_FIRST.txt', '/.gitignore', '/wrangler.toml'
]);

function isBlocked(pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch (err) { return true; }
  p = p.replace(/\/{2,}/g, '/');
  if (p.split('/').includes('..')) return true;
  return BLOCKED_FILES.has(p) || BLOCKED_PREFIXES.some((pre) => p === pre.slice(0, -1) || p.startsWith(pre));
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (isBlocked(url.pathname)) {
    return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  const res = await context.next();
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}
