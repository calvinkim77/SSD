-- 유료 콘텐츠 최초 열람 기록 — 청약철회(환불) 요건 확인용 (pricing.html#refund, support.html#terms 제6조)
-- (email, content_key, file) 마다 처음 연 시각 한 줄만 남긴다. 보존 5년 (전자상거래법 청약철회 기록).
CREATE TABLE IF NOT EXISTS access_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  content_key TEXT NOT NULL,
  file TEXT NOT NULL,
  first_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_access_first ON access_log (email, content_key, file);
