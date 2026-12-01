/* ============================================================
   radar.js — 스크리너 (100종목, 필터·정렬·검색·관심종목)
   데이터: js/market.js (내장) → js/supply-api.js (API 설정 시 교체)
   ============================================================ */
(function () {
  'use strict';

  const SR = window.SR;
  const WATCH_KEY = 'sr_watchlist_v1';

  const state = {
    market: 'kr',
    phase: 'all',
    sector: 'all',
    sort: 'score',
    keyword: '',
    watchOnly: false,
    rows: [],
    loading: true
  };

  const el = {
    tbody: document.querySelector('#radarTable tbody'),
    search: document.getElementById('searchInput'),
    phase: document.getElementById('phaseFilter'),
    sector: document.getElementById('sectorFilter'),
    sort: document.getElementById('sortBy'),
    watchToggle: document.getElementById('watchOnlyBtn'),
    count: document.getElementById('resultCount'),
    statTotal: document.getElementById('statTotal'),
    statStrong: document.getElementById('statStrong'),
    statAvg: document.getElementById('statAvg'),
    statSource: document.getElementById('statSource'),
    seg: document.querySelector('.seg[data-market-seg]'),
    distLabel: document.getElementById('distLabel')
  };

  let flowChart = null, phaseChart = null, sectorChart = null;

  /* ---------- 관심종목 ---------- */
  function getWatch() {
    try { return JSON.parse(localStorage.getItem(WATCH_KEY) || '[]'); } catch (e) { return []; }
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- 포맷 ---------- */
  function priceStr(v, market) {
    if (market === 'kr') return Math.round(v).toLocaleString('ko-KR');
    return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function flowStr(v, market) {
    const neg = v < 0;
    const abs = Math.abs(v);
    let s;
    if (market === 'kr') s = abs.toLocaleString('ko-KR') + '억';
    else s = '$' + (abs >= 1000 ? (abs / 1000).toFixed(2) + 'B' : abs + 'M');
    return (neg ? '-' : '+') + s;
  }

  /* ---------- 필터 ---------- */
  function filtered() {
    let rows = state.rows.slice();
    if (state.phase !== 'all') {
      const p = Number(state.phase);
      rows = rows.filter((r) => (p === 3 ? r.phase >= 3 : r.phase === p));
    }
    if (state.sector !== 'all') rows = rows.filter((r) => r.sector === state.sector);
    if (state.watchOnly) {
      const w = getWatch();
      rows = rows.filter((r) => w.indexOf(r.code) >= 0);
    }
    if (state.keyword) {
      const k = state.keyword.toLowerCase();
      rows = rows.filter((r) =>
        r.name.toLowerCase().includes(k) ||
        r.code.toLowerCase().includes(k) ||
        (r.sector || '').toLowerCase().includes(k)
      );
    }
    if (state.sort === 'chg') rows.sort((a, b) => b.chg - a.chg);
    else if (state.sort === 'vol') rows.sort((a, b) => b.volRatio - a.volRatio);
    else if (state.sort === 'days') rows.sort((a, b) => b.days - a.days);
    else if (state.sort === 'foreign') rows.sort((a, b) => b.foreign5 - a.foreign5);
    else if (state.sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    else rows.sort((a, b) => b.score - a.score);
    return rows;
  }

  /* ---------- 표 ---------- */
  function renderTable() {
    const rows = filtered();
    if (el.count) el.count.textContent = rows.length + ' / ' + state.rows.length;

    if (!rows.length) {
      el.tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:44px 14px;color:var(--muted-2)">' +
        (state.watchOnly ? '관심종목이 비어 있습니다. 종목 상세에서 ★ 버튼으로 추가해 보세요.' : '조건에 맞는 종목이 없습니다. 필터를 조정해 보세요.') +
        '</td></tr>';
      return;
    }

    const watch = getWatch();
    el.tbody.innerHTML = rows.map((r) => {
      const cls = r.chg >= 0 ? 'up' : 'down';
      const isWatched = watch.indexOf(r.code) >= 0;
      return '<tr>' +
        '<td><a href="stock.html?code=' + encodeURIComponent(r.code) + '" style="display:block">' +
          '<b style="font-size:13.5px">' + esc(r.name) + (isWatched ? ' <i class="fas fa-star" style="color:var(--amber);font-size:9px"></i>' : '') + '</b>' +
          '<span class="mono" style="display:block;font-size:11px;color:var(--muted-2)">' + esc(r.code) + ' · ' + esc(r.sector) + '</span>' +
        '</a></td>' +
        '<td class="num">' + priceStr(r.price, r.market) + '</td>' +
        '<td class="num ' + cls + '">' + (r.chg >= 0 ? '+' : '') + r.chg.toFixed(2) + '%</td>' +
        '<td><div class="score-cell"><div class="score-cell__bar"><i style="width:' + r.score + '%"></i></div><b>' + r.score + '</b></div></td>' +
        '<td><span class="phase phase--' + r.phase + '">' + SR.phaseShort[r.phase] + '</span></td>' +
        '<td class="num ' + (r.foreign5 < 0 ? 'down' : 'up') + '">' + flowStr(r.foreign5, r.market) + '</td>' +
        '<td class="num ' + (r.organ5 < 0 ? 'down' : 'up') + '">' + flowStr(r.organ5, r.market) + '</td>' +
        '<td class="num">' + r.volRatio.toFixed(2) + 'x</td>' +
        '<td class="num">' + (r.days ? r.days + '일' : '—') + '</td>' +
        '<td class="num" style="font-size:11.5px;color:var(--muted-2)">' + (r.per > 0 ? r.per.toFixed(1) : '—') + '</td>' +
      '</tr>';
    }).join('');
  }

  /* ---------- 통계 ---------- */
  function renderStats() {
    const base = state.rows;
    const strong = base.filter((r) => r.phase >= 3).length;
    const avg = base.length ? Math.round(base.reduce((a, r) => a + r.score, 0) / base.length) : 0;
    if (el.statTotal) el.statTotal.innerHTML = base.length.toLocaleString() + '<em>종목</em>';
    if (el.statStrong) el.statStrong.innerHTML = strong + '<em>종목</em>';
    if (el.statAvg) el.statAvg.innerHTML = avg + '<em>점</em>';
    if (el.statSource) {
      const remote = SR.api.status.source === 'remote';
      el.statSource.textContent = (remote ? 'LIVE API' : '샘플') + ' · ' + SR.market.asOf;
    }
  }

  /* ---------- 차트 ---------- */
  function tooltipBase() {
    return {
      backgroundColor: 'rgba(10,16,26,.97)',
      borderColor: 'rgba(126,165,208,.3)',
      borderWidth: 1,
      titleColor: '#E9F1F9',
      bodyColor: '#C2D3E4',
      padding: 12
    };
  }

  function renderFlowChart() {
    const canvas = document.getElementById('flowChart');
    if (!canvas || !window.Chart) return;

    const top = state.rows.slice()
      .sort((a, b) => (b.foreign5 + b.organ5) - (a.foreign5 + a.organ5))
      .slice(0, 8);

    if (flowChart) flowChart.destroy();
    flowChart = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: top.map((s) => s.name),
        datasets: [
          { label: '외국인', data: top.map((s) => s.foreign5), backgroundColor: 'rgba(51,229,208,.85)', borderRadius: 3 },
          { label: '기관', data: top.map((s) => s.organ5), backgroundColor: 'rgba(77,139,255,.8)', borderRadius: 3 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: '#8AA0B8', font: { size: 11 }, boxWidth: 9, boxHeight: 9, usePointStyle: true, pointStyle: 'circle' } },
          tooltip: Object.assign(tooltipBase(), {
            callbacks: {
              label: (c) => c.dataset.label + ' ' + (c.raw >= 0 ? '+' : '') + Number(c.raw).toLocaleString() +
                (state.market === 'kr' ? '억원' : '백만달러')
            }
          })
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#63788F', font: { size: 10 }, maxRotation: 40, minRotation: 30 } },
          y: { grid: { color: 'rgba(126,165,208,.08)' }, ticks: { color: '#63788F', font: { size: 10, family: 'JetBrains Mono' } } }
        }
      }
    });
  }

  function renderPhaseChart() {
    const canvas = document.getElementById('phaseChart');
    if (!canvas || !window.Chart) return;
    const counts = [1, 2, 3, 4].map((p) => state.rows.filter((r) => r.phase === p).length);

    if (phaseChart) phaseChart.destroy();
    phaseChart = new Chart(canvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels: ['관망', '초기 매집', '본격 매집', '과열 경계'],
        datasets: [{
          data: counts,
          backgroundColor: ['#4D6B8A', '#4D8BFF', '#33E5D0', '#FFB020'],
          borderColor: 'rgba(6,9,15,.9)',
          borderWidth: 3,
          hoverOffset: 8
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: '#8AA0B8', font: { size: 11 }, boxWidth: 9, boxHeight: 9, usePointStyle: true, pointStyle: 'circle', padding: 12 }
          },
          tooltip: Object.assign(tooltipBase(), { callbacks: { label: (c) => ' ' + c.label + ': ' + c.parsed + '종목' } })
        }
      }
    });
  }

  function renderSectorChart() {
    const canvas = document.getElementById('sectorChart');
    if (!canvas || !window.Chart) return;

    const map = {};
    state.rows.forEach((r) => {
      if (!map[r.sector]) map[r.sector] = { sum: 0, n: 0 };
      map[r.sector].sum += r.score;
      map[r.sector].n += 1;
    });
    const arr = Object.keys(map)
      .map((k) => ({ k: k, avg: Math.round(map[k].sum / map[k].n), n: map[k].n }))
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 10);

    if (sectorChart) sectorChart.destroy();
    sectorChart = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: arr.map((a) => a.k),
        datasets: [{
          label: '평균 레이더 점수',
          data: arr.map((a) => a.avg),
          backgroundColor: 'rgba(155,123,255,.75)',
          borderRadius: 3
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: Object.assign(tooltipBase(), {
            callbacks: { label: (c) => '평균 ' + c.raw + '점 · ' + arr[c.dataIndex].n + '종목' }
          })
        },
        scales: {
          x: { min: 0, max: 100, grid: { color: 'rgba(126,165,208,.08)' }, ticks: { color: '#63788F', font: { size: 10 } } },
          y: { grid: { display: false }, ticks: { color: '#8AA0B8', font: { size: 10.5 } } }
        }
      }
    });
  }

  /* ---------- 업종 셀렉트 ---------- */
  function fillSectors() {
    if (!el.sector) return;
    const sectors = SR.market.sectors(state.market);
    el.sector.innerHTML = '<option value="all">전체 업종</option>' +
      sectors.map((s) => '<option value="' + esc(s) + '">' + esc(s) + '</option>').join('');
    state.sector = 'all';
  }

  /* ---------- 이벤트 ---------- */
  function bind() {
    if (el.seg) {
      el.seg.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-market]');
        if (!btn) return;
        Array.from(el.seg.children).forEach((b) => {
          b.classList.remove('is-active');
          b.setAttribute('aria-selected', 'false');
        });
        btn.classList.add('is-active');
        btn.setAttribute('aria-selected', 'true');
        state.market = btn.dataset.market;
        if (el.distLabel) el.distLabel.textContent = state.market === 'kr' ? '국내' : '해외';
        load();
      });
    }
    if (el.phase) el.phase.addEventListener('change', () => { state.phase = el.phase.value; renderTable(); });
    if (el.sector) el.sector.addEventListener('change', () => { state.sector = el.sector.value; renderTable(); });
    if (el.sort) el.sort.addEventListener('change', () => { state.sort = el.sort.value; renderTable(); });
    if (el.search) el.search.addEventListener('input', () => { state.keyword = el.search.value.trim(); renderTable(); });
    if (el.watchToggle) {
      el.watchToggle.addEventListener('click', () => {
        state.watchOnly = !state.watchOnly;
        el.watchToggle.classList.toggle('is-active', state.watchOnly);
        el.watchToggle.innerHTML = '<i class="' + (state.watchOnly ? 'fas' : 'far') + ' fa-star"></i> 관심종목';
        renderTable();
      });
    }
  }

  /* ---------- 로드 ---------- */
  async function load() {
    state.loading = true;
    if (el.tbody) {
      el.tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:44px;color:var(--muted-2)">' +
        '<i class="fas fa-circle-notch fa-spin"></i> 데이터를 불러오는 중…</td></tr>';
    }
    const rows = await SR.api.fetchStocks(state.market);
    state.rows = rows;
    state.loading = false;
    fillSectors();
    renderTable();
    renderStats();
    renderFlowChart();
    renderPhaseChart();
    renderSectorChart();
  }

  /* ---------- 실시간 시세 반영 ----------
     live.js 가 market.js 종목 객체를 직접 갱신하므로
     이벤트만 받아 다시 그리면 됩니다. */
  let liveFlash = 0;
  window.addEventListener('sr:quotes', () => {
    if (state.loading) return;
    if (!state.rows.length) return;
    renderTable();
    renderStats();
    renderFlowChart();
    renderPhaseChart();
    renderSectorChart();

    /* 갱신된 행에 짧은 플래시 효과 */
    clearTimeout(liveFlash);
    liveFlash = setTimeout(() => {
      if (!el.tbody) return;
      Array.from(el.tbody.querySelectorAll('tr')).slice(0, 12).forEach((tr) => {
        tr.classList.add('quote-flash');
        setTimeout(() => tr.classList.remove('quote-flash'), 1200);
      });
    }, 60);
  });

  /* ---------- init ---------- */
  const qsMarket = new URLSearchParams(location.search).get('market');
  if (qsMarket === 'global' || qsMarket === 'kr') {
    state.market = qsMarket;
    if (el.seg) {
      Array.from(el.seg.children).forEach((b) => {
        const on = b.dataset.market === qsMarket;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', String(on));
      });
    }
    if (el.distLabel) el.distLabel.textContent = qsMarket === 'kr' ? '국내' : '해외';
  }

  bind();
  load();
})();
