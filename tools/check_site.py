#!/usr/bin/env python3
"""수급레이더 정적 검사 — HANDOFF.md 절대 규칙을 기계적으로 확인한다.

사용:  python3 tools/check_site.py          # 전체 결과 출력
       python3 tools/check_site.py --quiet  # 실패만 출력 (Claude Code 훅용)
       python3 tools/check_site.py --release  # 판매 개시 전: 사업자 정보·PG 설정까지 필수
종료 코드: 0 = 통과, 1 = 실패 (CI), --hook 일 때 실패는 2 (Claude Code 가 stderr 를 읽음)

외부 패키지 없이 표준 라이브러리만 쓴다 (규칙 1: 빌드 도구·npm 금지).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
QUIET = '--quiet' in sys.argv or '--hook' in sys.argv
HOOK = '--hook' in sys.argv
RELEASE = '--release' in sys.argv   # 판매 개시 전 검사: 사업자 정보·PG 키까지 요구

failures = []
passes = []


def fail(rule, msg):
    failures.append(f'[{rule}] {msg}')


def ok(rule, msg):
    passes.append(f'[{rule}] {msg}')


def read(p):
    return p.read_text(encoding='utf-8')


HTML = sorted(ROOT.glob('*.html'))
JS = sorted((ROOT / 'js').glob('*.js'))
CSS = sorted((ROOT / 'css').glob('*.css'))

# ---------------------------------------------------------------------------
# 규칙 6: 스크립트 로딩 순서 = 의존성. 의도적으로 바꿀 때만 이 표를 같이 고친다.
# ---------------------------------------------------------------------------
SCRIPT_ORDER = {
    'ai-semis.html': ['config', 'products', 'market', 'live', 'site'],
    'business.html': ['config', 'products', 'site'],
    'basics.html': ['candles', 'site', 'basics'],
    'checkout.html': ['config', 'products', 'pg', 'site', 'checkout'],
    'courses.html': ['products', 'site'],
    'ebook.html': ['products', 'site'],
    'index.html': ['config', 'products', 'market', 'live', 'candles', 'site', 'home'],
    'lectures.html': ['products', 'site', 'lectures'],
    'patterns.html': ['config', 'products', 'market', 'live', 'site'],
    'pricing.html': ['products', 'site'],
    'radar.html': ['config', 'products', 'market', 'live', 'supply-api', 'site', 'radar'],
    'read.html': ['ebook-content', 'candles', 'blocks', 'site', 'reader'],
    'course.html': ['candles', 'blocks', 'site', 'course'],
    'classroom.html': ['products', 'site', 'classroom'],
    'stock.html': ['config', 'products', 'market', 'supply-api', 'live', 'site', 'stock'],
    'support.html': ['products', 'site'],
}

# 규칙 2 예외: IIFE 가 아닌 기존 파일 (데이터/설정 파일). 새 파일은 여기에 넣지 말 것.
NON_IIFE_LEGACY = {'config.js', 'products.js', 'ebook-content.js'}

# 규칙 8: 샘플 수급값을 실데이터처럼 부르는 표현
FORBIDDEN_CLAIMS = [
    '실시간 수급', '실시간 외국인', '실시간 기관', '실시간 순매수',
    '실제 수급 데이터', 'KRX 실시간',
    'SUPPLY RADAR / LIVE',  # 하드코딩 샘플 수급값 카드에 LIVE 라벨 금지 (index.html 히어로)
]


def check_external_leftovers():
    for p in HTML + JS + CSS:
        if 'genspark.ai' in read(p):
            fail('cleanup', f'{p.name}: genspark.ai 스크립트/참조가 남아 있음')
    ok('cleanup', 'genspark 잔재 없음' if not any('genspark' in f for f in failures) else '')


def check_iife():
    for p in JS:
        if p.name in NON_IIFE_LEGACY:
            continue
        s = read(p)
        if not re.search(r"^\(function\s*\(\)\s*\{\s*\n\s*'use strict';", s, re.M):
            fail('rule2', f'js/{p.name}: (function () {{ \'use strict\'; ... }})(); IIFE 로 시작하지 않음')
        if not re.search(r'\}\)\(\);\s*$', s):
            fail('rule2', f'js/{p.name}: IIFE 가 }})(); 로 끝나지 않음')
        # 최상위 전역 선언 (IIFE 밖의 var/let/const/function)
        depth = 0
        for line in s.splitlines():
            stripped = line.strip()
            if depth == 0 and re.match(r'(var|let|const|function)\s', stripped):
                fail('rule2', f'js/{p.name}: IIFE 밖 전역 선언 → {stripped[:60]}')
            depth += line.count('{') - line.count('}')
    ok('rule2', 'JS IIFE 패턴 확인')


def check_script_tag_literal():
    for p in JS:
        if re.search(r'</script', read(p), re.I):
            fail('rule4', f'js/{p.name}: 문자열 안에 literal </script> 가 있음')
    for p in HTML:
        s = read(p)
        for m in re.finditer(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', s, re.S | re.I):
            if re.search(r'<script', m.group(1), re.I):
                fail('rule4', f'{p.name}: 인라인 스크립트 안에 <script 문자열이 있음')
    ok('rule4', 'literal </script> 없음')


def check_script_order():
    for p in HTML:
        got = re.findall(r'<script[^>]+src="js/([a-z0-9-]+)\.js"', read(p))
        want = SCRIPT_ORDER.get(p.name)
        if want is None:
            fail('rule6', f'{p.name}: SCRIPT_ORDER 표에 없는 새 페이지 — tools/check_site.py 에 순서를 등록할 것')
        elif got != want:
            fail('rule6', f'{p.name}: 스크립트 순서 변경됨\n      기대: {want}\n      실제: {got}')
    ok('rule6', '스크립트 로딩 순서 일치')


def check_disclaimer():
    for p in HTML:
        s = read(p)
        footer = re.search(r'<footer.*?</footer>', s, re.S)
        if footer:
            f = footer.group(0)
            if 'class="disclaimer"' not in f or '투자자문' not in f:
                fail('rule9', f'{p.name}: 푸터에 투자 위험 고지(.disclaimer, "투자자문") 가 없음')
        elif 'reader-cover__warn' not in s:
            fail('rule9', f'{p.name}: 푸터도 표지 경고도 없음')
    ok('rule9', '투자 위험 고지 존재')


def check_honesty():
    for p in HTML + JS:
        s = read(p)
        for phrase in FORBIDDEN_CLAIMS:
            if phrase in s:
                fail('rule8', f'{p.name}: "{phrase}" — 수급값은 샘플이다. 실데이터처럼 표기 금지')
    ok('rule8', '수급 실데이터 오표기 없음')


def check_local_links():
    for p in HTML:
        s = read(p)
        for ref in re.findall(r'(?:href|src)="([^"#?:]+)(?:[?#][^"]*)?"', s):
            if ref.startswith(('http', '//', 'mailto', 'tel', 'javascript', 'data')):
                continue
            if not (ROOT / ref).exists():
                fail('links', f'{p.name}: 없는 파일 참조 → {ref}')
    for p in JS:
        for ref in re.findall(r"""['"]((?:[a-z0-9-]+)\.html)(?:[?#][^'"]*)?['"]""", read(p)):
            if not (ROOT / ref).exists():
                fail('links', f'js/{p.name}: 없는 페이지 참조 → {ref}')
    # 전자책 딥링크: reader.js 의 secId 규칙 = 'sec-{장}-{절번호의 . 을 - 로}'  (예: 3.1절 → sec-3-3-1)
    book = read(ROOT / 'js' / 'ebook-content.js')
    anchors = set()
    for sec_no in re.findall(r"no:\s*'(\d+)\.(\d+)'", book):
        anchors.add(f'sec-{sec_no[0]}-{sec_no[0]}-{sec_no[1]}')
    anchors |= {f'ch-{n}' for n in re.findall(r'^\s{6}no:\s*(\d+),', book, re.M)}
    for p in HTML + JS:
        for a in re.findall(r'read\.html#([a-z0-9-]+)', read(p)):
            if a not in anchors:
                fail('links', f'{p.name}: read.html#{a} — 전자책에 없는 앵커')
    ok('links', '로컬 링크 정상')


def check_schema():
    schema_path = ROOT / 'docs' / 'tables-schema.json'
    if not schema_path.exists():
        fail('schema', 'docs/tables-schema.json 이 없음')
        return
    schema = json.loads(read(schema_path))
    sources = {
        'subscribers': ['js/site.js'],
        'inquiries': ['js/site.js'],
        'orders': ['js/checkout.js'],
        'payments': ['js/pg.js', 'js/checkout.js'],
    }
    for table, spec in schema['tables'].items():
        code = ''.join(read(ROOT / f) for f in sources.get(table, []))
        if f"tables/{table}" not in code:
            fail('schema', f'{table}: 코드에서 tables/{table} 호출을 찾지 못함')
        for field in spec['fields']:
            if not re.search(r'\b' + re.escape(field) + r'\s*:', code):
                fail('schema', f'{table}.{field}: 스키마엔 있으나 fetch body 에 없음 (스키마 또는 코드 동기화 필요)')
    # D1 마이그레이션 SQL 컬럼 = 스키마 필드 + id/created
    sql_path = ROOT / 'migrations' / '0001_init.sql'
    if sql_path.exists():
        sql = read(sql_path)
        for table, spec in schema['tables'].items():
            m = re.search(r'CREATE TABLE IF NOT EXISTS ' + table + r'\s*\((.*?)\n\);', sql, re.S)
            if not m:
                fail('schema', f'migrations/0001_init.sql 에 {table} 테이블이 없음')
                continue
            cols = set(re.findall(r'^\s*([a-z_]+)\s+(?:TEXT|INTEGER)', m.group(1), re.M))
            want = set(spec['fields']) | {'id', 'created'}
            if cols != want:
                fail('schema', f'{table}: SQL 컬럼 ≠ 스키마 — 누락 {sorted(want - cols)}, 초과 {sorted(cols - want)}')
    ok('schema', '테이블 스키마 ↔ fetch body ↔ D1 SQL 동기화')


# 가격은 js/products.js 와 아래 페이지의 정적 문구에 이중 관리된다 (README 5.2).
PRICE_PAGES = ['index.html', 'pricing.html', 'ebook.html', 'courses.html']
# products.js 에 없는 금액이지만 의도된 문구 (금액: 이유)
PRICE_EXTRA = {14000: 'ebook.html 세트 할인액 — checkout.js 에 세트 할인 로직이 없음 (운영자 확인 필요)'}


def check_prices():
    src = read(ROOT / 'js' / 'products.js')
    products = {}
    on_sale = set()
    for m in re.finditer(r"id:\s*'([a-z0-9-]+)'.*?price:\s*(\d+),\s*listPrice:\s*(\d+)", src, re.S):
        products[m.group(1)] = (int(m.group(2)), int(m.group(3)))
        if re.search(r"status:\s*'on'", m.group(0)):
            on_sale.add(m.group(1))
    if len(products) < 7:
        fail('price', f'js/products.js 에서 상품 가격을 {len(products)}개만 읽음 — 형식이 바뀌었으면 check_prices 를 고칠 것')
        return
    known = {v for pair in products.values() for v in pair} | set(PRICE_EXTRA)
    to_int = lambda s: int(s.replace(',', ''))
    for name in PRICE_PAGES:
        s = read(ROOT / name)
        for amt in re.findall(r'₩([\d,]+)', s):
            if to_int(amt) not in known:
                fail('price', f'{name}: ₩{amt} 가 js/products.js 의 어떤 가격과도 맞지 않음')
        # 구매 버튼: checkout.html?product=X ... ₩금액 → X 의 판매가와 같아야 함
        for pid, amt in re.findall(r'checkout\.html\?product=([a-z0-9-]+)"[^>]*>[^<]*₩([\d,]+)', s):
            if pid in products and pid not in on_sale:
                fail('price', f'{name}: 준비 중 상품 {pid} 에 구매 버튼이 있음 (status: on 만 판매)')
            if pid in products and to_int(amt) != products[pid][0]:
                fail('price', f'{name}: {pid} 구매 버튼 ₩{amt} ≠ products.js 판매가 ₩{products[pid][0]:,}')
    # 준비 중 상품으로 가는 결제 링크가 남아 있으면 안 된다 (모든 HTML·JS)
    for f in [*HTML, *sorted((ROOT / 'js').glob('*.js'))]:
        for pid in set(re.findall(r'checkout\.html\?product=([a-z0-9-]+)', read(f))):
            if pid in products and pid not in on_sale:
                fail('price', f'{f.relative_to(ROOT)}: 준비 중 상품 {pid} 로 가는 결제 링크 (status: on 만 판매)')
    # 서버 가격표 (functions/tables/[[path]].js CATALOG) — 결제 금액 검증에 쓰인다
    fn = ROOT / 'functions' / 'tables' / '[[path]].js'
    if fn.exists():
        server = {m.group(1): int(m.group(2)) for m in
                  re.finditer(r"'([a-z0-9-]+)':\s*\{\s*price:\s*(\d+)", read(fn))}
        if set(server) != on_sale:
            fail('price', f'functions CATALOG 상품 목록 ≠ products.js 판매 중(status: on): {sorted(set(server) ^ on_sale)}')
        for pid, price in server.items():
            if pid in products and products[pid][0] != price:
                fail('price', f'functions CATALOG {pid} ₩{price:,} ≠ products.js 판매가 ₩{products[pid][0]:,}')
    ok('price', '정적 가격 문구·서버 가격표 ↔ products.js 일치')


def check_study():
    """전자책·기초 강의에 적힌 수급 검증 숫자 ↔ data/study/flow-study.json"""
    p = ROOT / 'data' / 'study' / 'flow-study.json'
    if not p.exists():
        return
    g = {x['key']: x for x in json.loads(read(p))['groups']}
    book = read(ROOT / 'content' / 'ebook-full.js')
    m = re.search(r"조건 5를 실데이터로 검증하면', text: '(.*?)' \}", book)
    if m:
        t = m.group(1)
        for key in ('acc_both_buy', 'all', 'dist_smart_sell'):
            if f"{g[key]['avg']:+.2f}%" not in t:
                fail('study', f'전자책 2.2 DESK NOTE 의 {key} 평균이 flow-study.json({g[key]["avg"]:+.2f}%)과 다름 — 문구 갱신 필요')
        if f"{g['acc_both_buy']['n']}건" not in t:
            fail('study', 'acc_both_buy 건수가 flow-study.json 과 다름')
    if (ROOT / 'research').exists() and '/research/' not in read(ROOT / 'functions' / '_middleware.js'):
        fail('study', 'research/ (수급 원천 데이터)가 배포 차단 목록에 없음')
    ok('study', '수급 검증 숫자 ↔ flow-study.json 일치, 원천 데이터 비공개')


def check_domain():
    m = re.search(r'<link rel="canonical" href="(https://[^/"]+)/?', read(ROOT / 'index.html'))
    if not m:
        fail('domain', 'index.html 에 canonical 이 없음')
        return
    origin = m.group(1)
    for f in [*HTML, ROOT / 'sitemap.xml', ROOT / 'robots.txt']:
        s = read(f)
        if 'gensparksite' in s:
            fail('domain', f'{f.name}: 옛 Genspark 도메인이 남아 있음')
        for url in re.findall(r'(?:<loc>|Sitemap: |rel="canonical" href="|og:url" content=")(https?://[^/"<\s]+)', s):
            if url != origin:
                fail('domain', f'{f.name}: {url} ≠ canonical {origin} → python3 tools/set_domain.py {origin}')
    ok('domain', f'사이트 주소 일관 ({origin})')


def check_ebook_preview():
    import subprocess
    r = subprocess.run([sys.executable, str(ROOT / 'tools' / 'build_ebook_preview.py'), '--check'],
                       capture_output=True, text=True)
    if r.returncode != 0:
        fail('ebook', (r.stdout or r.stderr).strip())
    book = read(ROOT / 'js' / 'ebook-content.js')
    m = re.search(r'const PREVIEW_CHAPTERS = (\d+);', read(ROOT / 'js' / 'reader.js'))
    keep = int(m.group(1)) if m else 2
    # 공개 파일에 미리보기 밖 장의 본문 블록이 있으면 안 된다
    later = re.split(r'^      no: ' + str(keep + 1) + r',$', book, flags=re.M)
    if len(later) > 1 and 'blocks:' in later[1]:
        fail('ebook', f'js/ebook-content.js 에 {keep + 1}장 이후 본문(blocks)이 들어 있음 — 유료 원고 노출')
    # 실제 사례: id 중복 금지, 스냅샷 목록(index.json)의 파일 존재
    full = read(ROOT / 'content' / 'ebook-full.js')
    ids = re.findall(r"real: \{ id: '([^']+)'", full)
    other = ''.join(read(ROOT / 'js' / f) for f in ('basics.js', 'home.js') if (ROOT / 'js' / f).exists())
    used = set(ids) | set(re.findall(r"real: \{ id: '([^']+)'", other))
    if len(ids) != len(set(ids)):
        fail('ebook', f'실제 사례 id 중복: {sorted(i for i in ids if ids.count(i) > 1)}')
    idx = ROOT / 'data' / 'cases' / 'index.json'
    if idx.exists():
        for cid in json.loads(read(idx)).get('cases', []):
            if not (ROOT / 'data' / 'cases' / f'{cid}.json').exists():
                fail('ebook', f'data/cases/index.json 에 {cid} 가 있지만 파일이 없음')
            if cid not in used:
                fail('ebook', f'data/cases/{cid}.json 은 어디에서도 쓰지 않는 사례')
        for cid in used:
            if cid not in json.loads(read(idx)).get('cases', []):
                fail('ebook', f'{cid}: 스냅샷이 없음 → python3 tools/fetch_cases.py {cid}')
    ok('ebook', f'공개 원고는 1–{keep}장 본문만 포함, content/ebook-full.js 와 동기화')


def check_release():
    """판매 개시 요건 — 평소엔 안내만, --release 일 때 실패로 처리"""
    cfg = read(ROOT / 'js' / 'config.js')
    m = re.search(r'business:\s*\{(.*?)\n  \}', cfg, re.S)
    missing = []
    if m:
        for key, label in (('name', '상호'), ('owner', '대표자'), ('regNo', '사업자등록번호'),
                           ('mailOrderNo', '통신판매업 신고번호'), ('address', '주소'), ('email', '문의 이메일')):
            if re.search(key + r":\s*''", m.group(1)):
                missing.append(label)
    else:
        missing.append('business 블록')
    if re.search(r"provider:\s*'demo'", cfg):
        missing.append('PG(provider 가 demo)')
    if missing:
        msg = 'js/config.js 판매 개시 전 필수 항목 비어 있음: ' + ', '.join(missing)
        if RELEASE:
            fail('release', msg)
        elif not QUIET:
            print('! ' + msg + '  (python3 tools/check_site.py --release 로 확인)')
        return
    ok('release', '사업자 정보·PG 설정 채워짐')


def main():
    for fn in (check_external_leftovers, check_iife, check_script_tag_literal, check_script_order,
               check_disclaimer, check_honesty, check_local_links, check_schema, check_prices,
               check_ebook_preview, check_domain, check_study, check_release):
        fn()
    if failures:
        out = sys.stderr if HOOK else sys.stdout
        print(f'✗ 정적 검사 실패 {len(failures)}건 (tools/check_site.py)', file=out)
        for f in failures:
            print('  ' + f, file=out)
        sys.exit(2 if HOOK else 1)
    if not QUIET:
        for p in passes:
            if p.split('] ', 1)[1]:
                print('✓ ' + p)
        print(f'✓ 정적 검사 통과 — HTML {len(HTML)} · JS {len(JS)} · CSS {len(CSS)}')


if __name__ == '__main__':
    main()
