#!/usr/bin/env python3
"""종목별 투자자 일별 순매수(주식 수) 수집 → research/flows/{code}.json (비공개 — 배포 차단)

    python3 tools/fetch_flows.py 000660 005930            # 2024-12 ~ 오늘
    python3 tools/fetch_flows.py 000660 --from 2025-06-01

출처: 매일경제 증권센터 "투자자별매매동향 > 종목별동향" (신한투자증권 공개 페이지, 로그인 없음)
  https://open.shinhansec.com/goodicyber/mk/1206.jsp?code=000660&date1=YYYYMMDD&date2=YYYYMMDD
  - date1/date2 는 이 페이지의 조회 폼이 쓰는 정상 파라미터다.
  - 한 번에 최근 60행까지만 주므로 2개월 단위로 나눠 요청한다.
  - 보관 기간: 2024-12 중순 이후 (2026-12 확인). 그 이전은 빈 표가 온다.
  - robots.txt 없음(404). 요청 사이 3초 대기 — 상대 서버에 부담을 주지 않는다.

열 순서 (헤더 rowspan/colspan 해석, 개인+외국인+기관계+기타 ≈ 0 으로 검증):
  개인, 외국인계, 기관계, 증권, 투신, 은행, 종금, 보험, 기금(연기금), 기타법인
단위: 주(수량). 금액이 필요하면 그날 종가를 곱해 근사한다.
네이버(robots 금지)와 다음(직접 접근 차단)은 쓰지 않는다.
"""
import datetime as dt
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'research' / 'flows'   # 원천 전체는 비공개. 사이트에는 사례 구간만 (tools/fetch_cases.py)
URL = 'https://open.shinhansec.com/goodicyber/mk/1206.jsp?code={code}&date1={d1}&date2={d2}'
COLS = ['ind', 'frn', 'inst', 'sec', 'trust', 'bank', 'merch', 'ins', 'pension', 'other']
EARLIEST = '2024-12-01'
GAP_SEC = 3.0


def windows(start, end):
    d = dt.date.fromisoformat(start)
    stop = dt.date.fromisoformat(end)
    while d <= stop:
        nxt = (d.replace(day=1) + dt.timedelta(days=62)).replace(day=1)  # 두 달 뒤 1일
        yield d, min(stop, nxt - dt.timedelta(days=1))
        d = nxt


def parse(html):
    name = re.search(r'I&nbsp;&nbsp;(?:<[^>]+>)*\s*([^&<]+?)\s*(?:</[^>]+>)*&nbsp;\[', html)
    rows = {}
    for tr in re.split(r'<tr[^>]*>', html):
        cells = [re.sub(r'<[^>]+>|&nbsp;|\s+', '', c) for c in re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)]
        if len(cells) >= 11 and re.fullmatch(r'\d{4}/\d{2}/\d{2}', cells[0]):
            try:
                vals = [int(c.replace(',', '')) for c in cells[1:11]]
            except ValueError:
                continue
            if any(vals):  # 장중(당일 미확정) 0 행은 버린다
                rows[cells[0].replace('/', '-')] = vals
    return (name.group(1).strip() if name else ''), rows


def fetch(code, start, end):
    days, name = {}, ''
    for a, b in windows(max(start, EARLIEST), end):
        url = URL.format(code=code, d1=a.strftime('%Y%m%d'), d2=b.strftime('%Y%m%d'))
        req = urllib.request.Request(url, headers={'User-Agent': 'supply-radar research (education)'})
        for attempt in range(4):  # 연결이 끊기면 간격을 늘려 다시 (10 → 20 → 40초)
            try:
                with urllib.request.urlopen(req, timeout=25) as res:
                    html = res.read().decode('euc-kr', 'replace')
                break
            except OSError:
                if attempt == 3:
                    raise
                time.sleep(10 * 2 ** attempt)
        n, rows = parse(html)
        name = name or n
        days.update(rows)
        time.sleep(GAP_SEC)
    # 검증: 개인 + 외국인 + 기관계 + 기타 ≈ 0 (그날 거래량 대비 아주 작아야 한다)
    bad = [d for d, v in days.items() if abs(v[0] + v[1] + v[2] + v[9]) > max(5000, 0.02 * sum(abs(x) for x in v[:3]))]
    return name, dict(sorted(days.items())), bad


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    start = sys.argv[sys.argv.index('--from') + 1] if '--from' in sys.argv else EARLIEST
    if '--from' in sys.argv:
        args.remove(start)
    end = dt.date.today().isoformat()
    OUT.mkdir(parents=True, exist_ok=True)
    for code in args:
        try:
            name, days, bad = fetch(code, start, end)
        except Exception as e:
            print(f'✗ {code}: {e}')
            continue
        if not days:
            print(f'✗ {code}: 데이터 없음')
            continue
        (OUT / f'{code}.json').write_text(json.dumps({
            'code': code, 'name': name,
            'source': '매일경제 증권센터 투자자별매매동향 (open.shinhansec.com 1206)',
            'unit': 'shares', 'cols': COLS,
            'fetched': dt.date.today().isoformat(),
            'days': days
        }, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        first, last = next(iter(days)), next(reversed(days))
        print(f'✓ {code} {name}: {len(days)}일 ({first}~{last})' + (f' · 합계 불일치 {len(bad)}일' if bad else ''))


if __name__ == '__main__':
    main()
