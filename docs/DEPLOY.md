# Cloudflare Pages 배포 가이드

빌드 없음, npm 없음. GitHub 저장소를 Cloudflare Pages 에 연결하면 **push 할 때마다 자동 배포**된다.
`functions/` 폴더(폼 저장·결제 승인·시세 프록시·비공개 파일 차단)는 Cloudflare 가 알아서 함께 배포한다.

소요 시간 약 10분. 비용: 무료 플랜으로 충분 (Functions 하루 10만 요청, D1 5GB).

---

## 1. Pages 프로젝트 만들기 (GitHub 연결)

1. <https://dash.cloudflare.com> 로그인 → 왼쪽 **Workers & Pages** → **Create** → **Pages** 탭 → **Connect to Git**
2. GitHub 계정 연결 → 저장소 **calvinkim77/SSD** 선택
3. 설정:
   | 항목 | 값 |
   |---|---|
   | Project name | `supply-radar` → 주소가 `https://supply-radar.pages.dev` 가 된다 |
   | Production branch | `main` |
   | Framework preset | **None** |
   | Build command | (비워둠) |
   | Build output directory | `/` |
4. **Save and Deploy**

> 이름이 이미 쓰이고 있으면 Cloudflare 가 다른 주소를 준다. 그때는
> `python3 tools/set_domain.py https://받은주소.pages.dev` 를 실행해 커밋한다.

`main` 이 아닌 브랜치에 push 하면 **미리보기 주소**(`https://브랜치명.supply-radar.pages.dev`)가 따로 생긴다.
작업 브랜치를 main 에 합치기 전에 여기서 먼저 확인할 수 있다.

## 2. D1 데이터베이스 만들기

1. **Workers & Pages** → **D1 SQL Database** → **Create** → 이름 `supply-radar-db`
2. 만든 DB → **Console** 탭 → 아래 세 파일을 **순서대로** 하나씩 붙여넣고 **Execute**
   1. [`migrations/0001_init.sql`](../migrations/0001_init.sql) — 구독·문의·주문·결제
   2. [`migrations/0002_grants.sql`](../migrations/0002_grants.sql) — 구매자 열람 권한
   3. [`migrations/0003_access_log.sql`](../migrations/0003_access_log.sql) — 유료 본문 최초 열람 기록 (환불 판단용)
3. **Tables** 탭에 `subscribers`, `inquiries`, `orders`, `payments`, `grants`, `access_log` 6개가 보이면 완료

## 2-1. 비밀값 2개 (구매자 로그인 · 관리자)

Pages 프로젝트 → **Settings** → **Variables and Secrets** → **Add** → Type **Secret** (Production·Preview 둘 다)

| 이름 | 값 | 용도 |
|---|---|---|
| `SESSION_SECRET` | 무작위 32자 이상 | 내 강의실 로그인 쿠키 서명. 바꾸면 모두 로그아웃된다 |
| `ADMIN_KEY` | 무작위 24자 이상 (다른 값) | 무통장 입금 수동 부여·환불 회수 (`/api/admin/grant`) |

무작위 값은 터미널에서 `python3 -c "import secrets; print(secrets.token_urlsafe(36))"` 로 만든다.
⚠ 두 값은 채팅·저장소·`js/config.js` 어디에도 적지 않는다. 대시보드에만 넣는다.

## 3. 프로젝트에 DB 연결 (바인딩)

1. Pages 프로젝트 `supply-radar` → **Settings** → **Bindings** → **Add** → **D1 database**
2. Variable name: **`DB`** (대문자, 정확히) / D1 database: `supply-radar-db`
3. Production 과 Preview 둘 다 추가
4. **Deployments** → 최신 배포 **⋯ → Retry deployment** (바인딩은 다음 배포부터 적용)

## 4. 확인

| 확인 | 방법 | 정상 |
|---|---|---|
| 사이트 | `https://supply-radar.pages.dev` | 홈 화면 |
| 구독 폼 | 홈 하단에서 이메일 구독 | "구독 신청이 접수되었습니다" → D1 `subscribers` 에 1행 |
| 원고 차단 | `https://supply-radar.pages.dev/content/ebook-full.js` | 404 |
| 문서 차단 | `https://supply-radar.pages.dev/docs/BACKEND.md` | 404 |
| 개인정보 차단 | `https://supply-radar.pages.dev/tables/subscribers` | 405 |
| 시세 | 레이더 화면 배지 | 잠시 후 "LIVE" (Yahoo 가 막히면 "샘플" — 정상 폴백) |
| 강의 원본 차단 | `https://supply-radar.pages.dev/content/course-basic/l02.json` | 404 |
| 유료 강의 잠금 | `course.html?c=course-basic&l=2` (로그인 전) | "로그인이 필요한 강의입니다" |
| 무료 강의 | `course.html?c=course-basic&l=1` | 1강 본문·차트·퀴즈 |

## 4-1. 관리자 작업 (무통장 입금 · 환불)

```bash
# 권한 부여 (입금 확인 후) — 구매자는 이 이메일 + 주문번호로 내 강의실에 로그인한다
curl -X POST https://supply-radar.pages.dev/api/admin/grant -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"action":"grant","email":"buyer@example.com","product_id":"course-basic","order_no":"BANK-0001"}'
```

```bash
# 환불 요청 시: 보유 권한 + 유료 본문 최초 열람 기록(access) 확인
curl -X POST https://supply-radar.pages.dev/api/admin/grant -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" -d '{"action":"list","email":"buyer@example.com"}'
```

```bash
# 환불 확정 후 권한 회수 (토스 결제 취소는 토스페이먼츠 상점관리자에서)
curl -X POST https://supply-radar.pages.dev/api/admin/grant -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"action":"revoke","email":"buyer@example.com","product_id":"course-basic","order_no":"SR-..."}'
```

`access` 가 비어 있으면 유료 본문을 연 적이 없다 → 7일 이내면 전액 환불 대상 (pricing.html#refund).

## 4-2. 판매 개시 전 체크리스트

1. **저장소 private 전환 (필수)** — 저장소가 public 이면 GitHub 에서 `content/` 의 유료 원고·강의를 누구나 볼 수 있다.
   GitHub → Settings → Danger Zone → Change visibility. Cloudflare 연결은 private 저장소도 그대로 동작한다.
2. 사업자등록 · 통신판매업 신고 → `js/config.js` 의 `business` 채우기 (푸터에 자동 표시)
3. 토스페이먼츠 계약 → 5장
4. `python3 tools/check_site.py --release` 통과 (사업자 정보·PG 설정이 비어 있으면 실패)
5. 이용약관·환불 정책(support.html#terms, pricing.html#refund) 법률 검토.
   주식 교육 콘텐츠는 특정 종목 추천·매매 신호 제공으로 보이면 유사투자자문업 신고 대상이 될 수 있으니 함께 확인한다.

## 5. (나중에) 토스페이먼츠 실결제

1. 토스페이먼츠 가입·계약 → 개발자센터에서 **클라이언트 키**(`test_ck_…`)와 **시크릿 키**(`test_sk_…`)
2. Pages 프로젝트 → **Settings** → **Variables and Secrets** → **Add** → Type **Secret**
   이름 `TOSS_SECRET_KEY`, 값 = 시크릿 키 → 저장 후 재배포
   ⚠ 시크릿 키는 절대 `js/config.js` 나 저장소에 넣지 않는다.
3. `js/config.js` 에서 `pg.provider: 'toss'`, `pg.tossClientKey: 'test_ck_…'` (클라이언트 키는 공개돼도 됨)
4. 테스트 키로 결제 → D1 `orders.status` 가 `결제 완료`, `payments` 에 `approved` 1행 확인 → 라이브 키로 교체

승인 흐름: 결제창 → `checkout.html?payment=success&paymentKey…` 복귀 → `POST /api/toss/confirm`
→ 서버가 D1 주문 금액과 대조 → 토스 승인 API → 성공 시에만 `결제 완료` 기록.

## 6. (선택) 운영 보강

- **봇·스팸 방지**: Cloudflare 대시보드 → Security → WAF → Rate limiting rule
  (예: `/tables/*` POST 를 IP 당 1분 10회로 제한)
- **커스텀 도메인**: Pages 프로젝트 → Custom domains → 도메인 추가 후
  `python3 tools/set_domain.py https://새도메인` 실행·커밋

## 구조 요약

```
요청 ─▶ functions/_middleware.js   비공개 경로 404 + 보안 헤더
         ├─ /tables/*            ▶ functions/tables/[[path]].js     D1 저장 (GET 차단, 금액 재계산)
         ├─ /api/toss/confirm    ▶ functions/api/toss/confirm.js    토스 승인 (TOSS_SECRET_KEY)
         ├─ /api/yahoo?url=…     ▶ functions/api/yahoo.js           Yahoo 시세 전용 프록시 (30초 캐시)
         ├─ /api/auth/login|logout, /api/me ▶ 결제 이메일+주문번호 로그인 (SESSION_SECRET 서명 쿠키)
         ├─ /api/content/{키}/{파일} ▶ 권한 확인 후 content/ 원본 제공 + 최초 열람 기록
         ├─ /api/admin/grant     ▶ 수동 부여·회수·조회 (ADMIN_KEY)
         └─ 그 외                ▶ 정적 파일 (HTML/CSS/JS)
```
