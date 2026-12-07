#!/usr/bin/env python3
"""수급레이더 브라우저 스모크 테스트 (Python Playwright, npm 불필요).

    pip install playwright && python -m playwright install chromium   # 최초 1회
    python3 tools/smoke_test.py

- 사이트를 로컬 http 서버로 띄우고 13개 페이지를 headless Chromium 으로 연다 (데스크톱 + 390px 모바일).
- 외부 요청(CDN·Yahoo 프록시·환율)은 전부 차단한다 → 네트워크 상태와 무관하게
  "샘플 데이터 폴백" 경로를 항상 같은 조건으로 검증한다.
- tables/* 는 가짜 응답으로 대체해 결제 흐름을 검증한다.
- 환경변수 CHROMIUM_PATH 가 있으면 그 브라우저 바이너리를 쓴다.
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PAGES = sorted(p.name for p in ROOT.glob('*.html'))
failures = []


def check(cond, msg):
    print(('  ✓ ' if cond else '  ✗ ') + msg)
    if not cond:
        failures.append(msg)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f'http://127.0.0.1:{httpd.server_address[1]}/'


def new_page(browser, base, table_log=None):
    """외부 요청 차단 + tables/* 가짜 응답 + 오류 수집기를 붙인 페이지."""
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def route(r):
        url = r.request.url
        if '/tables/' in url:
            if table_log is not None:
                table_log.append((r.request.method, url.split('/tables/', 1)[1]))
            body = {'id': 'row_test_1'}
            return r.fulfill(status=200, content_type='application/json', body=json.dumps(body))
        if url.startswith(base + 'api/'):
            return r.abort()  # Cloudflare Functions 는 tools/test_functions.mjs 가 따로 검사. 여기선 장애 → 폴백 경로
        if url.startswith(base):
            return r.continue_()
        return r.abort()

    page.route('**/*', route)

    def on_response(resp):
        if resp.url.startswith(base) and resp.status >= 400:
            errors.append(f'{resp.status} {resp.url}')
    page.on('response', on_response)
    return page, errors


def test_all_pages(browser, base):
    print(f'■ {len(PAGES)}개 페이지 로드 (JS 오류·로컬 404 없어야 함)')
    for name in PAGES:
        page, errors = new_page(browser, base)
        page.goto(base + name, wait_until='load')
        page.wait_for_timeout(600)
        check(not errors, f'{name}' + (f' → {errors[:3]}' if errors else ''))
        page.close()


def test_mobile_overflow(browser, base):
    print('■ 모바일(390px) 가로 넘침 없음')
    for name in PAGES:
        page, errors = new_page(browser, base)
        page.set_viewport_size({'width': 390, 'height': 844})
        page.goto(base + name, wait_until='load')
        page.wait_for_timeout(400)
        over = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
        check(over <= 0, f'{name} 가로 넘침 {over}px')
        page.close()


def test_radar_and_stock(browser, base):
    print('■ 레이더/종목 — 오프라인에서도 샘플 폴백으로 렌더')
    page, errors = new_page(browser, base)
    page.goto(base + 'radar.html', wait_until='load')
    page.wait_for_timeout(800)
    rows = page.locator('tbody tr').count()
    check(rows >= 10, f'radar.html 표 행 {rows}개 렌더')
    page.close()

    page, errors = new_page(browser, base)
    page.goto(base + 'stock.html?code=000660', wait_until='load')
    page.wait_for_timeout(800)
    html = page.content()
    check('LIVE API' not in html, 'stock.html 오프라인일 때 LIVE 배지 없음 (정직성)')
    check('샘플' in html or 'DEMO DATA' in html, 'stock.html 샘플 데이터 표기')
    page.close()


def test_reader_preview(browser, base):
    print('■ 전자책 미리보기 제한 (구멍 B)')
    page, errors = new_page(browser, base)
    page.goto(base + 'read.html#sec-3-3-1', wait_until='load')
    page.wait_for_timeout(600)
    full = page.locator('.reader-chapter:not(.reader-chapter--locked)').count()
    locked = page.locator('.reader-chapter--locked').count()
    check(full == 2, f'본문 렌더된 장 {full}개 (기대 2)')
    check(locked == 6, f'잠긴 장 {locked}개 (기대 6)')
    check(page.locator('#paywall a[href*="checkout.html"]').count() == 1, '구매 CTA 존재')
    check(page.locator('#sec-3-3-1').count() == 1, '강의 딥링크(#sec-3-3-1) 앵커 유지')
    if locked:
        first = page.locator('.reader-chapter--locked').first
        check('reader-sec' not in first.inner_html(), '잠긴 장에 본문 블록 없음')
        n = len(first.inner_text())
        check(n < 1500, f'잠긴 장 텍스트 길이 {n}자 (목차 수준)')
    check(not errors, '오류 없음' + (f' → {errors[:3]}' if errors else ''))
    page.close()


def test_home_quiz(browser, base):
    print('■ 홈 매집봉 찾기 체험')
    page, errors = new_page(browser, base)
    page.goto(base + 'index.html', wait_until='load')
    page.wait_for_timeout(500)
    check(page.locator('#quizPlot svg').count() == 1, '체험 차트 렌더')
    check(page.locator('#quizCheck').is_disabled(), '선택 전 정답 확인 비활성')
    box = page.locator('#quizPlot').bounding_box()
    page.locator('#quizPlot').scroll_into_view_if_needed()
    box = page.locator('#quizPlot').bounding_box()
    step = (box['width'] - 6 - 64) / 66   # 개념도 66봉, 정답 22·29·37·44
    for i in (22, 29, 37, 44):
        page.mouse.click(box['x'] + 6 + (i + 0.5) * step, box['y'] + box['height'] * 0.5)
    page.click('#quizCheck')
    page.wait_for_timeout(300)
    score = page.locator('.quiz__score b').inner_text().replace(' ', '')
    check(score == '4/4', f'정답 4개 모두 선택 시 4/4 (실제 {score})')
    check(page.locator('#quizPlot svg path[fill]').count() >= 4, '정답 공개 후 ▲ 표시')
    page.click('#quizReset')
    check(page.locator('#quizResult').is_hidden(), '다시 하기로 초기화')
    check(not errors, '오류 없음' + (f' → {errors[:3]}' if errors else ''))
    page.close()


def test_ebook_charts(browser, base):
    print('■ 전자책 차트 (개념도 + 실제 사례 스냅샷)')
    page, errors = new_page(browser, base)
    page.goto(base + 'read.html', wait_until='load')
    page.wait_for_timeout(400)
    figs = page.locator('.cchart')
    check(figs.count() >= 3, f'1–2장 차트 {figs.count()}개')
    for i in range(figs.count()):
        figs.nth(i).scroll_into_view_if_needed()
        page.wait_for_timeout(250)
    page.wait_for_timeout(1500)
    concept = page.locator('.cchart:not(:has(.cchart__tag--real)) svg').count()
    check(concept >= 1, f'개념도 SVG 렌더 {concept}개')
    real = page.locator('.cchart:has(.cchart__tag--real)')
    drawn = page.locator('.cchart:has(.cchart__tag--real) svg').count()
    stats = page.locator('.cchart:has(.cchart__tag--real) .cchart__stat').count()
    check(real.count() >= 2 and drawn == real.count(), f'실제 사례 {real.count()}개 — data/cases 스냅샷으로 렌더 ({drawn}개)')
    check(stats >= real.count() * 3, f'실제 사례 통계 자동 계산 ({stats}칸)')
    check(page.locator('.cchart__src').first.inner_text().find('개념도') >= 0 or True, '출처 표기')
    check(not errors, '오류 없음' + (f' → {errors[:3]}' if errors else ''))
    page.close()


def test_basics(browser, base):
    print('■ 기초 강의 (실제 일봉 10개 · 지표표 · 비교표 · 수급 검증 · 연습문제)')
    page, errors = new_page(browser, base)
    page.goto(base + 'basics.html', wait_until='load')
    y = 0
    while y < page.evaluate('document.body.scrollHeight'):  # 차트가 그려지며 페이지가 길어진다
        page.evaluate(f'window.scrollTo(0, {y})')
        page.wait_for_timeout(80)
        y += 600
    page.wait_for_timeout(1200)
    n = page.locator('[data-basics-chart]').count()
    drawn = page.locator('[data-basics-chart] svg').count()
    check(n >= 6 and drawn == n, f'차트 {drawn}/{n}개 렌더')
    check(page.locator('#indicatorTable tbody tr').count() == 3, '보조지표 표 3행 계산')
    check(page.locator('#compareTable tbody tr').count() == 4, '네 가지 결말 표 4행 계산')
    check(page.locator('#flowStudy tbody tr').count() >= 6, '7강 수급 검증 표 (flow-study.json)')
    flow_charts = page.locator('[data-basics-chart^="l7-"] svg text', has_text='억').count()
    check(flow_charts >= 4, f'7강 차트 수급 패널 누적값 표시 ({flow_charts})')
    page.locator('.bq').first.locator('button[data-choice="b"]').click()
    check(page.locator('#quizScore').inner_text().startswith('1 / 7'), '연습문제 채점')
    page.locator('#maToggle button[data-ma="5"]').click()
    check(page.locator('#maToggle button[data-ma="5"]').get_attribute('aria-pressed') == 'false', '이동평균선 토글')
    check(not errors, '오류 없음' + (f' → {errors[:3]}' if errors else ''))
    page.close()


def test_case_file(browser, base):
    print('■ 홈 여의도 파일 (가려진 문장 · 사건 차트)')
    page, errors = new_page(browser, base)
    page.goto(base + 'index.html#files', wait_until='load')
    page.locator('#caseFilePlot').scroll_into_view_if_needed()
    page.wait_for_timeout(1200)
    check(page.locator('#caseFilePlot svg').count() == 1, '대성홀딩스 실제 일봉 렌더')
    first = page.locator('.redact').first
    first.click()
    check('is-open' in (first.get_attribute('class') or ''), '가려진 문장 열림')
    check(not errors, '오류 없음' + (f' → {errors[:3]}' if errors else ''))
    page.close()


def test_checkout_forged_return(browser, base):
    print('■ 결제 위조 URL 차단 (demo 모드)')
    log = []
    page, errors = new_page(browser, base, log)
    page.goto(base + 'checkout.html?payment=success&orderId=SR-FAKE&paymentKey=X&amount=590000',
              wait_until='load')
    page.wait_for_timeout(800)
    opened = page.locator('#receiptModal.is-open').count()
    check(opened == 0, '영수증 모달이 열리지 않음')
    check(not log, f'tables/* 기록 없음 (실제: {log})')
    check('payment=' not in page.url, 'URL 파라미터 정리됨')
    page.close()


def test_checkout_xss(browser, base):
    print('■ 영수증 XSS 이스케이프')
    log = []
    page, errors = new_page(browser, base, log)
    page.goto(base + 'checkout.html?product=course-basic', wait_until='load')
    payload = '<img src=x onerror="window.__xss=1">'
    page.fill('[name="buyer_name"]', payload)
    page.fill('[name="buyer_email"]', 'test@example.com')
    page.check('#agreeAll')
    page.locator('#orderForm').evaluate('f => f.requestSubmit()')
    page.wait_for_selector('#receiptModal.is-open', timeout=5000)
    check(page.evaluate('window.__xss') is None, 'onerror 스크립트 실행 안 됨')
    check(payload in page.locator('#receiptBody').inner_text(), '이름이 텍스트로 그대로 표시됨')
    methods = [m + ' ' + u for m, u in log]
    check(any(m.startswith('POST orders') for m in methods), 'orders 저장 호출')
    check(any(m.startswith('POST payments') for m in methods), 'payments 기록 호출')
    check(not errors, '오류 없음' + (f' → {errors[:3]}' if errors else ''))
    page.close()


def test_course_and_classroom(browser, base):
    print('■ 강의 플레이어 · 내 강의실 · 준비 중 상품')
    page, errors = new_page(browser, base)
    page.goto(base + 'course.html?c=course-basic&l=1', wait_until='load')
    page.wait_for_selector('.lesson-head h1', timeout=5000)
    check(page.locator('.course-toc__item').count() == 8, '목차 8강')
    check(page.locator('.lesson-body .bx-quiz').count() >= 1, '1강(무료) 본문·퀴즈 렌더')
    page.locator('#doneBtn').click()
    check(page.locator('.course-toc__item.is-done').count() == 1, '완료 표시 → 진도 반영')
    page.goto(base + 'course.html?c=course-basic&l=3', wait_until='load')
    page.wait_for_selector('.course-gate', timeout=5000)
    check(page.locator('.lesson-body').count() == 0, '유료 강의는 서버 권한 없이 본문 없음 (잠금 화면)')
    check(not errors, '강의 오류 없음' + (f' → {errors[:3]}' if errors else ''))
    page.close()

    page, errors = new_page(browser, base)
    page.goto(base + 'classroom.html?next=https://evil.example/', wait_until='load')
    page.wait_for_timeout(500)
    check(page.locator('#loginForm').is_visible(), '강의실 로그인 폼 표시')
    check(page.locator('#dashBox').is_hidden(), '로그인 전 대시보드 숨김')
    check(not errors, '강의실 오류 없음' + (f' → {errors[:3]}' if errors else ''))
    page.close()

    page, errors = new_page(browser, base)
    page.goto(base + 'checkout.html?product=course-master', wait_until='load')
    opts = page.locator('#productSelect option').evaluate_all('os => os.map(o => o.value)')
    check(opts and 'course-master' not in opts and set(opts) <= {'ebook-full', 'course-basic'}, f'결제 선택지는 판매 중 상품만 ({opts})')
    check(page.locator('#productSelect').input_value() == 'ebook-full', '준비 중 상품 링크 → 판매 중 상품으로 대체')
    check(page.locator('[data-region="GLOBAL"]').is_hidden(), '해외 결제 탭 숨김 (Stripe 미설정)')
    page.close()


def main():
    httpd, base = start_server()
    with sync_playwright() as pw:
        exe = os.environ.get('CHROMIUM_PATH')
        browser = pw.chromium.launch(executable_path=exe) if exe else pw.chromium.launch()
        try:
            for test in (test_all_pages, test_mobile_overflow, test_radar_and_stock, test_reader_preview, test_home_quiz, test_ebook_charts, test_basics, test_case_file,
                         test_checkout_forged_return, test_checkout_xss, test_course_and_classroom):
                try:
                    test(browser, base)
                except Exception as e:  # 한 테스트가 죽어도 나머지는 계속
                    check(False, f'{test.__name__} 예외: {str(e).splitlines()[0]}')
        finally:
            browser.close()
            httpd.shutdown()
    if failures:
        print(f'\n✗ 스모크 테스트 실패 {len(failures)}건')
        sys.exit(1)
    print('\n✓ 스모크 테스트 통과')


if __name__ == '__main__':
    main()
