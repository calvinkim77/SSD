/* GET /api/content/{콘텐츠키}/{파일} — 권한 확인 후 유료 콘텐츠 제공
   예) /api/content/ebook-full/ebook-full.js   /api/content/course-basic/l02.json
   원본은 /content/ 아래 정적 파일이며 사이트에서 직접 열면 _middleware 가 404 로 막는다.
   env.ASSETS.fetch 는 Functions 를 거치지 않고 정적 자산을 읽는다. */
import { json, readSession, productsOf, CONTENT_ACCESS, contentPath } from '../../../server/auth.js';

export async function onRequestGet(context) {
  const { request, env, params } = context;
  const parts = [].concat(params.path || []);
  if (parts.length !== 2 || !CONTENT_ACCESS[parts[0]]) return json(404, { message: '없는 콘텐츠입니다.' });
  const path = contentPath(parts[0], parts[1]);
  if (!path) return json(404, { message: '없는 콘텐츠입니다.' });
  if (!env.DB) return json(503, { message: '데이터베이스가 연결되지 않았습니다.' });

  const email = await readSession(env, request);
  if (!email) return json(401, { message: '로그인이 필요합니다.' });
  const products = await productsOf(env, email);
  if (!CONTENT_ACCESS[parts[0]].some((p) => products.includes(p))) {
    return json(403, { message: '이 콘텐츠를 열람할 권한이 없습니다.' });
  }
  const asset = await env.ASSETS.fetch(new Request(new URL(path, request.url).toString()));
  if (!asset.ok) return json(404, { message: '콘텐츠 파일을 찾을 수 없습니다.' });
  /* 최초 열람 기록 (환불 요건 확인용, migrations/0003). 기록 실패가 열람을 막지는 않는다. */
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO access_log (email, content_key, file, first_at) VALUES (?, ?, ?, ?)')
      .bind(email, parts[0], parts[1], new Date().toISOString()).run();
  } catch (e) { /* 테이블 미생성 등 — 열람은 계속 */ }
  const type = path.endsWith('.js') ? 'application/javascript; charset=utf-8' : 'application/json; charset=utf-8';
  return new Response(asset.body, {
    status: 200,
    headers: { 'Content-Type': type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  });
}

export async function onRequest() {
  return json(405, { message: '허용되지 않는 요청입니다.' });
}
