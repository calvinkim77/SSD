/* GET /api/me → 로그인한 구매자의 이메일·보유 상품·열람 가능 콘텐츠 (미로그인 401) */
import { json, readSession, productsOf, accessOf } from '../../server/auth.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) return json(503, { message: '데이터베이스가 연결되지 않았습니다.' });
  const email = await readSession(env, request);
  if (!email) return json(401, { message: '로그인이 필요합니다.' });
  const products = await productsOf(env, email);
  return json(200, { email: email, products: products, access: accessOf(products) });
}
