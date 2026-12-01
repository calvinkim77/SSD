#!/usr/bin/env python3
"""전자책 미리보기 원고 생성기.

    python3 tools/build_ebook_preview.py          # js/ebook-content.js 다시 생성
    python3 tools/build_ebook_preview.py --check  # 최신인지 확인만 (check_site.py 가 호출)

원본: content/ebook-full.js (전체 100p — 배포 시 functions/_middleware.js 가 차단)
결과: js/ebook-content.js  (1~PREVIEW 장은 본문 포함, 나머지 장은 제목·요약·절 목록만)
PREVIEW 장 수는 js/reader.js 의 PREVIEW_CHAPTERS 를 그대로 읽는다.

원고를 고칠 땐 content/ebook-full.js 만 고치고 이 스크립트를 실행한다.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'content' / 'ebook-full.js'
OUT = ROOT / 'js' / 'ebook-content.js'
READER = ROOT / 'js' / 'reader.js'


def preview_chapters():
    m = re.search(r'const PREVIEW_CHAPTERS = (\d+);', READER.read_text(encoding='utf-8'))
    if not m:
        raise SystemExit('js/reader.js 에서 PREVIEW_CHAPTERS 를 찾지 못함')
    return int(m.group(1))


def matching_bracket(s, start):
    """s[start] == '[' 에 대응하는 ']' 위치. JS 문자열·주석 안의 괄호는 무시한다."""
    depth, i, quote = 0, start, None
    while i < len(s):
        c = s[i]
        if quote:
            if c == '\\':
                i += 2
                continue
            if c == quote:
                quote = None
        elif c in '\'"`':
            quote = c
        elif s.startswith('/*', i):
            i = s.index('*/', i) + 2
            continue
        elif c == '[':
            depth += 1
        elif c == ']':
            depth -= 1
            if depth == 0:
                return i
        i += 1
    raise ValueError('괄호 짝이 맞지 않음')


def build():
    src = SRC.read_text(encoding='utf-8')
    keep = preview_chapters()
    out, pos = [], 0
    chapter_starts = [(m.start(), int(m.group(1))) for m in re.finditer(r'^      no: (\d+),$', src, re.M)]
    for m in re.finditer(r'blocks: \[', src):
        if m.start() < pos:
            continue
        ch = max((n for at, n in chapter_starts if at < m.start()), default=0)
        if ch <= keep:
            continue
        comma = src.rindex(',', 0, m.start())          # pages: '...' 뒤의 콤마부터
        end = matching_bracket(src, m.end() - 1) + 1  # blocks 배열 끝까지 삭제
        out.append(src[pos:comma])
        pos = end
    out.append(src[pos:])
    body = ''.join(out)
    header = (
        '/* ============================================================\n'
        '   ⚠ 자동 생성 파일 — 직접 고치지 마세요.\n'
        '   원본: content/ebook-full.js  →  python3 tools/build_ebook_preview.py\n'
        f'   무료 미리보기: 1–{keep}장 본문 + 나머지 장 목차(제목·요약·절)만 포함.\n'
        '   ============================================================ */\n'
    )
    return header + body


def main():
    text = build()
    if '--check' in sys.argv:
        current = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
        if current != text:
            print('js/ebook-content.js 가 content/ebook-full.js 와 다릅니다 → python3 tools/build_ebook_preview.py')
            sys.exit(1)
        return
    OUT.write_text(text, encoding='utf-8')
    print(f'✓ {OUT.relative_to(ROOT)} 생성 ({len(text):,}자, 원본 {SRC.stat().st_size:,}바이트)')


if __name__ == '__main__':
    main()
