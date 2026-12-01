# HANDOFF — Claude Code 인수인계

> 이 프로젝트를 **Claude Code (ECC)** 로 옮겨서 이어서 개발하기 위한 문서.
> `README.md` 는 코드 전체 기술 명세서, 이 파일은 **"어떻게 넘기고 무엇부터 할지"** 입니다.

---

## 0. 넘기는 방법 (3단계)

```bash
# 1) 이 저장소를 그대로 클론 (git 백업이 이미 되어 있음)
git clone <이 프로젝트의 git 원격 주소> supply-radar
cd supply-radar

# 2) Claude Code 실행
claude

# 3) 아래 "복붙 블록"을 그대로 붙여넣기
```

git 을 못 쓰는 환경이면 폴더 전체를 zip 으로 받아서 풀어도 **동일하게 동작**합니다.
빌드가 없는 정적 사이트라 `npm install` 할 것이 **없습니다**.

```bash
# 로컬 확인
python3 -m http.server 8000
# http://localhost:8000/index.html
```
> `file://` 로 열면 fetch/CORS 가 깨집니다. 반드시 http 서버로 열어야 합니다.

---

## 1. 복붙 블록 ⬇️ (Claude Code 첫 프롬프트)

아래 블록을 **통째로** 붙여넣으세요.

```
너는 지금 "수급레이더(Supply Radar)" 정적 웹사이트를 이어받아 개발한다.
먼저 README.md 를 끝까지 읽고, 그 다음 아래 규칙을 지켜라.

## 프로젝트 정체
국내·해외 주식 수급(기관/외국인/프로그램)을 읽는 법을 가르치는 교육 콘텐츠 판매 사이트.
순수 정적 사이트다: HTML + CSS + Vanilla JS. 빌드 없음, 프레임워크 없음, npm 없음, 백엔드 없음.
한국어 UI, 다크 파이낸스 터미널 테마.

## 절대 규칙 (깨면 안 됨)
1. 빌드 도구/번들러/TypeScript/프레임워크를 도입하지 마라. 요청 없이는 npm 도 쓰지 마라.
   파일 저장 = 그대로 배포 대상이다.
2. 모든 JS 는 (function(){ 'use strict'; ... })(); IIFE 로 쓰고,
   전역은 window.SR 하위에만 추가한다.
3. 페이지 전용 JS 는 맨 앞에서 DOM 을 el 객체로 캐시하고, 요소가 없으면 즉시 return 하는
   가드 패턴을 유지한다 (js/checkout.js, js/lectures.js, js/reader.js 참고).
4. HTML 문자열 조립 시 외부/사용자 값은 반드시 이스케이프한다 (esc() 또는 textContent).
   인라인 스크립트 문자열 안에 literal </script> 를 절대 넣지 마라 (HTML 파서가 끊는다).
5. CSS 는 css/style.css 의 CSS 변수 토큰만 쓴다. 새 색을 만들지 말고
   --teal --blue --violet --amber --green --red --muted 등을 재사용한다.
6. 스크립트 로딩 순서가 곧 의존성이다. 순서를 바꾸지 마라 (README 3장).
7. 기존 주석의 "실측 근거" 설명(js/live.js 상단 등)은 설계 의도 기록이므로 삭제하지 마라.
8. 데이터 정직성 원칙: 실시간인 것은 현재가·등락률·PER·PBR 뿐이다.
   외국인/기관 순매수·거래량 배수는 KRX·증권사 전용 데이터라 브라우저에서 못 받아
   "샘플값"이며 화면에 그렇게 표기한다. 이 표기를 실제 데이터처럼 바꾸지 마라.
9. 모든 페이지 푸터의 투자자문 아님 / 원금손실 고지 문구를 삭제하거나 약화하지 마라.
10. 대규모 리팩터링·파일 재작성 전에는 반드시 나에게 먼저 물어라. 국소 수정 우선.

## 지금 상태 요약 (README 8장에 상세)
- 페이지 13개, JS 15개, CSS 4개. 전부 동작하는 상태다.
- 내장 샘플 종목 105개(js/market.js). 기준일 2026-11-28.
- 실시간 시세는 Yahoo Finance 를 공개 CORS 프록시 경유로 받는다 (js/live.js).
  프록시가 죽으면 "샘플 데이터" 배지 + 내장값 표시가 정상 폴백이다.
- 결제는 demo 모드(js/config.js). 실제 승인 없이 주문만 저장.

## ⚠️ 알려진 구멍 2개 (최우선 후보)
A. 테이블 스키마가 하나도 없다. .tables/schema.json 부재.
   그런데 코드는 4개 테이블에 POST/PATCH 한다:
     tables/subscribers (구독 폼, js/site.js)
     tables/inquiries   (문의 폼, js/site.js)
     tables/orders      (주문, js/checkout.js, PATCH .../id)
     tables/payments    (결제 기록, js/pg.js)
   → 스키마 없으면 이 4개 폼이 전부 실패한다. 각 fetch body 의 필드가 곧 필요한 컬럼이다.
B. read.html 이 전자책 100p 전체를 무료 공개 중이다. 인증·결제 검증이 없다.
   유료 상품이므로 접근 제어 또는 미리보기 분량 제한이 필요하다.

## 네가 먼저 할 일
1. README.md 를 읽고, 아래 파일들을 실제로 열어 구조를 확인해라:
   js/config.js, js/products.js, js/market.js, js/live.js, js/site.js,
   js/radar.js, js/stock.js, js/checkout.js, js/pg.js
2. 확인한 내용을 5줄 이내로 요약해서 나에게 보고해라.
3. 그 다음 내가 지시할 작업을 기다려라. 지시 없이 코드를 고치지 마라.
```

---

## 2. 파일 인벤토리 (넘길 때 빠지면 안 되는 것)

```
── 사이트 본체 (이게 진짜 필요한 것) ──
13 HTML : index radar stock patterns ai-semis lectures courses ebook read pricing checkout support business
 4 CSS  : style live lectures reader
14 JS   : config products market live supply-api site home radar stock lectures ebook-content reader checkout pg
 3 기타 : favicon.svg  robots.txt  sitemap.xml
 2 문서 : README.md (기술 명세)  HANDOFF.md (이 파일)
                                     → 합계 36개

── 인수인계용 추가 파일 (사이트 동작과 무관, 없어도 됨) ──
 2 HTML : handoff.html (문서 뷰어)  bundle.html (전체 소스 번들)
 2 CSS  : css/handoff.css  css/bundle.css
 2 JS   : js/handoff.js   js/bundle.js
                                     → 합계 42개
```

> **가장 빠른 이전 방법**
> 브라우저에서 `bundle.html` 을 열고 **ZIP 다운로드** 버튼을 누르면
> 사이트 전체가 폴더 구조 그대로 담긴 zip 을 받습니다. 압축을 풀고 `claude` 실행.

**없는 것 (놀라지 말 것)**
- `package.json` / `node_modules` / lockfile → 원래 없음
- `.tables/schema.json` → **원래 없는데 코드가 테이블을 호출함 (= 구멍 A)**
- 백엔드/서버 코드 → 원래 없음
- 이미지 디렉터리 → 원래 없음 (모든 시각 요소는 CSS/아이콘 폰트/인라인 SVG)

---

## 3. Claude Code 에서 자주 쓸 명령

| 하고 싶은 것 | 프롬프트 예시 |
|---|---|
| 구조 파악 | "README.md 읽고 js/market.js 의 scoreOf, phaseOf 계산식을 설명해줘" |
| 종목 추가 | "js/market.js 의 KR_RAW 에 종목 3개 추가해줘. 튜플 순서와 단위는 기존 주석 규칙대로" |
| 가격 변경 | "products.js 가격을 X로 바꾸고, index/pricing/ebook/courses.html 의 중복 문구도 같이 맞춰줘" |
| 스크리너 수정 | "radar.html 정렬 옵션에 '외국인 5일 순'을 추가해줘. 로딩 순서 건드리지 말고" |
| 차트 수정 | "stock.html 캔들차트에서 매집봉 마커 색만 바꿔줘. 커스텀 플러그인 구조 유지" |
| 강의 편집 | "js/lectures.js EP 2 의 slides 타임스탬프를 10초씩 뒤로 밀어줘" |
| 전자책 편집 | "js/ebook-content.js 3장 3.2절 뒤에 '거래량 함정' 절 추가해줘. 블록 타입은 p/h/list/table/callout/formula 만" |
| 테이블 작업 | "구멍 A 해결해줘. 4개 폼의 fetch body 를 근거로 스키마 필드를 뽑아서 제안해줘" |
| 접근 제어 | "구멍 B 해결 방향을 2가지로 제안해줘 (미리보기 제한 vs 로그인). 아직 구현하지 말고" |

---

## 4. 넘기기 전 체크리스트

- [ ] git 클론 또는 zip 으로 **34개 파일 + 문서 2개** 전부 있는지 확인
- [ ] `python3 -m http.server 8000` 으로 `index.html` 열어서 깨짐 없는지 확인
- [ ] `radar.html` · `stock.html?code=000660` · `lectures.html` · `read.html` · `checkout.html?product=course-master` 훑어보기
- [ ] 바로 위 1번 "복붙 블록"을 Claude Code 에 전달
- [ ] (권장) 도메인 이전 예정이면 README 8장 8번 — canonical/og:url/sitemap 의 하드코딩 도메인 치환을 첫 작업으로 지시

---

## 5. 이 문서를 읽는 사람(또는 에이전트)에게

- 이 프로젝트는 **이미 완성되어 동작하는 상태**입니다. "다시 만들어라"가 아니라 "이어서 고쳐라"입니다.
- 가장 위험한 실수는 **로딩 순서 변경**과 **`window.SR` 밖으로 전역을 빼는 것**, 그리고
  **샘플 데이터를 실데이터처럼 표기하는 것**입니다. 이 3가지만 피하면 안전합니다.
- 남은 진짜 일은 대부분 **백엔드 영역**(실 수급 API, PG 승인, 회원/지급)입니다.
  정적 사이트 범위에서 할 수 있는 것과 없는 것을 구분해서 진행하세요.
