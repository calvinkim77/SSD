# 수급레이더 (Supply Radar) — Claude Code 작업 규칙

국내·해외 주식 수급 교육 콘텐츠 판매 사이트. **순수 정적 사이트** (HTML + CSS + Vanilla JS).
사용자와는 한국어로 대화한다. 상세 명세는 `README.md`, 인수인계 배경은 `HANDOFF.md`, 서버가 필요한 부분은 `docs/BACKEND.md`.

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
python3 -m http.server 8000          # 수동 확인 → http://localhost:8000/index.html
```
- 정적 검사는 `.claude/settings.json` 의 PostToolUse 훅으로 편집마다 돈다. 실패 메시지가 오면 그 자리에서 고친다.
- GitHub Actions(`.github/workflows/ci.yml`)가 push/PR 마다 두 검사를 모두 돌린다.
- 이 클라우드 컨테이너에서는 `CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome` 를 붙여 실행한다.
- 스모크 테스트는 외부 요청을 전부 차단하므로 "샘플 데이터" 폴백이 정상이다.

## 알아둘 사실
- 새 HTML 페이지를 만들면 `tools/check_site.py` 의 `SCRIPT_ORDER` 에 등록해야 검사가 통과한다.
- `tables/*` 필드를 바꾸면 `docs/tables-schema.json` 도 같이 고친다 (검사가 동기화를 확인).
- 전자책 앵커: `sec-{장}-{절번호의 . 을 -}` → 3.1절 = `sec-3-3-1`. `read.html` 은 1–2장만 본문 공개
  (`js/reader.js` 의 `PREVIEW_CHAPTERS`). 원고 자체는 `js/ebook-content.js` 에 그대로 있어 화면 제한일 뿐이다.
- 결제: `js/pg.js` 의 `handleReturn()` 은 토스 confirm 백엔드 성공 시에만 승인 처리한다. URL 파라미터만으로 승인하지 말 것.
- 가격은 `js/products.js` 와 index/pricing/ebook/courses.html 정적 문구에 이중 관리된다.
  가격을 바꾸면 두 곳을 같이 고친다 — 어긋나면 `check_site.py` 의 `check_prices` 가 실패한다.
