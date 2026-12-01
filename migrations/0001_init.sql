-- 수급레이더 D1 스키마 (docs/tables-schema.json 과 동기화 — tools/check_site.py 가 검사)
-- 적용: Cloudflare 대시보드 → D1 → supply-radar-db → Console 에 이 파일 내용을 붙여넣고 실행
-- 모든 테이블: id = 서버 생성 UUID, created = 서버 시각(ISO). 클라이언트가 보낸 created 는 무시한다.

CREATE TABLE IF NOT EXISTS subscribers (
  id        TEXT PRIMARY KEY,
  email     TEXT NOT NULL UNIQUE,
  market    TEXT,
  interest  TEXT,
  source    TEXT,
  agree     INTEGER,
  created   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inquiries (
  id        TEXT PRIMARY KEY,
  name      TEXT NOT NULL,
  email     TEXT NOT NULL,
  category  TEXT,
  message   TEXT NOT NULL,
  status    TEXT,
  created   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id              TEXT PRIMARY KEY,
  order_no        TEXT NOT NULL UNIQUE,
  product_id      TEXT NOT NULL,
  product_name    TEXT,
  product_type    TEXT,
  amount          INTEGER NOT NULL,
  currency        TEXT,
  payment_region  TEXT,
  payment_method  TEXT,
  buyer_name      TEXT NOT NULL,
  buyer_email     TEXT NOT NULL,
  buyer_phone     TEXT,
  market_interest TEXT,
  memo            TEXT,
  status          TEXT,
  agree_terms     INTEGER NOT NULL,
  agree_privacy   INTEGER NOT NULL,
  agree_refund    INTEGER NOT NULL,
  created         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id              TEXT PRIMARY KEY,
  provider        TEXT,
  mode            TEXT,
  order_no        TEXT NOT NULL,
  payment_key     TEXT,
  status          TEXT,
  amount          INTEGER,
  currency        TEXT,
  method          TEXT,
  payment_region  TEXT,
  order_name      TEXT,
  failure_message TEXT,
  approved_at     TEXT,
  created         TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payments_order_no ON payments(order_no);
