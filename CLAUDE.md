# 수급레이더 (Supply Radar) — Claude Code 작업 규칙

국내·해외 주식 수급 교육 콘텐츠 판매 사이트. **순수 정적 사이트** (HTML + CSS + Vanilla JS).
사용자와는 한국어로 대화한다. 상세 명세는 `README.md`, 인수인계 배경은 `HANDOFF.md`, 서버는 `docs/BACKEND.md`, 배포는 `docs/DEPLOY.md`.
호스팅: **Cloudflare Pages** (GitHub 연결, main push = 운영 배포). 서버 코드는 `functions/` (Pages Functions + D1).

## 절대 규칙 (HANDOFF.md 1장)
1. 빌드 도구·번들러·TypeScript·프레임워크·npm 도입 금지. 파일 저장 = 배포 대상.
2. 모든 JS 는 `(function () { 'use strict'; ... })();` IIFE. 전역은 `window.SR` 하위에만.
   (예외: 기존 `config.js`, `products.js`, `ebook-content.js` — 새 파일은 예외 불가)
3. 페이지 전용 JS 는 맨 앞에서 DOM 을 `el` 로 캐시하고, 요소가 없으면 즉시 `return`.
4. HTML 문자열에 외부/사용자/URL 값을 넣을 땐 반드시 `esc()` 또는 `textContent`. JS 문자열에 literal `</script>` 금지.
5. CSS 는 `css/style.css` 의 토큰(`--teal --blue --violet --amber --green --red --muted …`)만 사용. 새 색 금지.
6. 스크립트 로딩 순서 = 의존성. 바꾸지 말 것 (README 3장, `tools/check_site.py` 의 `SCRIPT_ORDER`).
7. 기존 주석의 "실측 근거" 설명 삭제 금지 (`js/live.js` 상단 등).
8. 데이터 정직성: 실시간은 현재가·등락률·PER·PBR 뿐. 외국인/기관 순매수·거래량 배수는 **샘플**이며 그렇게 표기한다.
9. 모든 페이지 푸터의 투자자문 아님 / 원금손실 고지(`.disclaimer`)를 삭제·약화 금지.
10. 대규모 리팩터링·파일 재작성 전에는 사용자에게 먼저 묻는다. 국소 수정 우선.

## 검증 (작업 후 반드시)
```bash
python3 tools/check_site.py          # 정적 검사 — Edit/Write 때마다 훅으로 자동 실행됨
python3 tools/smoke_test.py          # 브라우저 스모크 (pip install playwright 필요)
node tools/test_functions.mjs        # Cloudflare Functions 테스트 (Node 22+, npm 불필요)
python3 -m http.server 8000          # 수동 확인 → http://localhost:8000/index.html
```
- 정적 검사는 `.claude/settings.json` 의 PostToolUse 훅으로 편집마다 돈다. 실패 메시지가 오면 그 자리에서 고친다.
- GitHub Actions(`.github/workflows/ci.yml`)가 push/PR 마다 두 검사를 모두 돌린다.
- 이 클라우드 컨테이너에서는 `CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome` 를 붙여 실행한다.
- 스모크 테스트는 외부 요청을 전부 차단하므로 "샘플 데이터" 폴백이 정상이다.

## 알아둘 사실
- 새 HTML 페이지를 만들면 `tools/check_site.py` 의 `SCRIPT_ORDER` 에 등록해야 검사가 통과한다.
- `tables/*` 필드를 바꾸면 `docs/tables-schema.json` 도 같이 고친다 (검사가 동기화를 확인).
- 전자책 앵커: `sec-{장}-{절번호의 . 을 -}` → 3.1절 = `sec-3-3-1`.
- 전자책 원고는 **`content/ebook-full.js` 만 고친다.** `js/ebook-content.js` 는 생성 파일
  (`python3 tools/build_ebook_preview.py`) — 1–`PREVIEW_CHAPTERS`장 본문 + 나머지 목차만 담긴다.
- 일봉 차트는 `js/candles.js`(SR.candles) 하나로 그린다 — 전자책 `chart` 블록과 홈 `#challenge` 공용.
  양봉 빨강(--red)·음봉 파랑(--blue). 매집봉/분산봉 판정은 전자책 2.2절 조건 1–3(`RULE`)과 같아야 한다.
  개념도(`scenario`)는 반드시 "개념도 · 모식 데이터"로 표기. 실제 사례(`real`)는 실제 일봉만 — 수치를 지어내지 말 것.
  실제 사례 스냅샷: `python3 tools/fetch_cases.py` (네트워크가 Yahoo 에 닿는 곳에서) → `data/cases/`.
  실제 사례 정의(`real: { id, symbol, name, from, to }`)는 원고·`js/basics.js`·`js/home.js` 에 한 줄로 쓴다(도구가 읽음).
  Yahoo 국내 종목 거래량은 2023-02-27 이전이 부정확 — 그 이전 기간은 쓰지 않는다(도구가 거부).
  해설 문구의 숫자는 반드시 스냅샷에서 계산해 확인한 값만 쓴다(날짜·등락률·거래량 배수).
- 외국인·기관 실제 순매수: `python3 tools/fetch_flows.py 코드…` (매일경제 증권센터 공개 페이지, 2024-12 이후만, 요청 간 3초)
  → `research/flows/` (원천 전체 · 비공개 · 배포 차단). 사례 스냅샷(`fetch_cases.py`)에는 그 구간의 [개인, 외국인, 기관계]만 들어간다.
  통계: `python3 tools/flow_study.py` → `data/study/flow-study.json` (기초 강의 7강·전자책 2.2 가 읽음, 숫자 불일치는 검사가 잡음).
  네이버(robots 금지)·다음(직접 접근 차단)은 쓰지 않는다. 접속 방식을 위장해 차단을 우회하지 않는다.
- 톤: 여의도 프랍 데스크 출신 저자의 "내부자 시선"으로 몰입감 있게 쓰되, 실존 기업·인물을 근거 없이
  작전·불법으로 단정하지 않는다. 사례는 공개된 사건(수사·기소·공시)과 실제 데이터만.
- `functions/` 에는 Workers 런타임 JS(ES module)만. npm 패키지 import 금지. 비공개 경로는 `_middleware.js` 에 등록.
- 사이트 주소 변경: `python3 tools/set_domain.py https://새주소` (canonical·og:url·sitemap·robots 일괄).
- 결제: 승인(`결제 완료`, `approved`)은 `functions/api/toss/confirm.js` 만 기록한다. 브라우저·`tables/*` 는 못 쓴다.
- 판매 상품은 `js/products.js` 의 `status: 'on'` 만 (지금: ebook-full, course-basic). `soon` 상품은 결제 링크 금지 —
  대기 신청 폼(`.soon-form` + `data-interest`)만. 실제로 줄 수 없는 것(VOD·라이브·이메일 발송·리포트)을 상품 설명에 쓰지 않는다.
- 유료 콘텐츠 원본은 `content/` (ebook-full.js, course-basic/lNN.json). 무료 1강·목차는 `data/course/`.
  강의 블록 렌더러는 `js/blocks.js`(SR.blocks) — 전자책 리더와 강의 플레이어 공용.
- 판매 개시 전: `python3 tools/check_site.py --release` (js/config.js `business` 사업자 정보·PG 설정 필수). 저장소 private 전환.
- 가격은 `js/products.js` 와 index/pricing/ebook/courses.html 정적 문구에 이중 관리된다.
  + 서버 가격표 `functions/tables/[[path]].js` 의 `CATALOG`. 세 곳을 같이 고친다 — 어긋나면 `check_prices` 가 실패한다.
