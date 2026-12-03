/* ============================================================
   candles.js — 공용 일봉 차트 엔진 (SR.candles)
   전자책(read.html)과 홈의 "매집봉 찾기"(index.html)가 함께 쓴다. 외부 라이브러리 없음, SVG.

   · 한국식 색: 양봉 빨강(--red) / 음봉 파랑(--blue)
   · 이동평균선 5·20·60, 추세선(저점 회귀), 거래량 막대
   · 매집봉·분산봉 자동 판정 — 전자책 2.2절 조건 1–3 그대로
       매집봉: 거래량 배수 ≥ 1.7  AND  종가 위치 ≥ 0.7  AND  몸통 ≤ 3.5%
       분산봉: 거래량 배수 ≥ 1.7  AND  종가 위치 < 0.4
     (조건 4 가격대 반복은 차트에서 눈으로, 조건 5 수급 주체는 KRX 데이터로 확인)
   · 데이터 두 종류
       scenario(name)  : 개념도용 모식 일봉 (시드 고정 → 항상 같은 그림). 화면에 "개념도"로 표기.
       loadReal(spec)  : 실제 일봉. data/cases/{id}.json 스냅샷 → 자체 프록시(/api/yahoo) → 공개 프록시 순.
   ============================================================ */
(function () {
  'use strict';

  const SR = window.SR = window.SR || {};

  const RULE = { vol: 1.7, pos: 0.7, body: 3.5, distPos: 0.4 };

  /* ---------- 계산 ---------- */
  function sma(values, n) {
    const out = new Array(values.length).fill(null);
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      sum += values[i];
      if (i >= n) sum -= values[i - n];
      if (i >= n - 1) out[i] = sum / n;
    }
    return out;
  }

  /** 각 봉에 거래량 배수·종가 위치·몸통 비율·판정(acc/dist)을 붙인다 */
  function analyze(candles) {
    return candles.map((c, i) => {
      let avg = 0;
      let k = 0;
      for (let j = Math.max(0, i - 20); j < i; j++) { avg += candles[j].v; k++; }
      avg = k ? avg / k : c.v;
      const range = c.h - c.l;
      const volRatio = k >= 10 && avg > 0 ? c.v / avg : 0;
      const closePos = range > 0 ? (c.c - c.l) / range : 0.5;
      const body = c.o > 0 ? Math.abs(c.c - c.o) / c.o * 100 : 0;
      const acc = volRatio >= RULE.vol && closePos >= RULE.pos && body <= RULE.body;
      const dist = volRatio >= RULE.vol && closePos < RULE.distPos;
      return Object.assign({}, c, { volRatio, closePos, body, acc, dist });
    });
  }

  /** 저점(또는 고점) 선형회귀 추세선 → { a, b } (가격 = a + b·i) */
  function trendFit(candles, from, to, key) {
    let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = from; i <= to; i++) {
      const y = candles[i][key];
      n++; sx += i; sy += y; sxx += i * i; sxy += i * y;
    }
    const b = (n * sxy - sx * sy) / Math.max(1e-9, n * sxx - sx * sx);
    const a = (sy - b * sx) / n;
    /* 회귀선을 아래(저점) 또는 위(고점)로 평행이동해 지지·저항선이 되게 한다 */
    let shift = 0;
    for (let i = from; i <= to; i++) {
      const d = candles[i][key] - (a + b * i);
      shift = key === 'l' ? Math.min(shift, d) : Math.max(shift, d);
    }
    return { a: a + shift, b: b };
  }

  function summary(rows) {
    const first = rows[0];
    const last = rows[rows.length - 1];
    const accs = rows.filter((r) => r.acc);
    const dists = rows.filter((r) => r.dist);
    const peak = rows.reduce((m, r) => (r.volRatio > m.volRatio ? r : m), rows[0]);
    const hi = rows.reduce((m, r) => (r.h > m.h ? r : m), rows[0]);
    return {
      from: first.t, to: last.t, bars: rows.length,
      ret: (last.c / first.c - 1) * 100,
      accCount: accs.length, distCount: dists.length,
      firstAcc: accs[0] || null, peakVol: peak, high: hi,
      retAfterFirstAcc: accs[0] ? (last.c / accs[0].c - 1) * 100 : null
    };
  }

  /* ---------- 개념도 시나리오 (시드 고정) ---------- */
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return function () {
      s += 0x6D2B79F5;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* 구간: [봉 수, 하루 추세(%), 변동성(%), 거래량 배수] / 특수 봉: { 위치: 'acc'|'dist'|'fake'|'hot' } */
  const SCENARIOS = {
    accumulation: { seed: 11, start: 10000, segs: [[18, -0.45, 1.1, 1.1], [32, 0.02, 0.8, 0.7], [16, 0.75, 1.0, 1.15]],
      plants: { 22: 'acc', 29: 'acc', 37: 'acc', 44: 'acc', 51: 'hot' } },
    distribution: { seed: 23, start: 10000, segs: [[30, 0.55, 1.0, 1.0], [16, 0.0, 1.5, 1.4], [18, -0.6, 1.3, 1.1]],
      plants: { 33: 'dist', 38: 'dist', 43: 'dist' } },
    staircase: { seed: 37, start: 10000,
      segs: [[10, 0.7, 0.9, 1.2], [8, -0.25, 0.7, 0.6], [10, 0.75, 0.9, 1.2], [8, -0.2, 0.7, 0.6], [10, 0.7, 0.9, 1.2], [8, -0.25, 0.7, 0.6], [10, 0.65, 0.9, 1.15]],
      plants: { 18: 'acc', 36: 'acc', 54: 'acc' } },
    fake: { seed: 41, start: 10000, segs: [[24, -0.1, 0.9, 0.9], [8, 0.0, 0.9, 0.9], [24, -0.25, 1.0, 1.0]],
      plants: { 26: 'fake', 34: 'dist' } },
    divergence: { seed: 53, start: 10000, segs: [[16, -0.6, 1.2, 1.4], [12, -0.35, 1.0, 0.95], [12, -0.25, 0.9, 0.6], [16, 0.45, 0.9, 1.0]],
      plants: { 41: 'acc', 46: 'acc' } }
  };

  function scenario(name) {
    const sc = SCENARIOS[name];
    if (!sc) throw new Error('알 수 없는 시나리오: ' + name);
    const r = rng(sc.seed);
    const gauss = () => { let u = 0; for (let k = 0; k < 6; k++) u += r(); return (u - 3) / 1.2; };
    const base = 1000000;
    const out = [];
    let prev = sc.start;
    let idx = 0;
    sc.segs.forEach(([n, drift, vol, vm]) => {
      for (let k = 0; k < n; k++, idx++) {
        const kind = sc.plants[idx];
        let o = prev * (1 + gauss() * 0.003);
        let c, h, l, v;
        if (kind === 'acc') {         /* 작은 몸통 + 고가 마감 + 거래량 2배 안팎 */
          o = prev * (1 - 0.004); c = o * 1.022; h = c * 1.004; l = o * 0.986; v = base * (2.0 + r() * 0.5);
        } else if (kind === 'dist') { /* 대량 거래 + 저가 부근 마감 */
          o = prev * 1.006; h = o * 1.045; c = o * 0.992; l = c * 0.995; v = base * (2.3 + r() * 0.6);
        } else if (kind === 'fake') { /* 거래량 폭증 + 긴 윗꼬리 */
          o = prev * 1.004; h = o * 1.075; c = o * 1.012; l = o * 0.99; v = base * 3.4;
        } else if (kind === 'hot') {  /* 돌파 장대양봉 */
          o = prev * 1.005; c = o * 1.075; h = c * 1.008; l = o * 0.995; v = base * 2.9;
        } else {
          c = o * (1 + drift / 100 + gauss() * vol / 100);
          h = Math.max(o, c) * (1 + Math.abs(gauss()) * vol / 200);
          l = Math.min(o, c) * (1 - Math.abs(gauss()) * vol / 200);
          v = base * vm * (0.75 + r() * 0.4);
        }
        out.push({ t: 'D-' + 0, o: o, h: h, l: l, c: c, v: Math.round(v) });
        prev = c;
      }
    });
    out.forEach((c, i) => { c.t = i === out.length - 1 ? 'D' : 'D-' + (out.length - 1 - i); });
    return out;
  }

  /* ---------- 실제 시세 ---------- */
  function epoch(d) { return Math.floor(new Date(d + 'T00:00:00Z').getTime() / 1000); }

  function fromYahoo(json) {
    const res = json && json.chart && json.chart.result && json.chart.result[0];
    if (!res || !res.timestamp) throw new Error('시세 응답 형식이 다릅니다');
    const q = res.indicators.quote[0];
    const out = [];
    res.timestamp.forEach((ts, i) => {
      const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i], v = q.volume[i];
      if ([o, h, l, c].some((x) => x == null || !isFinite(x)) || !v) return;
      const d = new Date((ts + 9 * 3600) * 1000).toISOString().slice(0, 10);
      out.push({ t: d, o: o, h: h, l: l, c: c, v: v });
    });
    if (out.length < 30) throw new Error('일봉이 부족합니다');
    return out;
  }

  async function fetchText(url, ms) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    try {
      const res = await fetch(url, { signal: ctl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.text();
    } finally { clearTimeout(timer); }
  }

  const realCache = {};
  let manifest = null;
  /** data/cases/index.json — tools/fetch_cases.py 가 받아 둔 실제 일봉 스냅샷 목록 */
  function snapshots() {
    if (!manifest) {
      manifest = fetchText('data/cases/index.json', 4000)
        .then((t) => new Set((JSON.parse(t).cases || []).map(String)))
        .catch(() => new Set());
    }
    return manifest;
  }

  /** spec: { id, symbol, from, to } → Promise<candles> */
  function loadReal(spec) {
    if (realCache[spec.id]) return realCache[spec.id];
    realCache[spec.id] = (async () => {
      /* 1) 저장소에 저장된 스냅샷 (있으면 외부 호출 없이 항상 같은 차트) */
      if ((await snapshots()).has(spec.id)) {
        try {
          const snap = JSON.parse(await fetchText('data/cases/' + spec.id + '.json', 6000));
          if (Array.isArray(snap.candles) && snap.candles.length >= 30) {
            if (snap.flows) snap.candles.flows = snap.flows;   /* 투자자별 순매수 (있을 때만) */
            return snap.candles;
          }
        } catch (e) { /* 실시간으로 */ }
      }
      /* 2) 실시간: js/live.js 와 같은 프록시 체인 */
      const target = 'https://query1.finance.yahoo.com/v8/finance/chart/' + spec.symbol +
        '?period1=' + epoch(spec.from) + '&period2=' + (epoch(spec.to) + 86400) + '&interval=1d';
      const enc = encodeURIComponent(target);
      const urls = ['/api/yahoo?url=' + enc,
        'https://api.allorigins.win/raw?url=' + enc,
        'https://api.codetabs.com/v1/proxy/?quest=' + enc];
      let last = null;
      for (const u of urls) {
        try { return fromYahoo(JSON.parse(await fetchText(u, 12000))); } catch (e) { last = e; }
      }
      throw last || new Error('시세를 불러오지 못했습니다');
    })();
    realCache[spec.id].catch(() => { delete realCache[spec.id]; });
    return realCache[spec.id];
  }

  /* ---------- 렌더 ---------- */
  const NS = 'http://www.w3.org/2000/svg';
  function css(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }
  function fmtPrice(p) {
    if (p >= 1000) return Math.round(p).toLocaleString('ko-KR');
    return p >= 100 ? p.toFixed(1) : p.toFixed(2);
  }
  function fmtVol(v) {
    if (v >= 1e8) return (v / 1e8).toFixed(1) + '억주';
    if (v >= 1e4) return Math.round(v / 1e4).toLocaleString('ko-KR') + '만주';
    return Math.round(v).toLocaleString('ko-KR') + '주';
  }
  function niceTicks(min, max, count) {
    const span = max - min;
    const raw = span / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
    const out = [];
    for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(v);
    return out;
  }
  function el(tag, attrs, text) {
    const n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach((k) => n.setAttribute(k, attrs[k]));
    if (text != null) n.textContent = text;
    return n;
  }

  /**
   * 차트를 host 안에 그린다.
   * opts: { height, ma:[5,20,60], trend:true|[from,to], showMarks:true, selectable:false,
   *         onPick(i), selected:Set, labels:true }
   * 반환: { rows, redraw(), set(opts) }
   */
  function mount(host, candles, opts) {
    opts = Object.assign({ height: 340, ma: [5, 20, 60], trend: false, showMarks: true, labels: true }, opts || {});
    const rows = analyze(candles);
    /* 투자자별 순매수 (opts.flows = { 'YYYY-MM-DD': [개인, 외국인, 기관계, …] }, 단위 주)
       → 억원 환산(그날 종가) + 기간 누적. 조건 5: 그날 외국인 또는 기관 순매수면 flowOk */
    const flowCols = { ind: 0, frn: 1, inst: 2 };
    let flowSeries = null;
    if (opts.flows === true) opts.flows = candles.flows || null;   /* 스냅샷에 들어 있는 수급 사용 */
    if (opts.flows) {
      let cf = 0, ci = 0, have = 0;
      flowSeries = rows.map((r) => {
        const f = opts.flows[r.t];
        if (!f) return { cf: cf, ci: ci, has: false };
        have++;
        const won = (sh) => sh * r.c / 1e8;
        r.frn = won(f[flowCols.frn]); r.inst = won(f[flowCols.inst]); r.ind = won(f[flowCols.ind]);
        r.flowOk = f[flowCols.frn] > 0 || f[flowCols.inst] > 0;
        cf += r.frn; ci += r.inst;
        return { cf: cf, ci: ci, has: true };
      });
      if (!have) flowSeries = null;
    }
    const maColors = { 5: css('--teal', '#33E5D0'), 20: css('--amber', '#FFB020'), 60: css('--violet', '#9B7BFF'), 120: css('--muted', '#8AA0B8') };
    const closes = rows.map((r) => r.c);
    const maCache = {};
    const maOf = (n) => (maCache[n] = maCache[n] || sma(closes, n));
    /** 골든/데드크로스: opts.cross = [단기, 장기] (예: [20, 60]) */
    function crosses() {
      if (!opts.cross) return [];
      const a = maOf(opts.cross[0]), b = maOf(opts.cross[1]);
      const out = [];
      for (let i = 1; i < rows.length; i++) {
        if (a[i - 1] == null || b[i - 1] == null || a[i] == null || b[i] == null) continue;
        if (a[i - 1] <= b[i - 1] && a[i] > b[i]) out.push({ i: i, golden: true });
        if (a[i - 1] >= b[i - 1] && a[i] < b[i]) out.push({ i: i, golden: false });
      }
      return out;
    }
    let trend = null;
    if (opts.trend) {
      let range = Array.isArray(opts.trend) ? opts.trend.slice() : [0, rows.length - 1];
      /* 날짜로 지정한 구간 ['2024-03-08', '2024-11-29'] → 인덱스 */
      range = range.map((v, k) => {
        if (typeof v !== 'string') return v;
        const i = rows.findIndex((r) => r.t >= v);
        return i < 0 ? (k ? rows.length - 1 : 0) : i;
      });
      const key = rows[range[1]].c >= rows[range[0]].c ? 'l' : 'h';
      trend = Object.assign(trendFit(rows, range[0], range[1], key), { from: range[0], to: range[1], key: key });
    }

    host.classList.add('cchart__plot');
    host.style.height = opts.height + 'px';
    const tip = document.createElement('div');
    tip.className = 'cchart__tip';
    tip.hidden = true;

    let geo = null;

    function draw() {
      const W = host.clientWidth;
      const H = opts.height;
      if (!W) return;
      const n = rows.length;
      const pad = { l: 6, r: W < 480 ? 52 : 64, t: 12, b: 22 };
      const innerH = H - pad.t - pad.b;
      const fh = flowSeries ? innerH * 0.26 : 0;          /* 수급 패널 높이 */
      const ph = (innerH - fh) * 0.74;
      const vh = innerH - fh - ph - 10 - (fh ? 12 : 0);
      const step = (W - pad.l - pad.r) / n;
      const bw = Math.max(1.2, Math.min(14, step * 0.64));
      let lo = Infinity, hi = -Infinity;
      rows.forEach((r) => { lo = Math.min(lo, r.l); hi = Math.max(hi, r.h); });
      const span = hi - lo || 1;
      lo -= span * 0.06; hi += span * 0.08;
      const x = (i) => pad.l + (i + 0.5) * step;
      const y = (p) => pad.t + (hi - p) / (hi - lo) * ph;
      const vmax = Math.max.apply(null, rows.map((r) => r.v)) || 1;
      const vy0 = pad.t + ph + 10 + vh;
      const vy = (v) => vy0 - v / vmax * vh;
      geo = { x: x, step: step, pad: pad, n: n, W: W, y: y };

      const UP = css('--red', '#FF5C6C'), DOWN = css('--blue', '#4D8BFF');
      const ACC = css('--teal', '#33E5D0'), DIST = css('--amber', '#FFB020');
      const GRID = 'rgba(126,165,208,.12)', AX = css('--muted', '#8AA0B8');

      const svg = el('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'img' });
      /* 그리드 + 가격축 */
      niceTicks(lo, hi, 5).forEach((p) => {
        svg.appendChild(el('line', { x1: pad.l, x2: W - pad.r, y1: y(p), y2: y(p), stroke: GRID }));
        svg.appendChild(el('text', { x: W - pad.r + 6, y: y(p) + 4, fill: AX, 'font-size': 11, class: 'cchart__ax' }, fmtPrice(p)));
      });
      svg.appendChild(el('line', { x1: pad.l, x2: W - pad.r, y1: pad.t + ph + 5, y2: pad.t + ph + 5, stroke: GRID }));
      /* 날짜축 */
      const every = Math.max(1, Math.ceil(n / (W < 480 ? 4 : 7)));
      for (let i = 0; i < n; i += every) {
        const t = String(rows[i].t);
        const label = /^\d{4}-\d{2}-\d{2}$/.test(t) ? t.slice(2, 7).replace('-', '.') : t;
        svg.appendChild(el('text', { x: x(i), y: H - 6, fill: AX, 'font-size': 11, 'text-anchor': 'middle', class: 'cchart__ax' }, label));
      }
      /* 매집봉 배경 띠 (정답 공개 상태에서만) */
      const showMarks = opts.showMarks;
      if (showMarks) {
        rows.forEach((r, i) => {
          if (r.acc) svg.appendChild(el('rect', { x: x(i) - step / 2, y: pad.t, width: step, height: innerH, fill: ACC, opacity: 0.07 }));
        });
      }
      /* 선택 표시 (체험 모드) */
      if (opts.selected) {
        opts.selected.forEach((i) => {
          svg.appendChild(el('rect', { x: x(i) - step / 2 - 1, y: pad.t, width: step + 2, height: innerH, fill: 'none',
            stroke: css('--ink', '#E9F1F9'), 'stroke-width': 1.2, 'stroke-dasharray': '3 3', rx: 3 }));
        });
      }
      /* 거래량 */
      rows.forEach((r, i) => {
        const up = r.c >= r.o;
        const fill = showMarks && r.acc ? ACC : showMarks && r.dist ? DIST : up ? UP : DOWN;
        svg.appendChild(el('rect', { x: x(i) - bw / 2, y: vy(r.v), width: bw, height: Math.max(0.5, vy0 - vy(r.v)),
          fill: fill, opacity: showMarks && (r.acc || r.dist) ? 0.95 : 0.45 }));
      });
      /* 이동평균선 (opts.ma 가 바뀌면 다시 그린다) */
      (opts.ma || []).forEach((k) => {
        let d = '';
        maOf(k).forEach((v, i) => { if (v != null) d += (d ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); });
        if (d) svg.appendChild(el('path', { d: d, fill: 'none', stroke: maColors[k] || AX, 'stroke-width': 1.4, opacity: 0.9 }));
      });
      /* 추세선 */
      if (trend) {
        const tx1 = trend.from, tx2 = n - 1;
        svg.appendChild(el('line', { x1: x(tx1), y1: y(trend.a + trend.b * tx1), x2: x(tx2), y2: y(trend.a + trend.b * tx2),
          stroke: css('--ink-soft', '#C2D3E4'), 'stroke-width': 1.3, 'stroke-dasharray': '6 4' }));
      }
      /* 캔들 */
      rows.forEach((r, i) => {
        const up = r.c >= r.o;
        const col = up ? UP : DOWN;
        svg.appendChild(el('line', { x1: x(i), x2: x(i), y1: y(r.h), y2: y(r.l), stroke: col, 'stroke-width': 1 }));
        const top = y(Math.max(r.o, r.c));
        const bh = Math.max(1, Math.abs(y(r.o) - y(r.c)));
        svg.appendChild(el('rect', { x: x(i) - bw / 2, y: top, width: bw, height: bh, fill: col }));
      });
      /* 매집봉 ▲ / 분산봉 ▼ */
      if (showMarks) {
        rows.forEach((r, i) => {
          if (r.acc) {
            const yy = y(r.l) + 9;
            const hollow = flowSeries && r.flowOk === false;
            svg.appendChild(el('path', { d: 'M' + x(i) + ' ' + (yy - 5) + 'l5 8h-10z',
              fill: hollow ? 'none' : ACC, stroke: ACC, 'stroke-width': hollow ? 1.4 : 0 }));
          } else if (r.dist) {
            const yy = y(r.h) - 9;
            svg.appendChild(el('path', { d: 'M' + x(i) + ' ' + (yy + 5) + 'l5 -8h-10z', fill: DIST }));
          }
        });
      }
      /* 골든 ● / 데드 ● 크로스 */
      crosses().forEach((cx) => {
        const v = maOf(opts.cross[0])[cx.i];
        const col = cx.golden ? ACC : DIST;
        svg.appendChild(el('circle', { cx: x(cx.i), cy: y(v), r: 5, fill: 'none', stroke: col, 'stroke-width': 2 }));
        svg.appendChild(el('text', { x: x(cx.i), y: y(v) + (cx.golden ? 18 : -10), fill: col, 'font-size': 11, 'font-weight': 700,
          'text-anchor': 'middle', class: 'cchart__note' }, cx.golden ? '골든' : '데드'));
      });
      /* 날짜 주석: opts.notes = [{ t:'2023-05-25', text:'…', below:false }] */
      (opts.notes || []).forEach((nt, k) => {
        const i = rows.findIndex((r) => r.t === nt.t);
        if (i < 0) return;
        const r = rows[i];
        const below = !!nt.below;
        const yAnchor = below ? y(r.l) + 4 : y(r.h) - 4;
        const lift = 22 + (k % 2) * 16;
        const yText = below ? Math.min(pad.t + ph - 4, yAnchor + lift) : Math.max(pad.t + 12, yAnchor - lift);
        const tx = Math.min(Math.max(x(i), pad.l + 60), W - pad.r - 60);
        svg.appendChild(el('line', { x1: x(i), x2: x(i), y1: yAnchor, y2: yText + (below ? -12 : 4), stroke: css('--ink-soft', '#C2D3E4'), 'stroke-width': 1, opacity: 0.7 }));
        svg.appendChild(el('text', { x: tx, y: yText, fill: css('--ink', '#E9F1F9'), 'font-size': 12, 'font-weight': 600,
          'text-anchor': 'middle', class: 'cchart__note' }, nt.text));
      });
      /* 수급 패널: 외국인·기관 누적 순매수 (억원) */
      if (flowSeries) {
        const fy0 = vy0 + 12;
        const vals = flowSeries.flatMap((p) => [p.cf, p.ci]).concat([0]);
        let fmin = Math.min.apply(null, vals), fmax = Math.max.apply(null, vals);
        if (fmax - fmin < 1) { fmax += 1; fmin -= 1; }
        const fy = (v) => fy0 + (fmax - v) / (fmax - fmin) * fh;
        svg.appendChild(el('line', { x1: pad.l, x2: W - pad.r, y1: fy(0), y2: fy(0), stroke: GRID }));
        svg.appendChild(el('line', { x1: pad.l, x2: W - pad.r, y1: fy0 - 6, y2: fy0 - 6, stroke: GRID }));
        [['cf', css('--teal', '#33E5D0')], ['ci', css('--violet', '#9B7BFF')]].forEach(([k, col]) => {
          let d = '';
          flowSeries.forEach((p, i) => { d += (d ? 'L' : 'M') + x(i).toFixed(1) + ' ' + fy(p[k]).toFixed(1); });
          svg.appendChild(el('path', { d: d, fill: 'none', stroke: col, 'stroke-width': 1.6 }));
        });
        const last = flowSeries[flowSeries.length - 1];
        const fmt = (v) => (v >= 0 ? '+' : '') + Math.round(v).toLocaleString('ko-KR') + '억';
        svg.appendChild(el('text', { x: W - pad.r + 6, y: fy(last.cf) + 4, fill: css('--teal', '#33E5D0'), 'font-size': 11, class: 'cchart__ax' }, fmt(last.cf)));
        svg.appendChild(el('text', { x: W - pad.r + 6, y: fy(last.ci) + (Math.abs(fy(last.ci) - fy(last.cf)) < 12 ? 16 : 4), fill: css('--violet', '#9B7BFF'), 'font-size': 11, class: 'cchart__ax' }, fmt(last.ci)));
        svg.appendChild(el('text', { x: pad.l + 2, y: fy0 + 6, fill: AX, 'font-size': 11, class: 'cchart__ax' }, '누적 순매수'));
      }
      /* 커서 */
      const cursor = el('line', { x1: 0, x2: 0, y1: pad.t, y2: pad.t + innerH, stroke: AX, 'stroke-width': 1, opacity: 0 });
      svg.appendChild(cursor);
      geo.cursor = cursor;

      host.replaceChildren(svg, tip);
    }

    function idxAt(evt) {
      if (!geo) return -1;
      const rect = host.getBoundingClientRect();
      const px = evt.clientX - rect.left;
      const i = Math.floor((px - geo.pad.l) / geo.step);
      return i >= 0 && i < geo.n ? i : -1;
    }

    function showTip(i, evt) {
      if (i < 0) { tip.hidden = true; if (geo) geo.cursor.setAttribute('opacity', 0); return; }
      const r = rows[i];
      const verdict = !opts.showMarks ? '' : r.acc ? (r.flowOk === false ? '매집봉 △ (수급 미확인)' : '매집봉 ▲') : r.dist ? '분산봉 ▼' : '';
      tip.replaceChildren();
      const head = document.createElement('b');
      head.textContent = r.t + (verdict ? '  ·  ' + verdict : '');
      tip.appendChild(head);
      [
        ['시가 / 종가', fmtPrice(r.o) + ' → ' + fmtPrice(r.c)],
        ['고가 / 저가', fmtPrice(r.h) + ' / ' + fmtPrice(r.l)],
        ['거래량', fmtVol(r.v) + (r.volRatio ? ' (' + r.volRatio.toFixed(2) + '배)' : '')],
        ['종가 위치 · 몸통', r.closePos.toFixed(2) + ' · ' + r.body.toFixed(1) + '%']
      ].concat(r.frn == null ? [] : [
        ['외국인 · 기관', (r.frn >= 0 ? '+' : '') + r.frn.toFixed(0) + '억 · ' + (r.inst >= 0 ? '+' : '') + r.inst.toFixed(0) + '억'],
        ['개인', (r.ind >= 0 ? '+' : '') + r.ind.toFixed(0) + '억']
      ]).forEach((kv) => {
        const line = document.createElement('span');
        const k = document.createElement('em');
        k.textContent = kv[0];
        line.append(k, document.createTextNode(kv[1]));
        tip.appendChild(line);
      });
      tip.hidden = false;
      const rect = host.getBoundingClientRect();
      const px = evt.clientX - rect.left;
      tip.style.left = Math.min(Math.max(8, px + 14), rect.width - tip.offsetWidth - 8) + 'px';
      tip.style.top = '8px';
      geo.cursor.setAttribute('x1', geo.x(i));
      geo.cursor.setAttribute('x2', geo.x(i));
      geo.cursor.setAttribute('opacity', 0.5);
    }

    host.addEventListener('pointermove', (e) => showTip(idxAt(e), e));
    host.addEventListener('pointerleave', () => showTip(-1));
    if (opts.selectable) {
      host.style.cursor = 'pointer';
      host.addEventListener('click', (e) => {
        const i = idxAt(e);
        if (i >= 0 && opts.onPick) opts.onPick(i);
      });
    }

    const ro = new ResizeObserver(() => draw());
    ro.observe(host);
    draw();

    return {
      rows: rows,
      redraw: draw,
      set: function (next) { Object.assign(opts, next); draw(); }
    };
  }

  /** 범례 HTML (정적 문자열만 사용) */
  function legendHtml(ma, extra) {
    const items = [
      ['up', '양봉'], ['down', '음봉']
    ].concat((ma || []).map((n) => ['ma' + n, n + '일선']))
      .concat(extra || []);
    return '<div class="cchart__legend">' + items.map((it) =>
      '<span class="cchart__key cchart__key--' + it[0] + '">' + it[1] + '</span>').join('') + '</div>';
  }

  SR.candles = {
    RULE: RULE,
    analyze: analyze,
    sma: sma,
    summary: summary,
    scenario: scenario,
    scenarios: Object.keys(SCENARIOS),
    loadReal: loadReal,
    mount: mount,
    legendHtml: legendHtml,
    fmtPrice: fmtPrice
  };
})();
