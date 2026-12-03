/* ============================================================
   basics.js — 기초 강의 (basics.html) 전용
   · 실제 일봉 차트: data/cases/*.json 스냅샷 (tools/fetch_cases.py 가 이 파일의 real 정의를 읽는다)
   · 이동평균선 켜고 끄기, 골든/데드크로스, 날짜 주석
   · 보조지표(RSI·MACD·볼린저) 값을 실제 데이터에서 계산해 표로 보여준다
   · 연습문제 채점
   모든 숫자는 실제 일봉에서 계산하거나, tools 로 검증한 값만 문구에 쓴다.
   ============================================================ */
(function () {
  'use strict';

  const el = {
    charts: Array.from(document.querySelectorAll('[data-basics-chart]')),
    maToggle: document.getElementById('maToggle'),
    indicatorTable: document.getElementById('indicatorTable'),
    compareTable: document.getElementById('compareTable'),
    quiz: document.getElementById('basicsQuiz'),
    quizScore: document.getElementById('quizScore'),
    flowStudy: document.getElementById('flowStudy'),
    studyRefs: Array.from(document.querySelectorAll('[data-study]'))
  };
  if (!el.charts.length || !window.SR || !window.SR.candles) return;
  const C = window.SR.candles;

  /* ---------- 실제 사례 정의 (fetch_cases.py 가 이 형식을 읽음 — 한 줄로 유지) ---------- */
  const CASES = {
    nvda: { real: { id: 'nvda-2023', symbol: 'NVDA', name: '엔비디아', from: '2023-01-03', to: '2024-06-28' } },
    sec: { real: { id: 'sec-2024', symbol: '005930.KS', name: '삼성전자', from: '2024-03-04', to: '2024-11-29' } },
    smci: { real: { id: 'smci-2024', symbol: 'SMCI', name: '슈퍼마이크로', from: '2024-01-02', to: '2024-11-29' } },
    hdhe: { real: { id: 'hdhe-2023', symbol: '267260.KS', name: 'HD현대일렉트릭', from: '2023-03-02', to: '2024-03-29' } },
    hynix: { real: { id: 'skhynix-2023', symbol: '000660.KS', name: 'SK하이닉스', from: '2023-03-02', to: '2024-02-29' } },
    /* 7강 — 투자자별 순매수(매일경제 증권센터)가 함께 들어 있는 스냅샷 */
    naver25: { real: { id: 'naver-2025', symbol: '035420.KS', name: 'NAVER', from: '2025-01-02', to: '2025-07-31' } },
    hynix25: { real: { id: 'skhynix-2025', symbol: '000660.KS', name: 'SK하이닉스', from: '2025-03-04', to: '2025-09-30' } },
    rotem26: { real: { id: 'rotem-2026', symbol: '064350.KS', name: '현대로템', from: '2026-02-02', to: '2026-09-30' } },
    sec26: { real: { id: 'sec-2026', symbol: '005930.KS', name: '삼성전자', from: '2025-12-01', to: '2026-11-27' } }
  };

  /* ---------- 차트별 표시 설정 ---------- */
  const VIEWS = {
    'l1-nvda': { c: 'nvda', range: ['2023-04-03', '2023-07-31'], ma: [], showMarks: false,
      notes: [{ t: '2023-05-25', text: '+24.4% 갭 상승, 그러나 음봉' }, { t: '2023-06-07', text: '갭 위에서 멈춘 저점', below: true }] },
    'l2-sec': { c: 'sec', ma: [5, 20, 60, 120], cross: [20, 60], showMarks: false, toggle: true,
      notes: [{ t: '2024-07-11', text: '고점 88,800' }, { t: '2024-11-14', text: '저점 49,900', below: true }] },
    'l2-nvda': { c: 'nvda', ma: [20, 60], cross: [20, 60], showMarks: false,
      notes: [{ t: '2023-05-25', text: '실적 갭 상승' }] },
    'l3-hdhe': { c: 'hdhe', ma: [60], trend: true, showMarks: true,
      notes: [{ t: '2023-04-13', text: '거래량 6.1배 돌파' }] },
    'l3-smci': { c: 'smci', ma: [60], trend: ['2024-03-08', '2024-11-29'], showMarks: false,
      notes: [{ t: '2024-03-08', text: '고점' }, { t: '2024-08-28', text: '−19.0%', below: true }, { t: '2024-10-30', text: '감사인 사임 공시', below: true }] },
    'l4-hynix': { c: 'hynix', ma: [20, 60], showMarks: true,
      notes: [{ t: '2023-03-17', text: '첫 매집봉', below: true }] },
    'l7-naver': { c: 'naver25', ma: [20, 60], showMarks: true, flows: true,
      notes: [{ t: '2025-04-09', text: '저점 176,200', below: true }, { t: '2025-06-23', text: '고점 295,000' }] },
    'l7-hynix': { c: 'hynix25', ma: [20, 60], showMarks: true, flows: true,
      notes: [{ t: '2025-04-09', text: '4월 외국인 −2.6조 · 저점', below: true }, { t: '2025-06-26', text: '5~6월 외국인 +2.9조' }] },
    'l7-rotem': { c: 'rotem26', ma: [20, 60], showMarks: true, flows: true,
      notes: [{ t: '2026-04-30', text: '고점 282,000' }, { t: '2026-09-29', text: '외국인 순매수 중 −61%', below: true }] },
    'l7-sec': { c: 'sec26', ma: [20, 60], showMarks: true, flows: true,
      notes: [{ t: '2026-06-19', text: '고점 374,500' }, { t: '2026-11-27', text: '−52%', below: true }] }
  };

  /* ---------- 데이터 ---------- */
  const cache = {};
  function candlesOf(key) {
    if (!cache[key]) cache[key] = C.loadReal(CASES[key].real);
    return cache[key];
  }
  function slice(candles, range) {
    if (!range) return candles;
    return candles.filter((c) => c.t >= range[0] && c.t <= range[1]);
  }

  /* ---------- 차트 마운트 (화면에 들어올 때) ---------- */
  const mounted = {};
  function mountChart(host) {
    const id = host.dataset.basicsChart;
    const v = VIEWS[id];
    if (!v || host.dataset.mounted) return;
    host.dataset.mounted = '1';
    const plot = host.querySelector('[data-plot]');
    const height = window.innerWidth < 640 ? 270 : 340;
    plot.style.height = height + 'px';
    plot.textContent = '';
    candlesOf(v.c).then((candles) => {
      mounted[id] = C.mount(plot, slice(candles, v.range), {
        height: v.flows ? height + 90 : height, ma: v.ma.slice(), cross: v.cross, trend: v.trend || false,
        showMarks: v.showMarks, notes: v.notes, flows: v.flows ? (candles.flows || null) : null
      });
    }).catch(() => {
      const box = document.createElement('div');
      box.className = 'cchart__fail';
      box.textContent = CASES[v.c].real.name + ' 일봉을 불러오지 못했습니다. 새로고침해 주세요.';
      plot.appendChild(box);
    });
  }
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { mountChart(en.target); io.unobserve(en.target); } });
    }, { rootMargin: '300px 0px' });
    el.charts.forEach((h) => io.observe(h));
  } else {
    el.charts.forEach(mountChart);
  }

  /* ---------- 2강: 이동평균선 켜고 끄기 ---------- */
  if (el.maToggle) {
    el.maToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-ma]');
      if (!btn) return;
      const on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(on));
      const list = Array.from(el.maToggle.querySelectorAll('button[data-ma][aria-pressed="true"]'))
        .map((b) => Number(b.dataset.ma));
      const chart = mounted['l2-sec'];
      if (chart) chart.set({ ma: list, cross: list.includes(20) && list.includes(60) ? [20, 60] : null });
    });
  }

  /* ---------- 5강: 보조지표 ---------- */
  function ema(values, n) {
    const k = 2 / (n + 1);
    const out = [];
    values.forEach((v, i) => { out.push(i === 0 ? v : v * k + out[i - 1] * (1 - k)); });
    return out;
  }
  function rsi(closes, n) {
    const out = new Array(closes.length).fill(null);
    let gain = 0, loss = 0;
    for (let i = 1; i < closes.length; i++) {
      const d = closes[i] - closes[i - 1];
      const g = Math.max(d, 0), l = Math.max(-d, 0);
      if (i <= n) { gain += g; loss += l; if (i === n) { gain /= n; loss /= n; out[i] = 100 - 100 / (1 + gain / (loss || 1e-9)); } continue; }
      gain = (gain * (n - 1) + g) / n;
      loss = (loss * (n - 1) + l) / n;
      out[i] = 100 - 100 / (1 + gain / (loss || 1e-9));
    }
    return out;
  }
  function stdev(arr) {
    const m = arr.reduce((a, b) => a + b, 0) / arr.length;
    return Math.sqrt(arr.reduce((a, b) => a + (b - m) * (b - m), 0) / arr.length);
  }

  const fmt = (v, d) => (v == null || !isFinite(v) ? '—' : v.toLocaleString('ko-KR', { maximumFractionDigits: d, minimumFractionDigits: d }));
  function cell(tr, text, cls) {
    const td = document.createElement('td');
    td.textContent = text;
    if (cls) td.className = cls;
    tr.appendChild(td);
  }

  if (el.indicatorTable) {
    candlesOf('sec').then((candles) => {
      const closes = candles.map((c) => c.c);
      const r = rsi(closes, 14);
      const e26 = ema(closes, 26);
      const macd = ema(closes, 12).map((v, i) => v - e26[i]);
      const signal = ema(macd, 9);
      const ma20 = C.sma(closes, 20);
      const tbody = el.indicatorTable.querySelector('tbody');
      tbody.textContent = '';
      [['2024-07-11', '고점'], ['2024-08-05', '블랙먼데이'], ['2024-11-14', '저점']].forEach(([t, label]) => {
        const i = candles.findIndex((c) => c.t === t);
        if (i < 0) return;
        const sd = i >= 19 ? stdev(closes.slice(i - 19, i + 1)) : null;
        const upper = ma20[i] != null ? ma20[i] + 2 * sd : null;
        const lower = ma20[i] != null ? ma20[i] - 2 * sd : null;
        const pctB = upper != null ? (closes[i] - lower) / (upper - lower) : null;
        const tr = document.createElement('tr');
        cell(tr, t + ' (' + label + ')');
        cell(tr, fmt(closes[i], 0), 'num');
        cell(tr, fmt(r[i], 1), 'num ' + (r[i] >= 70 ? 'up' : r[i] <= 30 ? 'down' : ''));
        cell(tr, macd[i] >= signal[i] ? '시그널 위' : '시그널 아래', 'num');
        cell(tr, pctB == null ? '—' : (pctB > 1 ? '상단 밖' : pctB < 0 ? '하단 밖' : (pctB * 100).toFixed(0) + '%'), 'num');
        tbody.appendChild(tr);
      });
    }).catch(() => { /* 표는 비워 둔다 */ });
  }

  /* ---------- 6강: 같은 기준, 네 가지 결말 ---------- */
  if (el.compareTable) {
    const rowsDef = [['hynix', '국장'], ['sec', '국장'], ['nvda', '미국장'], ['smci', '미국장']];
    Promise.all(rowsDef.map(([k]) => candlesOf(k).catch(() => null))).then((list) => {
      const tbody = el.compareTable.querySelector('tbody');
      tbody.textContent = '';
      list.forEach((candles, n) => {
        if (!candles) return;
        const key = rowsDef[n][0];
        const rows = C.analyze(candles);
        const s = C.summary(rows);
        const ma60 = C.sma(rows.map((r) => r.c), 60);
        let above = 0, cnt = 0;
        rows.forEach((r, i) => { if (ma60[i] != null) { cnt++; if (r.c > ma60[i]) above++; } });
        const tr = document.createElement('tr');
        cell(tr, CASES[key].real.name + ' · ' + rowsDef[n][1]);
        cell(tr, CASES[key].real.from.slice(2, 7).replace('-', '.') + '~' + CASES[key].real.to.slice(2, 7).replace('-', '.'), 'num');
        cell(tr, (s.ret >= 0 ? '+' : '') + s.ret.toFixed(1) + '%', 'num ' + (s.ret >= 0 ? 'up' : 'down'));
        cell(tr, cnt ? Math.round(above / cnt * 100) + '%' : '—', 'num');
        cell(tr, s.accCount + ' / ' + s.distCount, 'num');
        tbody.appendChild(tr);
      });
    });
  }

  /* ---------- 7강: 수급 검증 통계 (data/study/flow-study.json — tools/flow_study.py 가 생성) ---------- */
  if (el.flowStudy || el.studyRefs.length) {
    fetch('data/study/flow-study.json').then((r) => r.json()).then((st) => {
      const byKey = {};
      st.groups.forEach((g) => { byKey[g.key] = g; });
      const pct = (v) => (v == null ? '—' : (v >= 0 ? '+' : '') + v.toFixed(2) + '%');
      if (el.flowStudy) {
        const tbody = el.flowStudy.querySelector('tbody');
        tbody.textContent = '';
        st.groups.forEach((g) => {
          const tr = document.createElement('tr');
          if (g.key === 'all') tr.className = 'is-base';
          if (g.key === 'acc_both_buy' || g.key === 'dist_smart_sell') tr.className = 'is-key';
          cell(tr, g.label);
          cell(tr, g.n.toLocaleString('ko-KR'), 'num');
          cell(tr, pct(g.avg), 'num ' + (g.avg > byKey.all.avg ? 'up' : 'down'));
          cell(tr, g.win == null ? '—' : g.win + '%', 'num');
          tbody.appendChild(tr);
        });
        const cap = el.flowStudy.querySelector('caption');
        if (cap) cap.textContent = '국장 ' + st.stocks.length + '종목 · ' + st.period[0] + ' ~ ' + st.period[1] +
          ' · 신호 다음 ' + st.horizon + '거래일 수익률 · ' + st.generated + ' 산출';
      }
      /* 본문 안의 숫자: <b data-study="acc_both_buy.avg"> */
      el.studyRefs.forEach((node) => {
        const [key, field] = node.dataset.study.split('.');
        const g = byKey[key];
        if (!g) return;
        node.textContent = field === 'avg' ? pct(g.avg) : field === 'win' ? g.win + '%' : field === 'n' ? g.n.toLocaleString('ko-KR') + '건' : '';
      });
    }).catch(() => { /* 표는 비워 둔다 */ });
  }

  /* ---------- 8강: 연습문제 ---------- */
  if (el.quiz) {
    const items = Array.from(el.quiz.querySelectorAll('.bq'));
    let right = 0, answered = 0;
    items.forEach((q) => {
      q.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-choice]');
        if (!btn || q.classList.contains('is-done')) return;
        q.classList.add('is-done');
        answered++;
        const ok = btn.dataset.choice === q.dataset.answer;
        if (ok) right++;
        btn.classList.add(ok ? 'is-right' : 'is-wrong');
        const correct = q.querySelector('button[data-choice="' + q.dataset.answer + '"]');
        if (correct) correct.classList.add('is-right');
        const exp = q.querySelector('.bq__exp');
        if (exp) exp.hidden = false;
        if (el.quizScore) el.quizScore.textContent = right + ' / ' + items.length + (answered === items.length ? ' — 완료' : '');
      });
    });
  }
})();
