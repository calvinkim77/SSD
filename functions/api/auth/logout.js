/* POST /api/auth/logout → 세션 쿠키 삭제 */
import { json, clearSessionCookie } from '../../../server/auth.js';

export async function onRequestPost() {
  return json(200, { ok: true }, { 'Set-Cookie': clearSessionCookie() });
}

export async function onRequest() {
  return json(405, { message: '허용되지 않는 요청입니다.' });
}
