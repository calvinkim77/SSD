/* ============================================================
   index.html 전용 — 카운터 애니메이션 + 레이더 미리보기 표
   ============================================================ */
(function () {
  'use strict';

  /* ---------- 카운터 애니메이션 ---------- */
  const counters = Array.from(document.querySelectorAll('[data-count]'));
  const runCounter = (el) => {
    const target = Number(el.dataset.count || 0);
    const em = el.querySelector('em');
    const suffix = em ? em.outerHTML : '';
    const duration = 1400;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const value = Math.round(target * eased);
      el.innerHTML = value.toLocaleString('ko-KR') + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  if (counters.length) {
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            runCounter(entry.target);
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.4 });
      counters.forEach((el) => io.observe(el));
    } else {
      counters.forEach(runCounter);
    }
  }

  /* ---------- 레이더 미리보기 표 (실시간 시세 연동 · 국내 상위 4 + 해외 상위 4) ---------- */
  const tbody = document.querySelector('#radarPreviewTable tbody');
  if (tbody && window.SR && SR.market && SR.market.stocks) {

    const priceStr = (s) => s.market === 'kr'
      ? Math.round(s.price).toLocaleString('ko-KR')
      : s.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const flowStr = (v, market) => {
      const n = typeof v === 'number' ? v : 0;
      const abs = Math.abs(n);
      const body = market === 'kr'
        ? abs.toLocaleString('ko-KR') + '억'
        : '$' + abs.toLocaleString('en-US') + 'M';
      return (n < 0 ? '-' : '+') + body;
    };

    function paintPreview() {
      const stocks = SR.market.stocks;
      const pick = stocks.filter((s) => s.market === 'kr')
        .sort((a, b) => b.score - a.score).slice(0, 4)
        .concat(stocks.filter((s) => s.market === 'global')
          .sort((a, b) => b.score - a.score).slice(0, 4));
      if (!pick.length) return;

      tbody.innerHTML = pick.map((row) => {
        const chgClass = row.chg >= 0 ? 'up' : 'down';
        const chgSign = row.chg >= 0 ? '+' : '';
        const isKr = row.market === 'kr';
        const marketChip = isKr
          ? '<span class="chip chip--teal">국내</span>'
          : '<span class="chip chip--violet">해외</span>';
        const liveDot = row.live
          ? '<i class="live-dot" style="margin-left:6px"></i>'
          : '';
        return (
          '<tr>' +
            '<td><b style="font-size:13.5px">' + row.name + '</b>' + liveDot +
              '<span class="mono" style="display:block;font-size:11px;color:var(--muted-2)">' + row.code + ' · ' + row.sector + '</span></td>' +
            '<td>' + marketChip + '</td>' +
            '<td class="num">' + priceStr(row) + '</td>' +
            '<td class="num ' + chgClass + '">' + chgSign + row.chg.toFixed(2) + '%</td>' +
            '<td><div class="score-cell"><div class="score-cell__bar"><i style="width:' + row.score + '%"></i></div><b>' + row.score + '</b></div></td>' +
            '<td><span class="phase phase--' + row.phase + '">' + window.SR.phaseLabel[row.phase] + '</span></td>' +
            '<td class="num ' + (row.foreign5 < 0 ? 'down' : 'up') + '">' + flowStr(row.foreign5, row.market) + '</td>' +
            '<td class="num ' + (row.organ5 < 0 ? 'down' : 'up') + '">' + flowStr(row.organ5, row.market) + '</td>' +
          '</tr>'
        );
      }).join('');
    }

    paintPreview();
    window.addEventListener('sr:quotes', paintPreview);
  }

  /* ---------- 여의도 파일: 가려진 문장 열기 ---------- */
  document.querySelectorAll('.redact').forEach((btn) => {
    btn.setAttribute('aria-label', '가려진 문장 보기');
    btn.addEventListener('click', () => {
      btn.classList.add('is-open');
      btn.removeAttribute('aria-label');
    });
  });

  /* ---------- 여의도 파일: SG증권발 하한가 실제 일봉 ----------
     tools/fetch_cases.py 가 아래 real 정의를 읽어 data/cases/ 에 스냅샷을 만든다 (한 줄 유지) */
  (function caseFile() {
    const host = document.getElementById('caseFilePlot');
    if (!host || !window.SR || !window.SR.candles) return;
    const C = window.SR.candles;
    const CASE = { real: { id: 'daesung-2023', symbol: '016710.KS', name: '대성홀딩스', from: '2023-02-27', to: '2023-06-30' } };
    const start = () => {
      const height = window.innerWidth < 640 ? 270 : 340;
      host.style.height = height + 'px';
      C.loadReal(CASE.real).then((candles) => {
        C.mount(host, candles, {
          height: height, ma: [20], showMarks: false,
          notes: [
            { t: '2023-04-24', text: '−30% · SG증권 창구 매도' },
            { t: '2023-04-26', text: '시가부터 하한가 3일', below: true },
            { t: '2023-04-28', text: '거래량 391배' }
          ]
        });
      }).catch(() => {
        const box = document.createElement('div');
        box.className = 'cchart__fail';
        box.textContent = '대성홀딩스 일봉을 불러오지 못했습니다. 새로고침해 주세요.';
        host.appendChild(box);
      });
    };
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((en) => { if (en[0].isIntersecting) { io.disconnect(); start(); } }, { rootMargin: '300px 0px' });
      io.observe(host);
    } else {
      start();
    }
  })();

  /* ---------- 매집봉 찾기 체험 (#challenge) ----------
     개념도 데이터(SR.candles.scenario('accumulation'))에서 사용자가 봉을 고르고,
     전자책 2.2절 조건 1–3 자동 판정과 비교한다. */
  (function quiz() {
    const el = {
      plot: document.getElementById('quizPlot'),
      picked: document.getElementById('quizPicked'),
      hint: document.getElementById('quizHint'),
      check: document.getElementById('quizCheck'),
      reset: document.getElementById('quizReset'),
      result: document.getElementById('quizResult')
    };
    if (!el.plot || !window.SR || !window.SR.candles) return;
    const C = window.SR.candles;

    const selected = new Set();
    let revealed = false;
    const chart = C.mount(el.plot, C.scenario('accumulation'), {
      height: window.innerWidth < 640 ? 260 : 340,
      ma: [5, 20],
      showMarks: false,
      selectable: true,
      selected: selected,
      onPick: function (i) {
        if (revealed) return;
        if (selected.has(i)) selected.delete(i); else selected.add(i);
        paint();
      }
    });
    const answers = chart.rows.map((r, i) => (r.acc ? i : -1)).filter((i) => i >= 0);

    function paint() {
      el.picked.textContent = String(selected.size);
      el.check.disabled = selected.size === 0 || revealed;
      chart.set({ selected: selected, showMarks: revealed });
    }

    /* 한 칸 옆을 고른 것도 정답으로 인정 (손가락 터치 오차) */
    function nearAnswer(i) {
      return answers.find((a) => Math.abs(a - i) <= 1);
    }

    function reveal() {
      revealed = true;
      const hit = new Set();
      let wrong = 0;
      selected.forEach((i) => {
        const a = nearAnswer(i);
        if (a === undefined) wrong++; else hit.add(a);
      });
      const lines = answers.map((i) => {
        const r = chart.rows[i];
        return '<li class="' + (hit.has(i) ? 'is-hit' : '') + '"><b>' + r.t + '</b>' +
          '<span>거래량 ' + r.volRatio.toFixed(1) + '배 · 종가 위치 ' + r.closePos.toFixed(2) +
          ' · 몸통 ' + r.body.toFixed(1) + '%</span></li>';
      }).join('');
      const verdict = hit.size === answers.length && wrong === 0
        ? '완벽합니다. 데스크에서 쓰는 눈을 이미 갖고 계십니다.'
        : hit.size >= answers.length / 2
          ? '감은 있습니다. 놓친 봉의 숫자를 보면 기준이 선명해집니다.'
          : '대부분 놓치셨습니다. 괜찮습니다, 처음엔 다들 장대양봉을 고릅니다.';
      el.result.innerHTML =
        '<div class="quiz__score"><b>' + hit.size + ' / ' + answers.length + '</b><span>정답' +
          (wrong ? ' · 오답 ' + wrong + '개' : '') + '</span></div>' +
        '<p class="quiz__verdict">' + verdict + '</p>' +
        '<ul class="quiz__list">' + lines + '</ul>' +
        '<p class="quiz__note">▲ 매집봉 = 거래량 1.7배 이상 · 종가 위치 0.7 이상 · 몸통 3.5% 이하. ' +
          '끝의 장대양봉은 거래량이 커도 몸통이 커서 매집봉이 아닙니다. 매집이 끝나고 가격이 움직이기 시작한 봉입니다.</p>' +
        '<a class="btn btn-primary btn-sm btn-block" href="read.html#sec-2-2-1">이 기준을 쓴 전자책 2장 무료로 읽기</a>';
      el.result.hidden = false;
      el.hint.hidden = true;
      paint();
    }

    function reset() {
      revealed = false;
      selected.clear();
      el.result.hidden = true;
      el.result.innerHTML = '';
      el.hint.hidden = false;
      paint();
    }

    el.check.addEventListener('click', reveal);
    el.reset.addEventListener('click', reset);
    paint();
  })();
})();
