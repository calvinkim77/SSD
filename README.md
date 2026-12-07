# 수급레이더 (Supply Radar) — 프로젝트 인수인계 문서

> 국내·해외 주식 수급(기관/외국인/프로그램)을 읽는 법을 가르치는 **교육 콘텐츠 판매 사이트**.
> 순수 정적 사이트 (HTML + CSS + Vanilla JS, **빌드 없음, 프레임워크 없음, npm 없음**).

- **현재 공개 URL**: `https://supply-radar.pages.dev/` (Cloudflare Pages — 실제 주소는 프로젝트 생성 후 확정, `tools/set_domain.py` 로 변경)
- **기준 데이터 일자**: `2026-11-28` (`js/market.js` 의 `AS_OF`)
- **버전 표기**: `js/config.js` → `version: '3.0.0'`
- **언어/톤**: 한국어 UI, 다크 파이낸스 터미널 테마

---

## 1. 30초 요약

| 항목 | 내용 |
|---|---|
| 성격 | 교육(강의·전자책) + 도구(수급 스크리너·종목 분석) 판매 사이트 |
| 페이지 수 | 13개 HTML + 인수인계용 2개(`handoff.html`, `bundle.html`) |
| 스타일 | `css/style.css` (디자인 시스템 1개) + 페이지 전용 |
| 스크립트 | `js/*.js` 14개, IIFE + `window.SR` 네임스페이스 (`config`·`products`·`ebook-content` 는 데이터 파일) |
| 외부 의존 | Chart.js 4.4.1, Font Awesome 6.4.0, Google Fonts(Sora/JetBrains Mono), Pretendard CDN |
| 데이터 | 내장 샘플 105종목 (`js/market.js`) + Yahoo Finance 실시간 시세 (프록시 경유) |
| 백엔드 | **없음.** 결제/폼 저장은 상대경로 `tables/*` REST 호출에 의존 (스키마: `docs/tables-schema.json`, 서버 요구사항: `docs/BACKEND.md`) |
| 인증 | **없음.** 로그인·회원·마이페이지 미구현 |
| 법적 문구 | 모든 페이지 푸터에 투자자문 아님 / 원금손실 고지 포함 |

---

## 2. 디렉터리 구조

```
/
├─ index.html            랜딩 (히어로·4단계·레이더 프리뷰·상품·커리큘럼·결제·후기·FAQ·구독)
├─ basics.html           기초 강의 7강 (양봉·음봉, 이동평균선, 추세선, 거래량, 보조지표, 국장·미국장 실제 사례, 연습문제)
├─ radar.html            수급 스크리너 (105종목 필터·정렬·검색·관심종목·차트 3종)
├─ stock.html            종목 상세 (캔들차트·지표·밸류에이션·동종 순위·판정 근거)
├─ patterns.html         매집 패턴 사전 (교육 콘텐츠)
├─ ai-semis.html         AI 반도체 밸류체인 (교육 콘텐츠)
├─ lectures.html         무료 강의 6편 (자체 제작 유사 플레이어)
├─ courses.html          정규 과정 소개 (입문 과정 8강 · 마스터 준비 중)
├─ course.html           강의 플레이어 (?c=course-basic&l=N — 1강 무료, 2강~ /api/content)
├─ classroom.html        내 강의실 (결제 이메일 + 주문번호 로그인, 보유 상품·진도)
├─ ebook.html            전자책 판매 페이지
├─ read.html             전자책 리더 (무료 미리보기 1–2장, 3–8장 잠금)
├─ pricing.html          가격표·결제수단·환불정책·FAQ
├─ checkout.html         주문·결제 (noindex)
├─ support.html          1:1 문의 폼 + 약관 + 개인정보
├─ business.html         운영 가이드 (사업자·PG·세무·마케팅, 내부용 문서 성격)
│
├─ handoff.html          ★ 인수인계 뷰어 (README/HANDOFF 를 마크다운으로 렌더 + 목차 + 전체복사)
├─ bundle.html           ★ 전체 소스 번들 (모든 파일 원문 · ZIP 다운로드 · 개별 복사)
│
├─ css/
│  ├─ style.css          디자인 시스템 전체 (토큰·레이아웃·컴포넌트·반응형) ← 95% 여기
│  ├─ live.css           실시간 시세 상태 배지 / flash 애니메이션
│  ├─ lectures.css       강의 플레이어 전용
│  ├─ reader.css         전자책 리더 전용
│  ├─ handoff.css        인수인계 뷰어 전용
│  └─ bundle.css         소스 번들 페이지 전용
│
├─ js/
│  ├─ config.js          ★ 설정 단일 진입점 (데이터모드·시세API·PG·실시간·환율)
│  ├─ products.js        ★ 상품 카탈로그 + 결제수단 + 포맷 유틸 (SR.products …)
│  ├─ market.js          ★ 105종목 데이터 + 스코어/국면 + 캔들 생성 + 지표 계산
│  ├─ live.js            ★ Yahoo Finance 실시간 시세 엔진 (프록시 체인·2단계 갱신·캐시)
│  ├─ supply-api.js      데이터 어댑터 (내장 ↔ 외부 API 정규화, 폴백)
│  ├─ site.js            공통 동작 (헤더·모바일내비·reveal·아코디언·toast·티커·폼)
│  ├─ home.js            랜딩 전용 (카운터 애니메이션·레이더 프리뷰 표)
│  ├─ radar.js           스크리너 (필터·정렬·관심종목·Chart.js 3개)
│  ├─ stock.js           종목 상세 (캔들 커스텀 플러그인·지표·밸류에이션·동종표)
│  ├─ lectures.js        강의 6편 데이터 + 재생 엔진 (슬라이드·자막·스크립트 동기화)
│  ├─ ebook-content.js   전자책 미리보기 원고 (생성 파일 — 1–2장 본문 + 3–8장 목차)
│  ├─ candles.js         공용 일봉 차트 엔진 (전자책 · 기초 강의 · 홈)
│  ├─ basics.js          기초 강의 전용 (실제 사례 정의 · 지표 계산 · 연습문제)
│  ├─ reader.js          전자책 렌더러 (목차·진행률·인쇄)
│  ├─ checkout.js        주문 폼·금액계산·쿠폰·PG 호출·주문 저장
│  ├─ pg.js              PG 어댑터 (demo / toss / stripe)
│  ├─ handoff.js         인수인계 뷰어 (마크다운 렌더·목차·복사)
│  └─ bundle.js          소스 번들 (전체 fetch·ZIP 생성·복사)
│
├─ favicon.svg
├─ robots.txt            (checkout.html Disallow)
├─ sitemap.xml           (10개 URL, stock.html·checkout.html·business.html 제외)
│
├─ functions/            Cloudflare Pages Functions (서버) — docs/DEPLOY.md
│  ├─ _middleware.js     비공개 경로 404 + 보안 헤더
│  ├─ tables/[[path]].js 폼·주문·결제기록 저장 (D1)
│  └─ api/               toss/confirm.js (결제 승인) · yahoo.js (시세 프록시)
├─ migrations/           D1 스키마 SQL
├─ content/              전자책 전체 원고 (배포 차단)
├─ docs/                 BACKEND · DEPLOY · tables-schema.json
└─ tools/                검사·테스트·생성 스크립트 (README 10장)
```

**루트에 `package.json`, `node_modules`, 번들러, 서버 코드는 없습니다.** 파일을 그대로 정적 호스팅하면 동작합니다.

---

## 3. 스크립트 로딩 순서 (매우 중요)

각 HTML 하단에서 **순서가 곧 의존성**입니다. 순서를 바꾸면 조용히 깨집니다.

* **데이터/시세 계열 페이지** (index, radar, stock, patterns, ai-semis)
  ```html
  <script src="js/config.js"></script>
  <script src="js/products.js"></script>
  <script src="js/market.js"></script>
  <script src="js/live.js"></script>        <!-- radar/stock 은 supply-api.js 도 추가 -->
  <script src="js/supply-api.js"></script>
  <script src="js/site.js"></script>
  <script src="js/radar.js"></script>       <!-- 페이지 전용은 마지막 -->
  ```
* **콘텐츠/상품 계열 페이지** (courses, ebook, pricing, support, business, lectures)
  `config.js` 없이 **`products.js` → `site.js` → 페이지 전용** 만 로드.
  (`products.js` 가 `SR.formatKRW` / `SR.fx` / `SR.phaseLabel` 을 제공하므로 여기서도 동작)
* **checkout.html**: `config.js → products.js → pg.js → site.js → checkout.js`
* **read.html**: `ebook-content.js → site.js → reader.js`
* **lectures.html**: `products.js → site.js → lectures.js`
* Chart.js 는 **radar.html / stock.html 에서만** CDN 로드. 다른 페이지에서 차트 쓰려면 추가 필요.

---

## 4. 페이지별 기능 상세

### 4.1 `index.html` — 랜딩
- 히어로 카운터 애니메이션: `[data-count]` → `requestAnimationFrame` + IntersectionObserver (`home.js`)
- 레이더 시각화(순수 CSS/SVG-less div 애니메이션)
- 실시간 티커: `.ticker__track[data-ticker]` → `site.js` 가 `sr:quotes` 이벤트마다 재렌더
- **레이더 프리뷰 표** `#radarPreviewTable`: 국내 상위 4 + 해외 상위 4 (score 정렬, `home.js`)
- 상품 카드 3종(전자책 입문 · 마스터 클래스 · 주간 리포트) → 각각 `ebook.html` / `courses.html` / `pricing.html` 로 이동. 상단 CTA 는 `checkout.html?product=...` 직행
- 커리큘럼·FAQ 아코디언: `[data-accordion]`, `.faq__q` / `.lesson__head` 클릭 위임
- 구독 폼: `form[data-subscribe]` → `POST tables/subscribers`
- 섹션 id: `#about #phases #radar-preview #products #curriculum #payment #reviews #faq`

### 4.2 `radar.html` — 수급 스크리너
- URL 파라미터 `?market=kr|global` 지원 (초기 탭 선택)
- 필터: 시장 세그 / 국면(`#phaseFilter`) / 업종(`#sectorFilter`, 동적 생성) / 정렬(`#sortBy`) / 검색(`#searchInput`) / 관심종목만
- 표 컬럼 10개: 종목(→`stock.html?code=`, 관심종목이면 이름 옆 ★) · 현재가 · 등락률 · 레이더 점수(바) · 단계 · 외국인 5일 · 기관 5일 · 거래량(배수) · 연속(일) · PER
- Chart.js 3개: 수급 흐름 막대(상위), 국면 분포, 업종 평균 점수
- 통계 카드 4개: 전체 / 강한 매집 / 평균 점수 / 데이터 출처(`sample` vs `LIVE API`)
- 관심종목은 `localStorage['sr_watchlist_v1']` (stock.html 과 **공유**)

### 4.3 `stock.html` — 종목 상세
- URL 파라미터 `?code=000660` (기본값 `000660` = SK하이닉스)
- 캔들차트: Chart.js 커스텀 플러그인(`afterDatasetsDraw`)으로 직접 그림 + MA20/60 + 거래량 + 매집봉/분산봉 마킹
- 지표: RSI · MACD · 볼린저 · ATR · 20/60일선 (`market.js` `technicals()`)
- 밸류에이션: PER·PBR·ROE·EPS성장·PSR + **업종 중위 PER 비교** (`valuation()`, `sectorMedianPer()`)
- "이 종목이 매집 구간인 이유" 판정 카드 (`caseNotes()`, 최대 6건)
- 동종 업종 레이더 순위 표
- 관심종목 토글 (`#watchBtn`)
- **2단계 렌더**: ① 내장 샘플 캔들 즉시 렌더 → ② Yahoo 실제 캔들 도착 시 교체 (실패 시 샘플 유지)

### 4.4 `lectures.html` — 무료 강의 6편
- 실제 `<video>` 없음. **자체 제작 "가짜 플레이어"**: `requestAnimationFrame` 으로 시간 진행 → 타임스탬프에 맞춰 슬라이드/자막/스크립트 하이라이트 전환
- 6편 (612 / 606 / 618 / 624 / 610 / 621초):
  1. 매집봉, 5개의 조건
  2. 거래량은 속일 수 없다 — 호가와 체결의 차이
  3. 세력의 장기 매집 — 연속 순매수와 대차잔고
  4. 소부장 중소형주 실전 사례
  5. 우상향 종목 선별
  6. 밸류에이션 · 기술적 분석
- 기능: 재생/일시정지 · 배속 · 시크 · 자막 토글 · 타임스탬프 챕터 칩 · 스크립트 동기화 · 좋아요(`localStorage['sr_lecture_likes_v1']`) · 키보드 단축키
- 각 편 `res` 에 `stock.html?code=...`, `read.html#sec-...` 딥링크

### 4.5 `read.html` — 전자책 리더
- `js/ebook-content.js` 의 `window.SR.ebook` (8장 / 32절 / 100p) 을 렌더
- 블록 타입: `p`(=`prose`) · `h` · `list` · `table` · `callout`(tone: key|warn|tip) · `formula`
- 기능: 사이드 목차(장/절) · 스크롤 진행률 바 · 현재 장 표시 · 이전/다음 · 인쇄 버튼 · 모바일 드로어
- 절 앵커 ID 규칙: `sec-{장}-{절}` (점은 `-` 로 치환) → 예 `sec-2-2-1`, 장 앵커 `ch-1`
- 1–2장만 본문 렌더, 3–8장은 제목·요약·절 목록 + 구매 CTA (`reader.js` `PREVIEW_CHAPTERS`)
- 전체 원고는 `content/ebook-full.js` (배포 차단). `js/ebook-content.js` 는 `tools/build_ebook_preview.py` 로 생성

### 4.6 `checkout.html` — 주문/결제
- URL 파라미터 `?product=<id>` — 미지정/미존재 시 `ebook-full`
- 상품 선택 드롭다운(전체 7종) · 리전 탭 KR/GLOBAL · 결제수단 라디오(리전별 6개)
- 금액 계산: 정가 → 판매가 할인 → 쿠폰 → 청구액. VAT 표시는 `청구액 / 11`
- **쿠폰 코드 하드코딩(클라이언트)**: `RADAR10`=10% 할인, `KRW5000`=5,000원 할인
- 제출 순서: 검증 → **주문 먼저 저장** → PG 요청 → 성공/실패 기록 → 영수증 모달
- PG 복귀 처리: `?payment=success|fail` + `paymentKey·orderId·amount` 파싱 후 URL 정리
- 폼 필드: `buyer_name*` `buyer_phone` `buyer_email*` `market_interest` `coupon` `memo` `agree_terms*` `agree_privacy*` `agree_refund*`
- 데모 모드일 때 화면에 "데모 모드" 배지 + 안내 문구 표시

### 4.7 `support.html` — 문의/약관
- 문의 폼: `form[data-inquiry]` — `name*` `email*` `category` `message*` → `POST tables/inquiries`
- 섹션 id: `#terms #privacy` (checkout.html 동의 문구가 여기로 링크)

### 4.8 `pricing.html` / `courses.html` / `ebook.html` / `patterns.html` / `ai-semis.html` / `business.html`
전부 **정적 콘텐츠** (교육 원고 + 상품 안내). JS는 공통(`products.js`, `site.js`)만 사용.
- `pricing.html` 섹션: `#payment #refund #faq`
- `ebook.html` → `read.html` CTA ("무료 미리보기" 라고 쓰여 있으나 실제로는 전체 열람)

---

## 5. 데이터 모델

### 5.1 종목 (`js/market.js` → `SR.market.stocks[]`)

```js
{
  code: '005930',        // 국내: 6자리 코드 / 해외: 티커(NVDA)
  name: '삼성전자',
  sector: '반도체',
  price: 184600,
  chg: 2.35,             // 등락률 %
  volRatio: 1.42,        // 거래량 배수 (20일 평균 대비)
  foreign5: 1284,        // 외국인 5일 누적 순매수 (국내=억원 / 해외=백만달러)
  organ5: 842,           // 기관 5일 누적 순매수
  days: 6,               // 연속 순매수 일수
  per, pbr, roe, epsGrowth, cap, div,
  market: 'kr' | 'global',
  live: false,           // 실시간 시세 반영 여부
  score: 87,             // 레이더 점수 0~100 (계산값)
  phase: 3               // 1 관망 / 2 초기 매집 / 3 본격 매집 / 4 과열·분산
}
```

- 내장 원본은 **배열 튜플** (`KR_RAW`, `GLOBAL_RAW`) → `build()` 가 객체로 변환:
  `[code, name, sector, price, chg, volRatio, foreign5, organ5, days, per, pbr, roe, epsGrowth, cap, div]`
- **종목 수: 국내 63 + 해외 42 = 105**
- `score` 계산 (`scoreOf`): `30×연속일 + 30×수급강도 + 20×거래량 + 20×외인·기관 동반`
- `phase` 경계 (`phaseOf`): `≥86 → 4`, `≥70 → 3`, `≥46 → 2`, 그 외 `1`
- 캔들은 **시드 PRNG(mulberry32)** 로 종목코드 해시 기반 생성 → 같은 종목은 항상 같은 차트. 매집봉/분산봉을 인위적으로 주입한 뒤 마지막 종가를 현재가로 스케일 보정.
- 공개 API: `SR.market.get / byMarket / sectors / buildCandles / technicals / valuation / caseNotes / scoreOf / phaseOf / sectorMedianP / stats`

### 5.2 상품 (`js/products.js` → `SR.products`)

| id | 이름 | 가격 | 정가 | type | status |
|---|---|---|---|---|---|
| `ebook-full` | 수급 레이더 풀 패키지 (전자책) | 59,000 | 89,000 | ebook | **on** |
| `course-basic` | 수급 레이더 입문 과정 (8강 + 전자책 열람) | 149,000 | 199,000 | course | **on** |
| `ebook-supply-101` | 수급 레이더 입문 전자책 | 29,000 | 39,000 | ebook | soon |
| `ebook-supply-pro` | 수급 레이더 실전 전자책 | 49,000 | 65,000 | ebook | soon |
| `course-master` | 수급 레이더 마스터 클래스 | 590,000 | 790,000 | course | soon |
| `package-all` | 올인원 패키지 | 790,000 | 1,167,000 | package | soon |
| `report-monthly` | 수급 레이더 리포트 (월) | 39,000 | 39,000 | membership | soon |

- **status** — `on` 만 결제 가능 (checkout 선택지·서버 `CATALOG`). `soon` 은 대기 신청(`.soon-form`)만 받는다.
  `soon` 상품으로 가는 `checkout.html?product=` 링크가 어디든 남아 있으면 `check_prices` 가 실패한다.
  실제로 콘텐츠를 만들어 `content/` 에 넣고 `server/auth.js` `CONTENT_ACCESS` 에 연결한 뒤에만 `on` 으로 바꾼다.
- 구매 → 열람: 토스 승인(`functions/api/toss/confirm.js`) → `grants` 기록 → 내 강의실(`classroom.html`)에서
  결제 이메일 + 주문번호 로그인 → `/api/content/{키}/{파일}` 이 권한 확인 후 `content/` 원본 제공 (최초 열람 시각 `access_log`).

- `SR.paymentMethods.KR` / `.GLOBAL` — 리전별 결제수단 6개씩 (code·label·desc·icon·tag)
- 유틸: `SR.formatKRW`, `SR.formatUSD`, `SR.getParam`, `SR.fx`
- ⚠️ **가격이 `index/pricing/ebook/courses.html` 의 정적 문구와 중복**되어 있습니다. 가격을 바꾸면 `products.js` **와** 해당 HTML 텍스트를 함께 수정해야 합니다.

### 5.3 실시간 시세 (`js/live.js`)

- 소스: `query1.finance.yahoo.com/v8/finance/spark` (배치 8심볼), 차트는 `/v8/finance/chart/<sym>`
- **브라우저 직접 호출 불가(CORS)** → 프록시 체인: `config.live.proxyUrl`(자체 Worker) → `api.allorigins.win` → `api.codetabs.com`
- 실측 제약(코드 주석에 근거 기록됨): 8심볼 초과 시 실패율 급상승 / 요청 간 최소 1.8초 / 버스트 시 408(CORS 헤더 없음) / 100종목 전체 ≈ 50~70초
- 그래서 **2단계 갱신**: ①화면 시장 상위 24종목 먼저 → ②나머지 회전. 자동 갱신 60초, 탭 숨김 시 중단
- 캐시: `localStorage['sr_quotes_v4']` (다음 방문 즉시 표시) · 심볼맵 `sr_sym_v4` · 회전 인덱스 `sr_rot_v1`
- 코스닥 재시도: `.KS` 실패 종목을 `.KQ` 로 한 번 더 시도 후 심볼맵에 학습
- 환율: `open.er-api.com` → `api.frankfurter.dev` 폴백, `SR.fx.USD` 및 `SR_CONFIG.fx.USD` 갱신
- 이벤트: 모든 반영 시 `window` 에 `sr:quotes` CustomEvent 발행 → 각 페이지가 구독해 재렌더
- ⚠️ **정직성 원칙(중요)**: 실시간인 것은 **현재가·등락률·PER·PBR 뿐**입니다. 외국인/기관 순매수·거래량 배수는 KRX·증권사 전용 데이터라 브라우저에서 못 받아 **샘플값**이며 화면에 그렇게 표기합니다. 이 원칙을 깨지 마세요.

### 5.4 localStorage / sessionStorage 키

| 키 | 저장소 | 용도 |
|---|---|---|
| `sr_watchlist_v1` | localStorage | 관심종목 코드 배열 (radar ↔ stock 공유) |
| `sr_lecture_likes_v1` | localStorage | 강의별 좋아요 상태 |
| `sr_quotes_v4` | localStorage | 실시간 시세 캐시 |
| `sr_sym_v4` | localStorage | 종목코드 → Yahoo 심볼 학습 맵 |
| `sr_rot_v1` | localStorage | 자동 갱신 회전 인덱스 |
| `sr_last_order_row` | sessionStorage | PG 리다이렉트 복귀 시 갱신할 주문 row id |

브라우저 저장소에 **개인정보·결제정보는 저장하지 않습니다.**

---

## 6. 설정 (`js/config.js`) — 운영 전 반드시 확인

```js
window.SR_CONFIG = {
  version: '3.0.0',
  dataMode: 'auto',          // 'auto' | 'local' | 'remote'
  marketApi: {               // 자체 수급 API (현재 비어 있음 = 내장 샘플 사용)
    baseUrl: '',
    quotesPath: '/api/quotes',   // ?market=kr|global
    flowPath: '/api/flow',       // ?code=005930&days=20
    timeoutMs: 3500
  },
  pg: {
    provider: 'demo',        // 'demo' | 'toss' | 'stripe'
    tossClientKey: '',
    tossConfirmUrl: '',      // POST {paymentKey, orderId, amount} → 백엔드 승인
    stripePublishableKey: '',
    stripeCheckoutUrl: '',   // POST → { url }
    successUrl, failUrl
  },
  live: {
    enabled: true,
    ttlSec: 60, refreshSec: 60,
    chunk: 8,                // 8 초과 값은 코드에서 8로 강제
    minGapMs: 1800,
    priorityCount: 24,
    timeoutMs: 16000,
    proxyUrl: ''             // 자체 프록시: 'https://xxx.workers.dev/?url={url}'
  },
  fx: { USD: 1385, JPY: 9.1, EUR: 1500 }
};
```

### 외부 수급 API 기대 응답 형식 (프록시 백엔드 구현 시)

```jsonc
// GET {baseUrl}/api/quotes?market=kr
{ "asOf": "2026-11-28", "items": [
  { "code":"005930", "name":"삼성전자", "sector":"반도체",
    "price":78400, "chg":2.35, "volRatio":1.42,
    "foreign5":1284, "organ5":842, "days":6, "score":87, "phase":3 } ] }

// GET {baseUrl}/api/flow?code=005930&days=20
{ "asOf":"2026-11-28",
  "candles":[{ "t":"2026-11-28","o":78000,"h":79000,"l":77500,"c":78400,"v":12840000 }] }
```
`supply-api.js` 가 이 형식과 내장 데이터를 **정규화·병합**하고, 실패 시 조용히 내장 샘플로 폴백합니다(`SR.api.status.source` 로 확인 가능).

---

## 7. 코드 컨벤션 / 작업 규칙

- **빌드 없음.** 파일 저장 = 배포 대상. 번들러·transpiler·TypeScript 도입 금지(요청 없으면).
- 모든 JS는 `(function(){ 'use strict'; ... })();` IIFE, 전역은 **`window.SR` 하위에만** 추가.
- 페이지 전용 스크립트는 맨 앞에서 `const el = {...}` 로 DOM을 캐시하고, **없으면 즉시 return** 하는 가드 패턴(`checkout.js`, `lectures.js`, `reader.js` 참고). 새 페이지 스크립트도 이 패턴 유지.
- HTML 문자열 조립 시 사용자/외부 값은 반드시 `esc()` 또는 `textContent` 로 이스케이프. (`reader.js`, `stock.js`, `radar.js` 에 각자 `esc` 존재)
- ⚠️ 인라인 스크립트/템플릿 문자열 안에 **literal `</script>` 를 넣지 말 것** (HTML 파서가 스크립트를 끊습니다).
- CSS는 `css/style.css` 의 **CSS 변수 토큰**만 사용. 새 색을 만들지 말고 `--teal/--blue/--violet/--amber/--green/--red/--muted…` 재사용.
  - 주요 토큰: `--bg #06090F` `--bg-panel #0D1522` `--ink #E9F1F9` `--teal #33E5D0` `--blue #4D8BFF` `--violet #9B7BFF` `--amber #FFB020` `--radius 16px` `--max 1200px` `--nav-h 70px`
  - 브레이크포인트: 주로 `max-width: 900px / 760px / 640px` (파일별 미세 차이 있음)
- 클래스 네이밍: BEM 유사 (`hero__copy`, `radar-row__score`, `btn btn-primary btn-sm`, `chip chip--teal`, `phase phase--3`).
- 주석·UI 문구는 한국어. 기존 주석의 "실측 근거" 설명은 **삭제하지 말 것**(설계 의도 기록).
- 접근성: `aria-label` / `aria-expanded` / `aria-selected` / `:focus-visible` / skip-link 유지.

---

## 8. 알려진 이슈 / 미완성 (인수 후 우선 처리 대상)

> 아래는 코드를 읽어 확인한 **사실**입니다. 추측 아님.

1. **✅ 테이블 스키마 — 정의·서버 구현 완료** (Cloudflare Functions + D1, `docs/DEPLOY.md`). `docs/tables-schema.json` 에 4종 정의(코드와 동기화는 `tools/check_site.py` 가 검사). 호스팅이 정해지면 `docs/BACKEND.md` 기준으로 구현.
   (이전 기록) 테이블 스키마가 하나도 없었습니다.
   프로젝트에 `.tables/schema.json` 이 존재하지 않습니다. 그런데 코드는 4개 테이블에 POST/PATCH 합니다:
   - `tables/subscribers` (구독 폼, `site.js`)
   - `tables/inquiries` (문의 폼, `site.js`)
   - `tables/orders` (주문, `checkout.js`, PATCH `tables/orders/{id}`)
   - `tables/payments` (결제 기록, `pg.js`)
   → **스키마를 먼저 정의하지 않으면 4개 폼 모두 실패 토스트가 뜹니다.** 각 fetch 본문의 필드 목록이 곧 필요한 컬럼입니다.

2. **⚠️ `read.html` — 미리보기 제한·원고 분리 완료, 저장소 공개는 미해결.** 배포 사이트에는 1–2장만 나가지만 저장소가 public 이라 `content/ebook-full.js` 가 GitHub 에서 보입니다 → private 전환 필요. `docs/BACKEND.md` 3장.
   (이전 기록) `read.html` 전자책 전체가 무료 공개 상태였습니다.
   `reader.js` 는 `SR.ebook` 을 그대로 렌더하며 인증/결제 검증이 없습니다. `ebook.html` 의 CTA도 "무료 미리보기"로 표기되어 있으나 실제로는 100p 전체가 열립니다. `sitemap.xml` 에도 포함(priority 0.6)되어 검색 노출됩니다.
   → 유료 상품이므로 **접근 제어(로그인/Hosted Access Rules) 또는 미리보기 분량 제한**이 필요합니다.

3. **회원·마이페이지·수강 진도 관리가 없습니다.** 결제 후 실제 콘텐츠 지급이 자동화되어 있지 않습니다(영수증 모달 안내 문구만 존재).

4. **PG는 demo 모드입니다.** 실제 승인 없이 주문/결제 기록만 남깁니다.
   - `toss`: `clientKey` + **승인(confirm)은 반드시 백엔드**(`tossConfirmUrl`) 필요 — 시크릿 키를 브라우저에 넣으면 안 됩니다.
   - `stripe`: 세션 생성 백엔드(`stripeCheckoutUrl`) 필요.
   - 미들웨어/서버가 없으므로 이 부분은 **새 백엔드 작업**입니다.

5. **쿠폰 검증이 클라이언트에 하드코딩**되어 있습니다(`RADAR10`, `KRW5000`). 개발자도구로 우회 가능 → 서버 검증 필요.

6. **수급 데이터는 샘플입니다.** 현재가만 Yahoo 실시간. 진짜 외국인/기관 수급은 KRX·증권사 API 프록시(Worker)를 세워야 합니다. 공개 CORS 프록시(`allorigins`) 의존은 레이트리밋에 취약합니다 → 자체 Worker 권장(`config.live.proxyUrl`).

7. **가격이 이중 관리**됩니다. `products.js` + 정적 HTML 문구(index/pricing/ebook/courses) 동시 수정 필요.

8. **사이트 주소**: `https://supply-radar.pages.dev` 로 교체 완료. 주소가 바뀌면 `python3 tools/set_domain.py https://새주소` 한 번으로 canonical·og:url·sitemap·robots 를 일괄 변경(검사가 일치 여부 확인). `og:image` 는 아직 없음(소셜 카드 미리보기 이미지 부재).

9. **`business.html`** 은 사업자등록·세무·PG 실무 안내 문서로, 사이트 내비게이션에는 `patterns.html` 하단 링크로만 연결됩니다(의도된 내부 문서 성격인지 확인 필요).

10. 종목 데이터의 `price`는 `2026-11-28` 기준이며 실시간 엔진이 켜지기 전 **폴백 값**입니다. 서버 없이 샘플로만 보이면 "샘플 데이터" 배지가 뜨는 것이 정상 동작입니다.

---

## 9. 다음 작업 우선순위 (권장)

| 순위 | 작업 | 이유 |
|---|---|---|
| P0 | 테이블 스키마 4종 정의 (`subscribers`/`inquiries`/`orders`/`payments`) | 현재 4개 폼이 전부 실패 상태 |
| P0 | `read.html` 접근 제어 또는 미리보기 제한 | 유료 콘텐츠 무료 공개 |
| P1 | 실 수급 데이터 백엔드 (Cloudflare Worker 프록시 + KRX/증권사 API) | 서비스 핵심 신뢰도 |
| P1 | PG 실연동 (토스 confirm 서버 / Stripe 세션 서버) | 매출 발생 조건 |
| P2 | 회원·로그인·마이페이지·수강 진도 | 결제 후 지급 자동화 |
| P2 | 쿠폰 서버 검증, 가격 단일 소스화(HTML 문구 → JS 렌더) | 운영 사고 방지 |
| P3 | og:image, 동적 sitemap, 도메인 설정 외부화 | SEO/이전 대응 |
| P3 | 실시간 엔진을 자체 프록시로 교체 (공개 프록시 제거) | 안정성 |

---

## 10. 개발 자동화 (Claude Code · CI)

| 무엇 | 어디 | 언제 |
|---|---|---|
| 작업 규칙 | `CLAUDE.md` | Claude Code 세션 시작 시 자동 로드 |
| 정적 검사 | `tools/check_site.py` | Claude Code 의 Edit/Write 직후 훅(`.claude/settings.json`) + CI |
| 브라우저 스모크 | `tools/smoke_test.py` | CI (`.github/workflows/ci.yml`), 로컬 수동 |
| Functions 테스트 | `tools/test_functions.mjs` | CI, 로컬 수동 (Node 22+) |
| 전자책 미리보기 생성 | `tools/build_ebook_preview.py` | 원고 수정 후 수동 (검사가 누락 감지) |
| 사이트 주소 변경 | `tools/set_domain.py` | 도메인 바뀔 때 |
| 실제 사례 일봉 스냅샷 | `tools/fetch_cases.py` | 사례 추가·수정 후 (Yahoo 접속 가능한 곳에서) |
| 외국인·기관 순매수 수집 | `tools/fetch_flows.py` | 국내 사례 추가 전 (→ `research/flows/`, 비공개) |
| 수급 검증 통계 | `tools/flow_study.py` | 수급 데이터 갱신 후 (→ `data/study/flow-study.json`) |

정적 검사 항목: IIFE/전역 누수, literal `</script>`, 스크립트 로딩 순서, 푸터 투자 고지, 수급 실데이터 오표기, 로컬 링크·전자책 앵커, 테이블 스키마 ↔ fetch body 동기화, 정적 가격 문구 ↔ products.js 일치, genspark 잔재.
스모크 항목: 13페이지 JS 오류/404, 390px 모바일 가로 넘침, 오프라인 샘플 폴백, 전자책 미리보기 제한, 결제 위조 URL 차단, 영수증 XSS.
npm 은 쓰지 않는다 (Python 표준 라이브러리 + Python Playwright).

## 11. 로컬 확인 방법

정적 사이트이므로 어떤 정적 서버든 됩니다.

```bash
# 프로젝트 루트에서
python3 -m http.server 8000
# → http://localhost:8000/index.html
```

- ⚠️ `file://` 로 열면 `fetch`/CORS·상대경로 `tables/*` 가 깨집니다. 반드시 http 서버로 확인.
- 실시간 시세는 공개 프록시 상태에 따라 실패할 수 있으며, 이때 "샘플 데이터" 배지 + 내장 값 표시가 **정상 폴백**입니다.
- 빠른 점검 URL: `/radar.html` · `/stock.html?code=000660` · `/lectures.html` · `/read.html` · `/checkout.html?product=course-basic` · `/course.html?c=course-basic&l=1`
