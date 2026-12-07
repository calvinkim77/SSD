/* ============================================================
   blocks.js — 콘텐츠 블록 공용 렌더러 (SR.blocks)
   전자책 리더(read.html)와 강의 플레이어(course.html)가 같은 블록을 같은 모양으로 그린다.

   블록 종류
     p · h · list · table · formula · callout(tone: key|warn|tip|desk)
     chart     { scenario } 개념도 | { real:{id,symbol,name,from,to}, flows:true, showMarks:false } 실제 일봉 (js/candles.js)
     exercise  { title, prompt, steps:[], answer }      직접 계산하는 실습 — 정답은 접혀 있다
     quiz      { items:[{ q, choices:[], answer:idx, exp }] }  바로 채점
     checklist { title, items:[] }                       체크 상태는 이 브라우저에 저장
     study     {}                                        수급 검증 표 (data/study/flow-study.json)
     final     {}                                        강의 플레이어가 채우는 수료 영역
   모든 텍스트는 esc() 를 거친다 (규칙 4).
   ============================================================ */
(function () {
  'use strict';

  const SR = window.SR = window.SR || {};

  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const CALL_OUT = {
    key: { icon: 'fa-key', label: 'KEY POINT' },
    warn: { icon: 'fa-triangle-exclamation', label: 'CAUTION' },
    tip: { icon: 'fa-lightbulb', label: 'TIP' },
    desk: { icon: 'fa-user-secret', label: 'DESK NOTE' }
  };

  const specs = [];          /* 렌더된 차트·퀴즈 블록의 원본 (data-bid 로 찾는다) */
  const reg = (b) => specs.push(b) - 1;

  /* ---------- 차트 ---------- */
  function chartFigure(b) {
    const id = reg(b);
    const real = !!b.real;
    const ma = b.ma || [5, 20, 60];
    const extra = (b.showMarks === false ? [] : [['acc', '매집봉'], ['dist', '분산봉']])
      .concat(b.trend ? [['trend', '추세선']] : [])
      .concat(b.flows ? [['frn', '외국인 누적'], ['inst', '기관 누적']] : []);
    const legend = SR.candles ? SR.candles.legendHtml(ma, extra) : '';
    return '<figure class="cchart" data-bid="' + id + '" data-kind="chart">' +
      '<div class="cchart__head"><h5 class="cchart__title">' + esc(b.title || '') + '</h5>' +
        '<span class="cchart__tag' + (real ? ' cchart__tag--real' : '') + '">' +
        (real ? (b.flows ? '실제 일봉 + 실제 수급 · ' : '실제 일봉 · ') + esc(b.real.name) : '개념도 · 모식 데이터') + '</span></div>' +
      legend +
      '<div class="cchart__plot" data-plot></div>' +
      (real ? '<div class="cchart__stats" data-stats></div>' : '') +
      (b.caption ? '<figcaption class="cchart__cap">' + esc(b.caption) + '</figcaption>' : '') +
      '<div class="cchart__src">' + (real
        ? '자료: Yahoo Finance 일봉(수정주가) ' + esc(b.real.from) + ' ~ ' + esc(b.real.to) +
          (b.flows ? ' · 투자자별 순매수 매일경제 증권센터(주식 수 × 당일 종가로 억원 환산)' : '') +
          ' · ▲▼ 는 매집봉·분산봉 조건 1–3 자동 판정' +
          (b.flows ? ', 수급이 확인되지 않은 매집봉은 △' : '. 수급 주체(조건 5)는 투자자별 매매동향에서 확인하세요.')
        : '개념도는 원리 설명을 위한 모식 데이터입니다. ▲▼ 는 매집봉·분산봉 조건 1–3 자동 판정.') +
      '</div></figure>';
  }

  const pct = (v) => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
  function statHtml(label, value, cls) {
    return '<div class="cchart__stat"><em>' + esc(label) + '</em><b' + (cls ? ' class="' + cls + '"' : '') + '>' +
      esc(value) + '</b></div>';
  }

  function mountChart(fig) {
    const C = SR.candles;
    if (!C || fig.dataset.mounted) return;
    fig.dataset.mounted = '1';
    const b = specs[Number(fig.dataset.bid)];
    const plot = fig.querySelector('[data-plot]');
    const base = window.innerWidth < 640 ? 280 : 340;
    const opts = { height: b.flows ? base + 90 : base, ma: b.ma || [5, 20, 60], trend: b.trend || false,
      showMarks: b.showMarks !== false, notes: b.notes };
    if (!b.real) {
      C.mount(plot, C.scenario(b.scenario), opts);
      return;
    }
    plot.style.height = opts.height + 'px';
    plot.innerHTML = '<div class="cchart__fail">' + esc(b.real.name) + ' 일봉을 불러오는 중…</div>';
    C.loadReal(b.real).then((candles) => {
      if (b.flows) opts.flows = candles.flows || null;
      const chart = C.mount(plot, candles, opts);
      const s = C.summary(chart.rows);
      const stats = fig.querySelector('[data-stats]');
      if (stats) {
        stats.innerHTML =
          statHtml('기간 수익률', pct(s.ret), s.ret >= 0 ? 'up' : 'down') +
          (opts.showMarks ? statHtml('매집봉 ▲', s.accCount + '회') + statHtml('분산봉 ▼', s.distCount + '회') : '') +
          (opts.showMarks && s.firstAcc ? statHtml('첫 매집봉 ' + s.firstAcc.t + ' 이후', pct(s.retAfterFirstAcc),
            s.retAfterFirstAcc >= 0 ? 'up' : 'down') : '') +
          statHtml('최대 거래량 ' + s.peakVol.t, s.peakVol.volRatio.toFixed(1) + '배');
      }
    }).catch(() => {
      plot.innerHTML = '<div class="cchart__fail">실제 일봉을 지금 불러오지 못했습니다.<br>' +
        esc(b.real.name) + ' (' + esc(b.real.symbol) + ') ' + esc(b.real.from) + ' ~ ' + esc(b.real.to) +
        '<br>네트워크 상태를 확인한 뒤 새로고침해 주세요.</div>';
    });
  }

  /* ---------- 실습 · 퀴즈 · 체크리스트 · 통계 ---------- */
  function exerciseHtml(b) {
    return '<section class="bx-ex">' +
      '<div class="bx-ex__head"><i class="fas fa-pen-to-square"></i>' + esc(b.title || '실습') + '</div>' +
      (b.prompt ? '<p class="bx-ex__prompt">' + esc(b.prompt) + '</p>' : '') +
      (b.steps && b.steps.length ? '<ol class="bx-ex__steps">' + b.steps.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>' : '') +
      '<details class="bx-ex__answer"><summary>직접 풀어 본 뒤 정답과 풀이 보기</summary><p>' + esc(b.answer) + '</p></details>' +
      '</section>';
  }

  function quizHtml(b) {
    const id = reg(b);
    return '<section class="bx-quiz" data-bid="' + id + '" data-kind="quiz">' +
      '<div class="bx-quiz__head"><span><i class="fas fa-circle-question"></i> 확인 퀴즈</span>' +
      '<b class="mono" data-score>0 / ' + b.items.length + '</b></div>' +
      b.items.map((it, n) =>
        '<div class="bx-q" data-q="' + n + '">' +
          '<p class="bx-q__q"><b>Q' + (n + 1) + '.</b> ' + esc(it.q) + '</p>' +
          '<div class="bx-q__choices">' + it.choices.map((c, k) =>
            '<button type="button" data-choice="' + k + '">' + esc(c) + '</button>').join('') + '</div>' +
          '<p class="bx-q__exp" hidden>' + esc(it.exp) + '</p>' +
        '</div>').join('') +
      '</section>';
  }

  function checklistHtml(b) {
    const id = reg(b);
    return '<section class="bx-check" data-bid="' + id + '" data-kind="checklist">' +
      '<div class="bx-check__head"><i class="fas fa-list-check"></i>' + esc(b.title || '체크리스트') + '</div>' +
      '<ul>' + b.items.map((it, n) =>
        '<li><label><input type="checkbox" data-item="' + n + '"><span>' + esc(it) + '</span></label></li>').join('') + '</ul>' +
      '</section>';
  }

  function studyHtml() {
    return '<div class="table-wrap bx-study" data-kind="study"><div class="table-scroll">' +
      '<table class="data study-table"><caption class="lesson__cap">수급 검증 결과를 불러오는 중…</caption>' +
      '<thead><tr><th>조건</th><th class="num">건수</th><th class="num">20거래일 뒤 평균</th><th class="num">상승 확률</th></tr></thead>' +
      '<tbody></tbody></table></div></div>';
  }

  function render(blocks) {
    return (blocks || []).map((b) => {
      if (!b) return '';
      switch (b.type) {
        case 'h': return '<h4>' + esc(b.text) + '</h4>';
        case 'p':
        case 'prose': return '<p>' + esc(b.text) + '</p>';
        case 'list': return '<ul>' + (b.items || []).map((it) => '<li>' + esc(it) + '</li>').join('') + '</ul>';
        case 'table':
          return '<div class="reader-table-wrap"><div class="reader-table-scroll"><table class="reader-table">' +
            '<thead><tr>' + (b.head || []).map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead>' +
            '<tbody>' + (b.rows || []).map((r) => '<tr>' +
              (r || []).map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') +
            '</tbody></table></div></div>';
        case 'callout': {
          const tone = CALL_OUT[b.tone] ? b.tone : 'key';
          const meta = CALL_OUT[tone];
          return '<div class="reader-callout reader-callout--' + tone + '">' +
            '<div class="reader-callout__title"><i class="fas ' + meta.icon + '"></i>' + esc(b.title || meta.label) + '</div>' +
            '<p>' + esc(b.text) + '</p></div>';
        }
        case 'formula': return '<div class="reader-formula">' + esc(b.text) + '</div>';
        case 'chart': return chartFigure(b);
        case 'exercise': return exerciseHtml(b);
        case 'quiz': return quizHtml(b);
        case 'checklist': return checklistHtml(b);
        case 'study': return studyHtml();
        case 'final': return '<div class="bx-final" data-kind="final"></div>';
        default: return '';
      }
    }).join('');
  }

  function store(key, val) {
    try {
      if (val === undefined) return JSON.parse(localStorage.getItem(key) || 'null');
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
    return val;
  }

  /**
   * 렌더된 영역에 동작을 붙인다.
   * hooks: { onQuiz(score, total, bid), storePrefix: 'sr_check_course-basic_l07' }
   */
  function mount(root, hooks) {
    hooks = hooks || {};
    /* 차트: 화면에 들어올 때 */
    const figs = Array.from(root.querySelectorAll('[data-kind="chart"]'));
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => { if (en.isIntersecting) { mountChart(en.target); io.unobserve(en.target); } });
      }, { rootMargin: '400px 0px' });
      figs.forEach((f) => io.observe(f));
    } else {
      figs.forEach(mountChart);
    }

    /* 퀴즈 */
    root.querySelectorAll('[data-kind="quiz"]').forEach((box) => {
      const b = specs[Number(box.dataset.bid)];
      let right = 0, done = 0;
      box.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-choice]');
        if (!btn) return;
        const q = btn.closest('.bx-q');
        if (q.classList.contains('is-done')) return;
        q.classList.add('is-done');
        const item = b.items[Number(q.dataset.q)];
        const ok = Number(btn.dataset.choice) === item.answer;
        done++;
        if (ok) right++;
        btn.classList.add(ok ? 'is-right' : 'is-wrong');
        const correct = q.querySelector('button[data-choice="' + item.answer + '"]');
        if (correct) correct.classList.add('is-right');
        q.querySelector('.bx-q__exp').hidden = false;
        box.querySelector('[data-score]').textContent = right + ' / ' + b.items.length;
        if (done === b.items.length && hooks.onQuiz) hooks.onQuiz(right, b.items.length, box.dataset.bid);
      });
    });

    /* 체크리스트 (이 브라우저에 저장) */
    root.querySelectorAll('[data-kind="checklist"]').forEach((box, n) => {
      const key = (hooks.storePrefix || 'sr_check') + '_' + n;
      const saved = store(key) || {};
      box.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        cb.checked = !!saved[cb.dataset.item];
        cb.addEventListener('change', () => { saved[cb.dataset.item] = cb.checked; store(key, saved); });
      });
    });

    /* 수급 검증 표 */
    root.querySelectorAll('[data-kind="study"]').forEach((wrap) => {
      fetch('data/study/flow-study.json').then((r) => r.json()).then((st) => {
        const base = st.groups.find((g) => g.key === 'all');
        const tbody = wrap.querySelector('tbody');
        tbody.textContent = '';
        st.groups.forEach((g) => {
          const tr = document.createElement('tr');
          if (g.key === 'all') tr.className = 'is-base';
          if (g.key === 'acc_both_buy' || g.key === 'dist_smart_sell') tr.className = 'is-key';
          [[g.label, ''], [g.n.toLocaleString('ko-KR'), 'num'],
            [g.avg == null ? '—' : (g.avg >= 0 ? '+' : '') + g.avg.toFixed(2) + '%', 'num ' + (base && g.avg > base.avg ? 'up' : 'down')],
            [g.win == null ? '—' : g.win + '%', 'num']].forEach(([t, cls]) => {
            const td = document.createElement('td');
            td.textContent = t;
            if (cls) td.className = cls;
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
        wrap.querySelector('caption').textContent = '국장 ' + st.stocks.length + '종목 · ' + st.period[0] + ' ~ ' + st.period[1] +
          ' · 신호 다음 ' + st.horizon + '거래일 수익률 · ' + st.generated + ' 산출';
      }).catch(() => { wrap.querySelector('caption').textContent = '수급 검증 결과를 불러오지 못했습니다.'; });
    });
  }

  SR.blocks = { esc: esc, render: render, mount: mount, store: store };
})();
