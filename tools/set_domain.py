#!/usr/bin/env python3
"""사이트 주소 일괄 변경 — canonical · og:url · sitemap.xml · robots.txt

    python3 tools/set_domain.py https://supply-radar.pages.dev
    python3 tools/set_domain.py https://www.example.co.kr      # 커스텀 도메인 연결 후

현재 주소는 index.html 의 <link rel="canonical"> 에서 읽는다.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = [*sorted(ROOT.glob('*.html')), ROOT / 'sitemap.xml', ROOT / 'robots.txt']


def current_origin():
    m = re.search(r'<link rel="canonical" href="(https://[^/"]+)/?', (ROOT / 'index.html').read_text(encoding='utf-8'))
    return m.group(1) if m else None


def main():
    if len(sys.argv) != 2 or not re.fullmatch(r'https://[a-z0-9.-]+\.[a-z]{2,}', sys.argv[1].rstrip('/')):
        raise SystemExit('사용법: python3 tools/set_domain.py https://도메인   (끝 / 없이)')
    new = sys.argv[1].rstrip('/')
    old = current_origin()
    if not old:
        raise SystemExit('index.html 에서 canonical 주소를 찾지 못함')
    if old == new:
        print('이미 ' + new)
        return
    n = 0
    for f in FILES:
        s = f.read_text(encoding='utf-8')
        if old in s:
            f.write_text(s.replace(old, new), encoding='utf-8')
            n += s.count(old)
    print(f'✓ {old} → {new}  ({n}곳)')


if __name__ == '__main__':
    main()
