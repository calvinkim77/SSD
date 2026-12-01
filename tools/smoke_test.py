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
    print('■ 13개 페이지 로드 (JS 오류·로컬 404 없어야 함)')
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
    page.goto(base + 'checkout.html?product=course-master', wait_until='load')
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


def main():
    httpd, base = start_server()
    with sync_playwright() as pw:
        exe = os.environ.get('CHROMIUM_PATH')
        browser = pw.chromium.launch(executable_path=exe) if exe else pw.chromium.launch()
        try:
            for test in (test_all_pages, test_mobile_overflow, test_radar_and_stock, test_reader_preview,
                         test_checkout_forged_return, test_checkout_xss):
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
