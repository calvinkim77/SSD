/* ============================================================
   Cloudflare Pages Function — GET /api/yahoo?url={인코딩된 Yahoo URL}
   js/live.js 의 자체 프록시 (config.live.proxyUrl). 공개 CORS 프록시(allorigins 등) 대신 쓴다.
   실패하면 live.js 가 기존 공개 프록시 → 내장 샘플 순으로 폴백한다.

   오픈 프록시 악용을 막기 위해 Yahoo Finance 시세 경로만 허용한다.
   Cloudflare 엣지 캐시 30초 — 같은 요청이 몰려도 Yahoo 에는 한 번만 간다.
   ============================================================ */

const ALLOWED_HOSTS = new Set(['query1.finance.yahoo.com', 'query2.finance.yahoo.com']);
const ALLOWED_PATH = /^\/v8\/finance\/(spark|chart)(\/[A-Za-z0-9.^=\-]+)?$/;

export async function onRequestGet(context) {
  const raw = new URL(context.request.url).searchParams.get('url') || '';
  let target;
  try { target = new URL(raw); } catch (err) { target = null; }

  if (!target || target.protocol !== 'https:' || !ALLOWED_HOSTS.has(target.hostname) ||
      !ALLOWED_PATH.test(target.pathname)) {
    return new Response('허용되지 않는 URL', { status: 400 });
  }

  const upstream = await fetch(target.toString(), {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; supply-radar)' },
    cf: { cacheTtl: 30, cacheEverything: true }
  });
  const body = await upstream.text();
  return new Response(body, {
    status: upstream.status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=30'
    }
  });
}
