#!/usr/bin/env python3
"""수급 검증 연구 — 매집봉·분산봉 × 외국인·기관 실제 순매수 → 20거래일 뒤 수익률

    python3 tools/flow_study.py          # research/flows/*.json 전 종목 → data/study/flow-study.json

· 일봉: Yahoo Finance (tools/fetch_cases.fetch 재사용, 2024-12 이후라 거래량 오류 구간 아님)
· 수급: research/flows/{code}.json (tools/fetch_flows.py, 매일경제 증권센터)
· 판정 기준: js/candles.js analyze() 와 동일 (거래량 배수는 직전 20일 평균, 최소 10일)
    매집봉: 거래량 ≥ 1.7배 · 종가 위치 ≥ 0.7 · 몸통 ≤ 3.5%
    분산봉: 거래량 ≥ 1.7배 · 종가 위치 < 0.4
· 결과는 사후 통계다. 미래 수익을 보장하지 않으며, 표본 기간(강세장)의 영향을 받는다.
"""
import datetime as dt
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_cases  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
FLOWS = ROOT / 'research' / 'flows'
STUDY = ROOT / 'data' / 'study' / 'flow-study.json'
HORIZON = 20
KQ = {'196170', '086520', '247540', '403870', '058470', '240810', '036930'}


def analyze(c):
    out = []
    for i, x in enumerate(c):
        prev = c[max(0, i - 20):i]
        avg = sum(p['v'] for p in prev) / len(prev) if prev else x['v']
        rng = x['h'] - x['l']
        vr = x['v'] / avg if len(prev) >= 10 and avg > 0 else 0
        pos = (x['c'] - x['l']) / rng if rng > 0 else 0.5
        body = abs(x['c'] - x['o']) / x['o'] * 100 if x['o'] > 0 else 0
        out.append(dict(x, vr=vr, acc=vr >= 1.7 and pos >= 0.7 and body <= 3.5, dist=vr >= 1.7 and pos < 0.4))
    return out


def summarize(arr):
    if not arr:
        return {'n': 0, 'avg': None, 'win': None}
    return {'n': len(arr), 'avg': round(sum(arr) / len(arr), 2), 'win': round(sum(1 for a in arr if a > 0) / len(arr) * 100)}


def main():
    groups = {k: [] for k in ('all', 'acc', 'acc_smart_buy', 'acc_both_buy', 'acc_smart_sell', 'dist', 'dist_smart_sell', 'dist_smart_buy')}
    names, first, last = [], None, None
    end = dt.date.today().isoformat()
    for fp in sorted(FLOWS.glob('[0-9]*.json')):
        meta = json.loads(fp.read_text(encoding='utf-8'))
        code, flows = meta['code'], meta['days']
        start = min(flows)
        sym = code + ('.KQ' if code in KQ else '.KS')
        try:
            candles = fetch_cases.fetch(sym, start, end)
        except Exception as e:
            print(f'✗ {code} 일봉: {e}')
            continue
        time.sleep(1.2)
        names.append(meta.get('name') or code)
        rows = analyze(candles)
        for i in range(20, len(rows) - HORIZON):
            r, f = rows[i], flows.get(rows[i]['t'])
            if not f:
                continue
            first = min(first or r['t'], r['t'])
            last = max(last or r['t'], r['t'])
            fwd = (rows[i + HORIZON]['c'] / r['c'] - 1) * 100
            smart = f[1] + f[2]
            groups['all'].append(fwd)
            if r['acc']:
                groups['acc'].append(fwd)
                (groups['acc_smart_buy'] if smart > 0 else groups['acc_smart_sell']).append(fwd)
                if f[1] > 0 and f[2] > 0:
                    groups['acc_both_buy'].append(fwd)
            if r['dist']:
                groups['dist'].append(fwd)
                (groups['dist_smart_sell'] if smart < 0 else groups['dist_smart_buy']).append(fwd)
    labels = {
        'all': '전체 거래일 (기준선)',
        'acc': '매집봉 (조건 1–3)',
        'acc_smart_buy': '매집봉 + 외국인·기관 합계 순매수',
        'acc_both_buy': '매집봉 + 외국인·기관 모두 순매수',
        'acc_smart_sell': '매집봉 + 외국인·기관 합계 순매도',
        'dist': '분산봉',
        'dist_smart_sell': '분산봉 + 외국인·기관 합계 순매도',
        'dist_smart_buy': '분산봉 + 외국인·기관 합계 순매수',
    }
    study = {
        'generated': dt.date.today().isoformat(),
        'horizon': HORIZON,
        'period': [first, last],
        'stocks': names,
        'note': '20거래일 뒤 종가 수익률의 단순 평균. 사후 통계이며 표본 기간의 시장 국면 영향을 받는다.',
        'groups': [dict(key=k, label=labels[k], **summarize(v)) for k, v in groups.items()],
    }
    STUDY.parent.mkdir(parents=True, exist_ok=True)
    STUDY.write_text(json.dumps(study, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    for g in study['groups']:
        print(f"{g['label']:<28} n={g['n']:<5} avg={g['avg']}% win={g['win']}%")
    print(f"종목 {len(names)}개 · 기간 {first} ~ {last}")


if __name__ == '__main__':
    main()
