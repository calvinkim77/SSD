/* ============================================================
   stock.js — 종목 상세: 캔들차트(매집봉 표시) + 지표 + 밸류에이션
   ============================================================ */
(function () {
  'use strict';

  const SR = window.SR;
  const params = new URLSearchParams(location.search);
  const code = params.get('code') || '000660';
  let stock = SR.market.get(code);
  let candles = [];
  let tech = null;
  let val = null;

  const isKR = () => (stock ? stock.market === 'kr' : true);

  /* ---------- 포맷 ---------- */
  function priceStr(v) {
    if (isKR()) return Math.round(v).toLocaleString('ko-KR');
    return (Math.round(v * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function flowStr(v) {
    const neg = v < 0;
    const abs = Math.abs(v);
    let s;
    if (isKR()) s = abs.toLocaleString('ko-KR') + '억';
    else s = '$' + (abs >= 1000 ? (abs / 1000).toFixed(1) + 'B' : abs + 'M');
    return (neg ? '-' : '+') + s.replace('$', isKR() ? '' : '$');
  }

  function volStr(v) {
    if (v >= 100000000) return (v / 100000000).toFixed(2) + '억';
    if (v >= 10000) return (v / 10000).toFixed(0) + '만';
    return String(v);
  }

  function capStr(c) {
    if (isKR()) {
      if (c >= 10000) return (c / 10000).toFixed(1) + '조원';
      return c.toLocaleString('ko-KR') + '억원';
    }
    return '$' + (c >= 1000 ? (c / 1000).toFixed(2) + 'T' : c.toFixed(1) + 'B');
  }

  function toneClass(tone) {
    return tone === 'good' ? 'pos' : tone === 'bad' ? 'neg' : tone === 'warn' ? '' : 'muted';
  }

  /* ---------- 종목 헤더 ---------- */
  function renderHead() {
    if (!stock) {
      document.getElementById('stockHead').innerHTML =
        '<h1>종목을 찾을 수 없습니다</h1><p>요청하신 코드 <b>' + escapeHtml(code) + '</b> 가 목록에 없습니다.</p>' +
        '<a href="radar.html" class="btn btn-primary" style="margin-top:18px">레이더로 돌아가기</a>';
      return;
    }

    document.getElementById('crumbCode').textContent = stock.code;
    document.title = stock.name + ' (' + stock.code + ') 수급 분석 | 수급 레이더';

    const chgClass = stock.chg >= 0 ? 'up' : 'down';
    const chgSign = stock.chg >= 0 ? '+' : '';
    const marketLabel = stock.market === 'kr' ? '국내 · KRX' : '해외 · US';
    const liveBadge = stock.live
      ? '<span class="chip chip--teal"><i class="fas fa-bolt" style="font-size:9px"></i> LIVE API</span>'
      : '<span class="chip">샘플 데이터</span>';

    document.getElementById('stockHead').innerHTML =
      '<div style="display:flex;flex-wrap:wrap;gap:18px;align-items:flex-start;justify-content:space-between">' +
        '<div style="flex:1 1 300px">' +
          '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px">' +
            liveBadge +
            '<span class="chip chip--violet">' + marketLabel + '</span>' +
            '<span class="chip">' + escapeHtml(stock.sector) + '</span>' +
            '<span class="phase phase--' + stock.phase + '">' + SR.phaseLabel[stock.phase] + '</span>' +
          '</div>' +
          '<h1 style="font-size:clamp(24px,3.6vw,36px)">' + escapeHtml(stock.name) +
            ' <span class="mono" style="font-size:15px;color:var(--muted-2);font-weight:400">' + escapeHtml(stock.code) + '</span>' +
          '</h1>' +
          '<div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:14px;margin-top:16px">' +
            '<span class="mono" style="font-size:34px;font-weight:700;letter-spacing:-0.02em">' + priceStr(stock.price) + '</span>' +
            '<span class="mono ' + chgClass + '" style="font-size:17px;font-weight:700">' + chgSign + stock.chg.toFixed(2) + '%</span>' +
            '<span style="font-size:12px;color:var(--muted-2)">기준일 ' + SR.market.asOf + '</span>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;flex-direction:column;gap:10px;align-items:flex-end">' +
          '<div style="text-align:right">' +
            '<span class="mono" style="font-size:11px;letter-spacing:.1em;color:var(--muted-2)">레이더 점수</span>' +
            '<div class="mono" style="font-size:38px;font-weight:700;line-height:1.1;color:' +
              (stock.phase >= 3 ? 'var(--teal)' : stock.phase === 2 ? 'var(--amber)' : 'var(--muted)') + '">' +
              stock.score + '<span style="font-size:15px;color:var(--muted-2)">/100</span></div>' +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
            '<a href="radar.html?market=' + stock.market + '" class="btn btn-ghost btn-sm"><i class="fas fa-list"></i> 목록</a>' +
            '<button class="btn btn-ghost btn-sm" id="watchBtn" type="button"><i class="far fa-star"></i> 관심</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- 차트 ---------- */
  let priceChart = null, volChart = null, scoreChart = null;

  function chartTheme() {
    return {
      grid: 'rgba(126,165,208,.08)',
      tick: '#63788F',
      font: { size: 10, family: 'JetBrains Mono' }
    };
  }

  function renderCharts() {
    if (!stock || !window.Chart) return;
    const th = chartTheme();
    const labels = candles.map((c) => c.t.slice(5));
    const closes = candles.map((c) => c.c);

    // 이동평균
    function ma(period) {
      return candles.map((_, i) => {
        if (i + 1 < period) return null;
        let s = 0;
        for (let j = i + 1 - period; j <= i; j++) s += candles[j].c;
        return s / period;
      });
    }
    const ma20 = ma(20);
    const ma60 = ma(60);

    // 캔들 (커스텀 그리기)
    const candlePlugin = {
      id: 'candles',
      afterDatasetsDraw(chart) {
        const { ctx, chartArea, scales } = chart;
        const x = scales.x;
        const y = scales.y;
        const bw = Math.max(2, Math.min(9, (chartArea.width / candles.length) * 0.62));
        ctx.save();
        candles.forEach((c, i) => {
          const px = x.getPixelForValue(i);
          const up = c.c >= c.o;
          const color = up ? '#FF5C6C' : '#4D8BFF';
          // 심지
          ctx.strokeStyle = c.acc ? '#33E5D0' : c.dist ? '#FFB020' : color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px, y.getPixelForValue(c.h));
          ctx.lineTo(px, y.getPixelForValue(c.l));
          ctx.stroke();
          // 몸통
          const yO = y.getPixelForValue(c.o);
          const yC = y.getPixelForValue(c.c);
          const top = Math.min(yO, yC);
          const h = Math.max(1, Math.abs(yC - yO));
          if (c.acc) {
            ctx.fillStyle = '#33E5D0';
          } else if (c.dist) {
            ctx.fillStyle = '#FFB020';
          } else {
            ctx.fillStyle = up ? 'rgba(255,92,108,.85)' : 'rgba(77,139,255,.85)';
          }
          ctx.fillRect(px - bw / 2, top, bw, h);
          // 매집봉 표식
          if (c.acc) {
            ctx.fillStyle = 'rgba(51,229,208,.9)';
            ctx.beginPath();
            const my = y.getPixelForValue(c.l) + 7;
            ctx.moveTo(px, my - 3);
            ctx.lineTo(px + 3, my + 2);
            ctx.lineTo(px - 3, my + 2);
            ctx.closePath();
            ctx.fill();
          }
        });
        ctx.restore();
      }
    };

    if (priceChart) priceChart.destroy();
    priceChart = new Chart(document.getElementById('priceChart').getContext('2d'), {
      type: 'line',
      data: {
        labels: labels,
        datasets: [
          { label: '종가', data: closes, borderColor: 'transparent', backgroundColor: 'transparent', pointRadius: 0, borderWidth: 0 },
          { label: 'MA20', data: ma20, borderColor: '#FFB020', borderWidth: 1.4, pointRadius: 0, tension: 0.15, spanGaps: true },
          { label: 'MA60', data: ma60, borderColor: '#9B7BFF', borderWidth: 1.4, pointRadius: 0, tension: 0.15, spanGaps: true }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(10,16,26,.97)',
            borderColor: 'rgba(126,165,208,.3)',
            borderWidth: 1,
            titleColor: '#E9F1F9',
            bodyColor: '#C2D3E4',
            padding: 12,
            callbacks: {
              title: (items) => candles[items[0].dataIndex].t,
              label: (item) => {
                const c = candles[item.dataIndex];
                if (item.datasetIndex !== 0) {
                  return item.raw === null ? '' : item.dataset.label + ' ' + priceStr(item.raw);
                }
                const tag = c.acc ? '  ★매집봉' : c.dist ? '  ⚠분산봉' : '';
                return [
                  '시 ' + priceStr(c.o) + '  고 ' + priceStr(c.h),
                  '저 ' + priceStr(c.l) + '  종 ' + priceStr(c.c),
                  '거래량 ' + volStr(c.v) + tag
                ];
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: th.tick, font: th.font, maxTicksLimit: 8, autoSkip: true }
          },
          y: {
            position: 'right',
            grid: { color: th.grid },
            ticks: { color: th.tick, font: th.font, callback: (v) => (isKR() ? Math.round(v).toLocaleString() : v.toFixed(1)) }
          }
        }
      },
      plugins: [candlePlugin]
    });

    // 거래량 차트
    const volColors = candles.map((c) => {
      if (c.acc) return 'rgba(51,229,208,.85)';
      if (c.dist) return 'rgba(255,176,32,.85)';
      return c.c >= c.o ? 'rgba(255,92,108,.5)' : 'rgba(77,139,255,.5)';
    });

    if (volChart) volChart.destroy();
    volChart = new Chart(document.getElementById('volChart').getContext('2d'), {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          label: '거래량',
          data: candles.map((c) => c.v),
          backgroundColor: volColors,
          borderWidth: 0,
          barPercentage: 1,
          categoryPercentage: 0.92
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(10,16,26,.97)',
            borderColor: 'rgba(126,165,208,.3)',
            borderWidth: 1,
            titleColor: '#E9F1F9',
            bodyColor: '#C2D3E4',
            callbacks: { label: (i) => '거래량 ' + volStr(i.raw) }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { display: false } },
          y: {
            position: 'right',
            grid: { color: th.grid },
            ticks: { color: th.tick, font: th.font, maxTicksLimit: 3, callback: (v) => volStr(v) }
          }
        }
      }
    });

    document.getElementById('chartMeta').textContent = SR.api.label() + ' · ' + candles.length + '거래일';
  }

  /* ---------- 지표 카드 ---------- */
  function renderIndicators() {
    const accRecent = candles.slice(-20).filter((c) => c.acc).length;
    const cards = [
      {
        label: '레이더 점수',
        value: stock.score,
        suffix: '/100',
        sub: SR.phaseShort[stock.phase],
        tone: stock.phase >= 3 ? 'teal' : stock.phase === 2 ? 'amber' : 'muted'
      },
      {
        label: '최근 20일 매집봉',
        value: accRecent,
        suffix: '회',
        sub: accRecent >= 2 ? '매집 신호 유효' : '신호 미약',
        tone: accRecent >= 2 ? 'teal' : 'muted'
      },
      {
        label: '거래량 배수',
        value: stock.volRatio.toFixed(2),
        suffix: 'x',
        sub: stock.volRatio >= 1.8 ? '평균 대비 급증' : stock.volRatio >= 1.2 ? '평균 상회' : '평균 이하',
        tone: stock.volRatio >= 1.8 ? 'teal' : 'muted'
      },
      {
        label: '연속 순매수',
        value: stock.days,
        suffix: '일',
        sub: stock.days >= 5 ? '누적 매집 구간' : stock.days >= 2 ? '초기 신호' : '신호 없음',
        tone: stock.days >= 5 ? 'teal' : stock.days >= 2 ? 'amber' : 'muted'
      }
    ];

    document.getElementById('indicatorCards').innerHTML = cards.map((c) =>
      '<div class="stat-box">' +
        '<span>' + c.label + '</span>' +
        '<b style="color:' + (c.tone === 'teal' ? 'var(--teal)' : c.tone === 'amber' ? 'var(--amber)' : 'var(--ink)') + '">' +
          c.value + '<em>' + c.suffix + '</em></b>' +
        '<span style="margin-top:6px;text-transform:none;letter-spacing:0;font-family:var(--font-sans);font-size:11.5px">' + c.sub + '</span>' +
      '</div>'
    ).join('');
  }

  /* ---------- 수급 근거 ---------- */
  function renderCaseNotes() {
    const notes = SR.market.caseNotes(stock, tech);
    const icons = { good: 'fa-circle-check', bad: 'fa-circle-exclamation', warn: 'fa-triangle-exclamation', neutral: 'fa-circle-info' };
    const colors = { good: 'var(--teal)', bad: 'var(--red)', warn: 'var(--amber)', neutral: 'var(--muted)' };

    document.getElementById('caseNotes').innerHTML = notes.map((n) =>
      '<div class="card" style="padding:16px 18px;display:flex;gap:12px;align-items:flex-start">' +
        '<i class="fas ' + (icons[n.tone] || icons.neutral) + '" style="color:' + (colors[n.tone] || colors.neutral) + ';margin-top:3px"></i>' +
        '<div><b style="font-size:13.5px;display:block;margin-bottom:4px">' + escapeHtml(n.t) + '</b>' +
        '<span style="font-size:12.5px;color:var(--muted);line-height:1.65">' + escapeHtml(n.d) + '</span></div>' +
      '</div>'
    ).join('');

    // 수급 테이블
    const rows = [
      ['외국인', stock.foreign5, stock.foreign5 > 0 ? '순매수 지속' : '순매도'],
      ['기관', stock.organ5, stock.organ5 > 0 ? '순매수 지속' : '순매도'],
      ['프로그램', Math.round(stock.foreign5 * 0.34), '차익·비차익 혼재']
    ];

    document.querySelector('#flowTable tbody').innerHTML = rows.map((r) => {
      const cls = r[1] >= 0 ? 'up' : 'down';
      const barW = Math.min(100, Math.abs(r[1]) / (isKR() ? 30 : 12));
      return '<tr>' +
        '<td><b style="font-size:13px">' + r[0] + '</b></td>' +
        '<td class="num ' + cls + '">' + flowStr(r[1]) + '</td>' +
        '<td><div class="score-cell"><div class="score-cell__bar"><i style="width:' + barW + '%;background:' +
          (r[1] >= 0 ? 'linear-gradient(90deg,#33E5D0,#4D8BFF)' : 'linear-gradient(90deg,#4D8BFF,#FF5C6C)') + '"></i></div>' +
          '<b style="font-size:11px;color:var(--muted)">' + r[2] + '</b></div></td>' +
      '</tr>';
    }).join('');
  }

  /* ---------- 밸류에이션 ---------- */
  function renderFundamentals() {
    val = SR.market.valuation(stock);

    const rows = [
      {
        k: 'PER (주가수익비율)',
        v: stock.per > 0 ? stock.per.toFixed(1) + '배' : '적자 (N/A)',
        e: stock.per > 0
          ? val.perGrade + (val.medPer ? ' (업종 중위 ' + val.medPer.toFixed(1) + '배)' : '')
          : '이익이 없어 PER 산출 불가',
        tone: val.perTone === 'good' ? 'pos' : val.perTone === 'bad' ? 'neg' : ''
      },
      { k: 'PBR (주가순자산비율)', v: stock.pbr ? stock.pbr.toFixed(2) + '배' : 'N/A', e: val.pbrGrade, tone: '' },
      { k: 'ROE (자기자본이익률)', v: stock.roe.toFixed(1) + '%', e: val.roeGrade, tone: stock.roe >= 10 ? 'pos' : stock.roe < 0 ? 'neg' : '' },
      { k: 'EPS 성장률 (YoY)', v: (stock.epsGrowth >= 0 ? '+' : '') + stock.epsGrowth + '%', e: stock.epsGrowth >= 20 ? '이익 성장 가속' : stock.epsGrowth >= 0 ? '완만한 성장' : '이익 감소', tone: stock.epsGrowth >= 20 ? 'pos' : stock.epsGrowth < 0 ? 'neg' : '' },
      { k: '배당수익률', v: stock.div > 0 ? stock.div.toFixed(1) + '%' : '무배당', e: stock.div >= 2 ? '배당 매력 있음' : stock.div > 0 ? '낮은 편' : '배당 없음', tone: '' },
      { k: '시가총액', v: capStr(stock.cap), e: isKR() ? (stock.cap >= 5000 ? '대형주' : '중소형주') : (stock.cap >= 50 ? 'Large Cap' : 'Mid/Small Cap'), tone: '' }
    ];

    document.querySelector('#fundTable tbody').innerHTML = rows.map((r) =>
      '<tr><td style="font-size:13px;color:var(--ink-soft)">' + r.k + '</td>' +
      '<td class="num"><b>' + r.v + '</b></td>' +
      '<td class="' + r.tone + '" style="font-size:12.5px">' + r.e + '</td></tr>'
    ).join('');
  }

  /* ---------- 기술적 분석 ---------- */
  function renderTechnicals() {
    const cards = [
      {
        icon: 'fa-arrow-trend-up',
        title: '추세 위치',
        main: tech.ma20 ? (stock.price > tech.ma20 ? '20일선 상회' : '20일선 하회') : '데이터 부족',
        desc: '종가 ' + priceStr(stock.price) + ' / MA20 ' + (tech.ma20 ? priceStr(tech.ma20) : '—') +
          ' / MA60 ' + (tech.ma60 ? priceStr(tech.ma60) : '—'),
        tone: tech.ma20 && stock.price > tech.ma20 ? 'good' : 'bad'
      },
      {
        icon: 'fa-gauge-high',
        title: '모멘텀 (RSI)',
        main: 'RSI ' + tech.rsi,
        desc: tech.rsi >= 70 ? '과열 구간 · 조정 가능성' : tech.rsi >= 50 ? '중립 이상 · 상승 우위' : tech.rsi >= 30 ? '중립 이하 · 관망' : '침체 구간 · 반등 후보',
        tone: tech.rsi >= 70 ? 'warn' : tech.rsi >= 50 ? 'good' : 'neutral'
      },
      {
        icon: 'fa-wave-square',
        title: 'MACD',
        main: tech.macdPos ? '양전환 (매수 우위)' : '음전환 (매도 우위)',
        desc: 'MACD ' + tech.macd + ' · 시그널 대비 ' + (tech.macdPos ? '상회' : '하회'),
        tone: tech.macdPos ? 'good' : 'bad'
      },
      {
        icon: 'fa-chart-simple',
        title: '볼린저밴드 위치',
        main: tech.bbPos.toFixed(0) + '%',
        desc: '하단 ' + priceStr(tech.bbLower) + ' ~ 상단 ' + priceStr(tech.bbUpper),
        tone: tech.bbPos >= 90 ? 'warn' : tech.bbPos >= 50 ? 'good' : 'neutral'
      },
      {
        icon: 'fa-ruler-combined',
        title: '변동성 (ATR)',
        main: priceStr(tech.atr),
        desc: 'ATR의 2배를 손절폭 기준으로 삼는 것이 일반적 (' + priceStr(tech.atr * 2) + ')',
        tone: 'neutral'
      },
      {
        icon: 'fa-toggle-on',
        title: '거래량 확인',
        main: '평균의 ' + tech.volVsAvg.toFixed(2) + '배',
        desc: '20일 평균 ' + volStr(tech.avgVol20) + ' · 당일 ' + volStr(tech.lastVol),
        tone: tech.volVsAvg >= 1.5 ? 'good' : 'neutral'
      }
    ].filter(Boolean);

    const toneColor = { good: 'var(--teal)', bad: 'var(--red)', warn: 'var(--amber)', neutral: 'var(--muted)' };

    document.getElementById('techCards').innerHTML = cards.map((c) =>
      '<div class="card" style="padding:20px">' +
        '<div style="display:flex;align-items:center;gap:9px;margin-bottom:12px">' +
          '<i class="fas ' + c.icon + '" style="color:' + (toneColor[c.tone] || toneColor.neutral) + ';font-size:13px"></i>' +
          '<span class="mono" style="font-size:10.5px;letter-spacing:.12em;color:var(--muted-2);text-transform:uppercase">' + c.title + '</span>' +
        '</div>' +
        '<b style="display:block;font-size:15.5px;font-family:var(--font-display);margin-bottom:8px;color:' +
          (toneColor[c.tone] || 'var(--ink)') + '">' + c.main + '</b>' +
        '<p style="font-size:12px;color:var(--muted);line-height:1.6">' + c.desc + '</p>' +
      '</div>'
    ).join('');

    const rows = [
      ['이동평균 (MA5 / MA20 / MA60)', [tech.ma5, tech.ma20, tech.ma60].map((v) => (v ? priceStr(v) : '—')).join(' / '), tech.ma20 && tech.ma5 > tech.ma20 ? '단기 정배열' : '단기 역배열', ''],
      ['52주(120일) 고가', priceStr(tech.high120), '고점 대비 ' + (((stock.price - tech.high120) / tech.high120) * 100).toFixed(1) + '%', ''],
      ['52주(120일) 저가', priceStr(tech.low120), '저점 대비 +' + (((stock.price - tech.low120) / tech.low120) * 100).toFixed(1) + '%', 'pos'],
      ['최근 20일 매집봉', tech.accCount + '회', tech.accCount >= 2 ? '세력 매집 신호 유효' : '신호 부족', tech.accCount >= 2 ? 'pos' : ''],
      ['최근 20일 분산봉', tech.distCount + '회', tech.distCount >= 1 ? '매도 물량 출회 주의' : '특이 신호 없음', tech.distCount >= 1 ? 'neg' : '']
    ];

    document.querySelector('#techTable tbody').innerHTML = rows.map((r) =>
      '<tr><td style="font-size:13px;color:var(--ink-soft)">' + r[0] + '</td>' +
      '<td class="num"><b>' + r[1] + '</b></td>' +
      '<td class="' + r[3] + '" style="font-size:12.5px">' + r[2] + '</td></tr>'
    ).join('');
  }

  /* ---------- 점수 분해 ---------- */
  function renderScoreBreakdown() {
    const isK = isKR();
    const flowScale = isK ? 2000 : 800;
    const daysN = Math.min(stock.days, 12) / 12;
    const flowN = Math.max(0, Math.min(1, (stock.foreign5 + stock.organ5) / flowScale));
    const volN = Math.max(0, Math.min(1, (stock.volRatio - 1) / 1.6));
    const bothN = (stock.foreign5 > 0 && stock.organ5 > 0) ? 1 : (stock.foreign5 > 0 ? 0.5 : 0);

    const parts = [
      { k: '연속 순매수 일수', w: 30, ratio: daysN, detail: stock.days + '일 / 12일' },
      { k: '순매수 금액 강도', w: 30, ratio: flowN, detail: flowStr(stock.foreign5 + stock.organ5) },
      { k: '거래량 배수', w: 20, ratio: volN, detail: stock.volRatio.toFixed(2) + 'x' },
      { k: '외국인·기관 동반', w: 20, ratio: bothN, detail: bothN === 1 ? '동반 순매수' : bothN === 0.5 ? '한쪽만' : '동반 순매도' }
    ];

    document.getElementById('scoreBreakdown').innerHTML = parts.map((p) => {
      const got = Math.round(p.w * p.ratio * 10) / 10;
      return '<div class="card" style="padding:16px 18px">' +
        '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px">' +
          '<b style="font-size:13.5px">' + p.k + '</b>' +
          '<span class="mono" style="font-size:12.5px;color:var(--teal)">' + got + ' / ' + p.w + '점</span>' +
        '</div>' +
        '<div class="score-cell__bar" style="height:6px"><i style="width:' + (p.ratio * 100) + '%"></i></div>' +
        '<span style="display:block;font-size:11.5px;color:var(--muted-2);margin-top:8px;font-family:var(--font-mono)">' + p.detail + '</span>' +
      '</div>';
    }).join('');

    if (scoreChart) scoreChart.destroy();
    if (!window.Chart) return;
    scoreChart = new Chart(document.getElementById('scoreChart').getContext('2d'), {
      type: 'radar',
      data: {
        labels: ['연속 일수', '금액 강도', '거래량', '동반 매수'],
        datasets: [{
          label: stock.name,
          data: [daysN * 100, flowN * 100, volN * 100, bothN * 100],
          borderColor: '#33E5D0',
          backgroundColor: 'rgba(51,229,208,.18)',
          borderWidth: 2,
          pointBackgroundColor: '#33E5D0',
          pointRadius: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(10,16,26,.97)',
            borderColor: 'rgba(126,165,208,.3)',
            borderWidth: 1,
            titleColor: '#E9F1F9',
            bodyColor: '#C2D3E4',
            callbacks: { label: (c) => c.label + ': ' + Math.round(c.raw) + '%' }
          }
        },
        scales: {
          r: {
            min: 0, max: 100,
            grid: { color: 'rgba(126,165,208,.12)' },
            angleLines: { color: 'rgba(126,165,208,.12)' },
            pointLabels: { color: '#8AA0B8', font: { size: 11 } },
            ticks: { display: false }
          }
        }
      }
    });
  }

  /* ---------- 동종업종 ---------- */
  function renderPeers() {
    const peers = SR.market.stocks
      .filter((s) => s.market === stock.market && s.sector === stock.sector && s.code !== stock.code)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    const list = peers.length ? peers : SR.market.stocks
      .filter((s) => s.market === stock.market && s.code !== stock.code)
      .sort((a, b) => b.score - a.score).slice(0, 6);

    document.querySelector('#peerTable tbody').innerHTML = list.map((s) => {
      const cls = s.chg >= 0 ? 'up' : 'down';
      return '<tr>' +
        '<td><a href="stock.html?code=' + encodeURIComponent(s.code) + '"><b style="font-size:13.5px">' + escapeHtml(s.name) + '</b>' +
          '<span class="mono" style="display:block;font-size:11px;color:var(--muted-2)">' + escapeHtml(s.code) + ' · ' + escapeHtml(s.sector) + '</span></a></td>' +
        '<td class="num">' + priceStr(s.price) + '</td>' +
        '<td class="num ' + cls + '">' + (s.chg >= 0 ? '+' : '') + s.chg.toFixed(2) + '%</td>' +
        '<td><div class="score-cell"><div class="score-cell__bar"><i style="width:' + s.score + '%"></i></div><b>' + s.score + '</b></div></td>' +
        '<td><span class="phase phase--' + s.phase + '">' + SR.phaseShort[s.phase] + '</span></td>' +
        '<td class="num">' + s.volRatio.toFixed(2) + 'x</td>' +
      '</tr>';
    }).join('');
  }

  /* ---------- 관심종목 ---------- */
  const WATCH_KEY = 'sr_watchlist_v1';

  function getWatch() {
    try { return JSON.parse(localStorage.getItem(WATCH_KEY) || '[]'); } catch (e) { return []; }
  }

  function bindWatch() {
    const btn = document.getElementById('watchBtn');
    if (!btn) return;
    const render = () => {
      const on = getWatch().indexOf(stock.code) >= 0;
      btn.innerHTML = '<i class="' + (on ? 'fas' : 'far') + ' fa-star" style="' + (on ? 'color:var(--amber)' : '') + '"></i> ' + (on ? '관심 등록됨' : '관심');
    };
    btn.addEventListener('click', () => {
      const list = getWatch();
      const i = list.indexOf(stock.code);
      if (i >= 0) list.splice(i, 1); else list.push(stock.code);
      try { localStorage.setItem(WATCH_KEY, JSON.stringify(list)); } catch (e) { /* 무시 */ }
      render();
      window.showToast(i >= 0 ? '관심종목에서 제거했습니다.' : '관심종목에 추가했습니다. (내 브라우저에 저장)');
    });
    render();
  }

  /* ---------- init ---------- */
  async function init() {
    if (!stock) { renderHead(); return; }
    renderHead();
    bindWatch();

    /* 1) 먼저 샘플 캔들로 즉시 렌더 — 빈 차트로 기다리지 않게 */
    const sample = await SR.api.fetchCandles(stock.code, 120);
    candles = sample.candles;
    tech = SR.market.technicals(candles);
    paintAll();
    setSource('DEMO DATA · ' + SR.market.asOf);

    /* 2) 실시간 캔들 도착하면 교체 (실제 거래량 기반 매집봉 판정) */
    if (SR.live && SR.live.fetchCandles) {
      try {
        const live = await SR.live.fetchCandles(stock.code, stock.market, 12);
        if (live && live.candles && live.candles.length >= 10) {
          candles = live.candles;
          tech = SR.market.technicals(candles);
          paintAll();
          setSource('LIVE · Yahoo Finance · ' + live.asOf + ' 종가');
        }
      } catch (err) {
        /* 실패하면 샘플 유지 — 이미 화면에 그려져 있음 */
      }
    }

    /* 실시간 시세가 갱신되면 헤더(현재가·등락률)를 다시 칠한다 */
    window.addEventListener('sr:quotes', () => {
      renderHead();
      bindWatch();
      renderFundamentals();
      renderTechnicals();
    });
  }

  function setSource(text) {
    const src = document.getElementById('dataSourceNote');
    if (src) src.textContent = text;
  }

  function paintAll() {
    renderCharts();
    renderIndicators();
    renderCaseNotes();
    renderFundamentals();
    renderTechnicals();
    renderScoreBreakdown();
    renderPeers();
  }

  init();
})();
