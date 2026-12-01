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
})();
