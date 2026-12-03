#!/usr/bin/env python3
"""전자책 실제 사례 일봉 스냅샷 받기 (Yahoo Finance → data/cases/*.json)

    python3 tools/fetch_cases.py            # 원고의 실제 사례 전부
    python3 tools/fetch_cases.py hanmi-2023 # 하나만

content/ebook-full.js · js/basics.js · js/home.js 의 real: { id, symbol, name, from, to } 정의를 읽어
실제 일봉을 받아 저장하고 data/cases/index.json 목록을 갱신한다.
스냅샷이 있으면 전자책은 외부 시세 서버 없이 항상 같은 차트를 그린다 (js/candles.js loadReal).
네트워크가 query1.finance.yahoo.com 에 닿는 곳에서 실행한다. 표준 라이브러리만 사용.
"""
import datetime as dt
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'cases'
FLOWS = ROOT / 'research' / 'flows'
SPEC_RE = re.compile(r"real: \{ id: '([^']+)', symbol: '([^']+)', name: '([^']+)', from: '([\d-]+)', to: '([\d-]+)' \}")


def epoch(d):
    return int(dt.datetime.strptime(d, '%Y-%m-%d').replace(tzinfo=dt.timezone.utc).timestamp())


# Yahoo 의 한국 종목(.KS/.KQ) 거래량은 2023-02-27 이전 구간이 실제의 수백분의 1로 기록돼 있다
# (2026-12 실측: SK하이닉스 2023-02-24 거래량 11,917주 → 02-27 1,893,345주). 그 이전 기간은 받지 않는다.
KRX_VOLUME_OK_FROM = '2023-02-27'


def fetch(symbol, start, end):
    if symbol.endswith(('.KS', '.KQ')) and start < KRX_VOLUME_OK_FROM:
        raise RuntimeError(f'{start} 시작 — Yahoo 국내 종목 거래량은 {KRX_VOLUME_OK_FROM} 이전이 부정확함. 기간을 옮길 것')
    url = (f'https://query1.finance.yahoo.com/v8/finance/chart/{symbol}'
           f'?period1={epoch(start)}&period2={epoch(end) + 86400}&interval=1d')
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (supply-radar case snapshot)'})
    with urllib.request.urlopen(req, timeout=20) as res:
        data = json.load(res)
    r = data['chart']['result'][0]
    q = r['indicators']['quote'][0]
    out = []
    for i, ts in enumerate(r['timestamp']):
        o, h, l, c, v = q['open'][i], q['high'][i], q['low'][i], q['close'][i], q['volume'][i]
        if None in (o, h, l, c) or not v:
            continue
        day = dt.datetime.fromtimestamp(ts + 9 * 3600, dt.timezone.utc).strftime('%Y-%m-%d')
        out.append({'t': day, 'o': round(o, 2), 'h': round(h, 2), 'l': round(l, 2), 'c': round(c, 2), 'v': int(v)})
    if len(out) < 30:
        raise RuntimeError(f'{symbol}: 일봉 {len(out)}개뿐')
    vols = sorted(c['v'] for c in out)
    if vols[len(vols) // 10] * 50 < vols[len(vols) // 2]:
        raise RuntimeError(f'{symbol}: 거래량 분포가 비정상 (하위 10% × 50 < 중앙값) — 데이터 오류 의심')
    return out


def main():
    # 실제 사례 정의가 들어 있는 파일들 (전자책 원고 · 기초 강의 · 홈)
    sources = [ROOT / 'content' / 'ebook-full.js', ROOT / 'js' / 'basics.js', ROOT / 'js' / 'home.js']
    src = ''.join(p.read_text(encoding='utf-8') for p in sources if p.exists())
    specs = list(dict.fromkeys(SPEC_RE.findall(src)))
    only = set(sys.argv[1:])
    OUT.mkdir(parents=True, exist_ok=True)
    index_path = OUT / 'index.json'
    index = json.loads(index_path.read_text(encoding='utf-8')) if index_path.exists() else {'cases': []}
    have = set(index.get('cases', []))
    for cid, symbol, name, start, end in specs:
        if only and cid not in only:
            continue
        try:
            candles = fetch(symbol, start, end)
        except Exception as e:  # 하나 실패해도 나머지는 계속
            print(f'✗ {cid} ({name} {symbol}): {e}')
            continue
        snap = {
            'id': cid, 'symbol': symbol, 'name': name, 'from': start, 'to': end,
            'source': 'Yahoo Finance chart API (split-adjusted OHLCV)',
            'fetched': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%d'),
            'candles': candles
        }
        # 국내 종목: research/flows 의 투자자별 순매수 중 이 구간만 [개인, 외국인, 기관계] (단위 주)
        flows_path = FLOWS / f'{symbol.split(".")[0]}.json'
        if flows_path.exists():
            days = json.loads(flows_path.read_text(encoding='utf-8'))['days']
            part = {c['t']: days[c['t']][:3] for c in candles if c['t'] in days}
            if part:
                snap['flows'] = part
                snap['flows_source'] = '매일경제 증권센터 투자자별매매동향 (개인·외국인·기관계, 단위 주)'
        (OUT / f'{cid}.json').write_text(json.dumps(snap, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        have.add(cid)
        print(f'✓ {cid} {name} {start}~{end}: {len(candles)}봉' + (f' · 수급 {len(snap["flows"])}일' if 'flows' in snap else ''))
        time.sleep(1.5)
    index['cases'] = sorted(have)
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
