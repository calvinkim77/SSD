-- 구매 권한 (수강·열람). 토스 승인(functions/api/toss/confirm.js) 또는 관리자 부여(functions/api/admin/grant.js)로만 생긴다.
-- 적용: Cloudflare D1 Console 에 붙여넣고 실행 (0001_init.sql 다음)
CREATE TABLE IF NOT EXISTS grants (
  id          TEXT PRIMARY KEY,
  email       TEXT NOT NULL,          -- 소문자로 저장
  product_id  TEXT NOT NULL,
  order_no    TEXT NOT NULL,          -- 로그인 시 이메일과 함께 확인하는 값
  source      TEXT NOT NULL,          -- 'toss' | 'admin'
  note        TEXT,
  revoked     INTEGER NOT NULL DEFAULT 0,  -- 환불 시 1
  created     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_grants_email ON grants(email);
CREATE UNIQUE INDEX IF NOT EXISTS idx_grants_order_product ON grants(order_no, product_id);
