# 백엔드 요구사항 (구멍 A · B · PG)

이 사이트는 정적 사이트지만, 아래 4가지는 **브라우저만으로는 안전하게 할 수 없어** 서버가 필요하다.
**호스팅: Cloudflare Pages + Functions + D1 로 결정·구현 완료** (`functions/`, `migrations/`). 배포 절차는 [`DEPLOY.md`](DEPLOY.md).
필드 정의는 [`tables-schema.json`](tables-schema.json). 함수 테스트: `node tools/test_functions.mjs`.

## 1. 현재 프론트가 호출하는 엔드포인트

| 메서드 | 경로 (상대) | 호출 위치 | 필요한 응답 |
|---|---|---|---|
| POST | `tables/subscribers` | `js/site.js` 구독 폼 | 2xx |
| POST | `tables/inquiries` | `js/site.js` 문의 폼 | 2xx |
| POST | `tables/orders` | `js/checkout.js` `saveOrder()` | 2xx + `{ "id": "..." }` |
| PATCH | `tables/orders/{id}` | `js/pg.js` `updateOrder()` | 2xx |
| POST | `tables/payments` | `js/pg.js` `recordPayment()` | 2xx |
| POST | `config.pg.tossConfirmUrl` | `js/pg.js` `handleReturn()` | 2xx / 4xx `{ message }` |
| POST | `config.pg.stripeCheckoutUrl` | `js/pg.js` `requestPayment()` | `{ "url": "..." }` |

원래 Genspark 호스팅의 테이블 API(`tables/*`)를 전제로 작성됐다. Genspark를 떠나면 이 경로를 그대로 받는 서버를 두거나, 경로를 바꿔야 한다.

## 2. 서버가 반드시 지켜야 할 것 (보안) — ✅ 1·2·3·4·5 구현, 6 은 WAF 설정

1. **GET 차단.** `tables/*` 에 익명 GET(목록 조회)을 허용하면 구독자·주문자 이메일/전화번호가 그대로 노출된다. 쓰기 전용으로 둔다.
2. **주문 상태는 서버만 바꾼다.** 지금은 브라우저가 `PATCH tables/orders/{id} {status:"결제 완료"}` 를 보낸다.
   id만 알면 누구나 주문을 결제완료로 바꿀 수 있으므로, 운영 전 서버는 `status` 변경을 거부하고
   PG 승인(토스 confirm 성공, Stripe webhook) 시에만 스스로 `결제 완료` 로 바꿔야 한다.
3. **금액 재계산.** `amount` 는 클라이언트 값이다. 서버가 `product_id` 와 쿠폰으로 다시 계산해 PG 승인 금액과 비교한다.
4. **쿠폰 검증 서버화.** `RADAR10`, `KRW5000` 이 `js/checkout.js` 에 하드코딩되어 있다.
5. **`created` 는 서버 시각으로 덮어쓴다.**
6. **레이트리밋 + 봇 방지**(구독·문의 폼).

## 3. 전자책 보호 (구멍 B)

- `read.html` 은 이제 1–2장만 렌더하고 3–8장은 목차·잠금 화면만 보여준다 (`js/reader.js` 의 `PREVIEW_CHAPTERS`).
- ✅ 원고 분리 완료: 전체 원고는 `content/ebook-full.js`(배포 시 `_middleware.js` 가 404),
  공개 파일 `js/ebook-content.js` 는 1–2장 본문 + 3–8장 목차만 담은 **생성 파일**(`tools/build_ebook_preview.py`).
- ⚠ 남은 일: 저장소가 public 이면 GitHub 에서 원고가 보인다 → private 전환. 이미 공개된 git 이력에도 남아 있다.
- 구매자 열람: 지금은 이메일(PDF) 전달 전제. 사이트 안에서 열람시키려면 로그인 + 결제 확인 후 3–8장을 응답하는 함수가 추가로 필요.

## 4. 호스팅 후보 비교 (→ A 선택)

| 안 | 정적 호스팅 | tables/* | PG 승인 | 비고 |
|---|---|---|---|---|
| A. Cloudflare Pages + Functions + D1 | ✅ 무료 | Functions 로 구현 | Functions 로 구현 | Yahoo 프록시(`config.live.proxyUrl`)도 같은 곳에서 해결. 추천 |
| B. GitHub Pages + 외부 폼 서비스 | ✅ 무료 | 폼만 외부 서비스로 | 별도 서버 필요 | 가장 단순하지만 주문/결제는 해결 안 됨 |
| C. Genspark 유지 | ✅ | 기존 테이블 API | 별도 서버 필요 | 스키마만 Genspark 에 등록하면 폼은 바로 동작 |
