/* ============================================================
   reader.js — 전자책 리더 렌더러
   js/ebook-content.js 의 window.SR.ebook 을 읽어 목차·본문·진행률을 그립니다.
   ============================================================ */
(function () {
  'use strict';

  const book = window.SR && window.SR.ebook;
  const content = document.getElementById('bookContent');
  const tocEl = document.getElementById('readerToc');
  if (!book || !content || !tocEl) return;

  const sideEl = document.getElementById('readerSide');
  const tocToggle = document.getElementById('tocToggle');
  const printBtn = document.getElementById('printBtn');
  const startBtn = document.getElementById('startReadBtn');
  const pageCountEl = document.getElementById('pageCount');
  const progressBar = document.getElementById('progressBar');
  const progressLabel = document.getElementById('progressLabel');
  const bottomBar = document.getElementById('bottomBar');
  const curLabel = document.getElementById('curChapterLabel');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const navH = (function () {
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--nav-h') || '';
    const n = parseInt(raw, 10);
    return isNaN(n) ? 64 : n;
  })();

  /* ---------- helpers ---------- */
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const pad2 = (n) => String(n).padStart(2, '0');
  const secId = (chNo, secNo) => 'sec-' + chNo + '-' + String(secNo).replace(/\./g, '-');
  const chId = (chNo) => 'ch-' + chNo;

  /* 무료 미리보기 범위: 1장 ~ PREVIEW_CHAPTERS 장까지만 본문을 렌더합니다.
     나머지 장은 제목·요약·절 목록만 보여주고 구매 안내로 연결합니다.
     공개 파일 js/ebook-content.js 는 tools/build_ebook_preview.py 가 이 값을 읽어
     content/ebook-full.js 에서 생성하므로, 미리보기 밖 장의 본문은 아예 배포되지 않습니다.
     이 값을 바꾸면 생성 스크립트를 다시 실행하세요. */
  const PREVIEW_CHAPTERS = 2;
  const BUY_URL = 'checkout.html?product=ebook-full';
  const isLocked = (ch) => Number(ch.no) > PREVIEW_CHAPTERS;

  const CALL_OUT = {
    key: { icon: 'fa-key', label: 'KEY POINT' },
    warn: { icon: 'fa-triangle-exclamation', label: 'CAUTION' },
    tip: { icon: 'fa-lightbulb', label: 'TIP' },
    desk: { icon: 'fa-user-secret', label: 'DESK NOTE' }
  };

  /* ---------- 차트 블록 (js/candles.js) ----------
     { type:'chart', scenario:'accumulation', title, caption, ma:[5,20], trend:true|[from,to] }  → 개념도
     { type:'chart', real:{ id, symbol, name, from, to }, title, caption, ma, trend }            → 실제 일봉 */
  const chartSpecs = [];
  function chartFigure(b) {
    const id = chartSpecs.push(b) - 1;
    const real = !!b.real;
    const ma = b.ma || [5, 20, 60];
    const legend = (window.SR.candles ? window.SR.candles.legendHtml(ma,
      [['acc', '매집봉'], ['dist', '분산봉']].concat(b.trend ? [['trend', '추세선']] : [])) : '');
    return '<figure class="cchart" data-chart="' + id + '">' +
      '<div class="cchart__head"><h5 class="cchart__title">' + esc(b.title || '') + '</h5>' +
        '<span class="cchart__tag' + (real ? ' cchart__tag--real' : '') + '">' +
        (real ? '실제 일봉 · ' + esc(b.real.name) : '개념도 · 모식 데이터') + '</span></div>' +
      legend +
      '<div class="cchart__plot" data-plot></div>' +
      (real ? '<div class="cchart__stats" data-stats></div>' : '') +
      (b.caption ? '<figcaption class="cchart__cap">' + esc(b.caption) + '</figcaption>' : '') +
      '<div class="cchart__src">' + (real
        ? '자료: Yahoo Finance 일봉(수정주가) ' + esc(b.real.from) + ' ~ ' + esc(b.real.to) +
          ' · ▲▼ 는 2.2절 조건 1–3 자동 판정. 수급 주체(조건 5)는 KRX 정보데이터시스템 [투자자별 거래실적]에서 확인하세요.'
        : '개념도는 원리 설명을 위한 모식 데이터입니다. ▲▼ 는 2.2절 조건 1–3 자동 판정.') +
      '</div></figure>';
  }

  function statHtml(label, value, cls) {
    return '<div class="cchart__stat"><em>' + esc(label) + '</em><b' + (cls ? ' class="' + cls + '"' : '') + '>' +
      esc(value) + '</b></div>';
  }
  const pct = (v) => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';

  function mountCharts(root) {
    const C = window.SR.candles;
    if (!C) return;
    const figs = Array.from(root.querySelectorAll('.cchart[data-chart]'));
    const start = (fig) => {
      if (fig.dataset.mounted) return;
      fig.dataset.mounted = '1';
      const b = chartSpecs[Number(fig.dataset.chart)];
      const plot = fig.querySelector('[data-plot]');
      const opts = { height: window.innerWidth < 640 ? 280 : 340, ma: b.ma || [5, 20, 60], trend: b.trend || false };
      if (!b.real) {
        C.mount(plot, C.scenario(b.scenario), opts);
        return;
      }
      plot.style.height = opts.height + 'px';
      plot.innerHTML = '<div class="cchart__fail">' + esc(b.real.name) + ' 일봉을 불러오는 중…</div>';
      C.loadReal(b.real).then((candles) => {
        const chart = C.mount(plot, candles, opts);
        const s = C.summary(chart.rows);
        const stats = fig.querySelector('[data-stats]');
        if (stats) {
          stats.innerHTML =
            statHtml('기간 수익률', pct(s.ret), s.ret >= 0 ? 'up' : 'down') +
            statHtml('매집봉 ▲', s.accCount + '회') +
            statHtml('분산봉 ▼', s.distCount + '회') +
            (s.firstAcc ? statHtml('첫 매집봉 ' + s.firstAcc.t + ' 이후', pct(s.retAfterFirstAcc),
              s.retAfterFirstAcc >= 0 ? 'up' : 'down') : '') +
            statHtml('최대 거래량 ' + s.peakVol.t, s.peakVol.volRatio.toFixed(1) + '배');
        }
      }).catch(() => {
        plot.innerHTML = '<div class="cchart__fail">실제 일봉을 지금 불러오지 못했습니다.<br>' +
          esc(b.real.name) + ' (' + esc(b.real.symbol) + ') ' + esc(b.real.from) + ' ~ ' + esc(b.real.to) +
          '<br>네트워크 상태를 확인한 뒤 새로고침해 주세요.</div>';
      });
    };
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => { if (en.isIntersecting) { start(en.target); io.unobserve(en.target); } });
      }, { rootMargin: '400px 0px' });
      figs.forEach((f) => io.observe(f));
    } else {
      figs.forEach(start);
    }
  }

  /* ---------- block renderer ---------- */
  function renderBlocks(blocks) {
    return (blocks || []).map((b) => {
      if (!b) return '';
      switch (b.type) {
        case 'h':
          return '<h4>' + esc(b.text) + '</h4>';
        case 'p':
        case 'prose':
          return '<p>' + esc(b.text) + '</p>';
        case 'list':
          return '<ul>' + (b.items || []).map((it) => '<li>' + esc(it) + '</li>').join('') + '</ul>';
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
            '<div class="reader-callout__title"><i class="fas ' + meta.icon + '"></i>' +
            esc(b.title || meta.label) + '</div>' +
            '<p>' + esc(b.text) + '</p></div>';
        }
        case 'formula':
          return '<div class="reader-formula">' + esc(b.text) + '</div>';
        case 'chart':
          return chartFigure(b);
        default:
          return '';
      }
    }).join('');
  }

  /* ---------- 본문 렌더 ---------- */
  function renderLockedChapter(ch) {
    const secs = (ch.sections || []).map((sec) =>
      '<li id="' + secId(ch.no, sec.no) + '"><i class="fas fa-lock" aria-hidden="true"></i>' +
        '<span class="mono">' + esc(sec.no) + '</span> ' + esc(sec.title) +
        (sec.pages ? '<small>p. ' + esc(sec.pages) + '</small>' : '') +
      '</li>'
    ).join('');
    return '<section class="reader-chapter reader-chapter--locked" id="' + chId(ch.no) + '">' +
      '<div class="reader-chapter__head">' +
        '<div class="reader-chapter__no">Chapter ' + pad2(ch.no) + ' · 구매 후 열람</div>' +
        '<h2 class="reader-chapter__title">' + esc(ch.title) + '</h2>' +
        (ch.summary ? '<p class="reader-chapter__summary">' + esc(ch.summary) + '</p>' : '') +
      '</div>' +
      '<ul class="reader-locked__list">' + secs + '</ul>' +
    '</section>';
  }

  function renderPaywall() {
    const locked = book.chapters.filter(isLocked);
    if (!locked.length) return '';
    return '<div class="reader-paywall" id="paywall">' +
      '<div class="reader-paywall__mark"><i class="fas fa-lock"></i></div>' +
      '<div class="reader-paywall__eyebrow">무료 미리보기는 여기까지</div>' +
      '<h3>' + PREVIEW_CHAPTERS + '장까지 읽으셨습니다. 나머지 ' + locked.length + '개 장은 풀 패키지에서 이어집니다.</h3>' +
      '<p>' + locked.map((c) => esc(c.no + '장 ' + c.title)).join(' · ') + '</p>' +
      '<div class="reader-paywall__cta">' +
        '<a href="' + BUY_URL + '" class="btn btn-primary"><i class="fas fa-book"></i> 풀 패키지 구매하기</a>' +
        '<a href="ebook.html" class="btn btn-ghost">상품 자세히 보기</a>' +
      '</div>' +
    '</div>';
  }

  const previewHtml = book.chapters.filter((ch) => !isLocked(ch)).map((ch) => {
    const secs = (ch.sections || []).map((sec) =>
      '<section class="reader-sec" id="' + secId(ch.no, sec.no) + '">' +
        '<h3 class="reader-sec__title">' + esc(sec.title) +
          (sec.pages ? '<small>p. ' + esc(sec.pages) + '</small>' : '') +
        '</h3>' +
        '<div class="reader-sec__rule"></div>' +
        renderBlocks(sec.blocks) +
      '</section>'
    ).join('');

    return '<section class="reader-chapter" id="' + chId(ch.no) + '">' +
      '<div class="reader-chapter__head">' +
        '<div class="reader-chapter__no">Chapter ' + pad2(ch.no) + '</div>' +
        '<h2 class="reader-chapter__title">' + esc(ch.title) + '</h2>' +
        (ch.summary ? '<p class="reader-chapter__summary">' + esc(ch.summary) + '</p>' : '') +
      '</div>' + secs + '</section>';
  }).join('');

  content.innerHTML = previewHtml + renderPaywall() +
    book.chapters.filter(isLocked).map(renderLockedChapter).join('');
  mountCharts(content);

  /* ---------- 목차 렌더 ---------- */
  tocEl.innerHTML = book.chapters.map((ch) =>
    '<div class="reader-toc__ch' + (isLocked(ch) ? ' is-locked' : '') + '" data-ch="' + ch.no + '">' +
      '<button type="button" aria-expanded="false" aria-controls="toc-secs-' + ch.no + '">' +
        '<span class="reader-toc__num">' + pad2(ch.no) + '</span>' +
        '<span>' + esc(ch.title) + '</span>' +
        (isLocked(ch) ? '<i class="fas fa-lock reader-toc__lock" aria-label="구매 후 열람"></i>' : '') +
      '</button>' +
      '<div class="reader-toc__secs" id="toc-secs-' + ch.no + '">' +
        (ch.sections || []).map((sec) =>
          '<a href="#' + secId(ch.no, sec.no) + '">' + esc(sec.no) + ' ' + esc(sec.title) + '</a>'
        ).join('') +
      '</div>' +
    '</div>'
  ).join('');

  const tocItems = Array.from(tocEl.querySelectorAll('.reader-toc__ch'));
  const chapters = Array.from(content.querySelectorAll('.reader-chapter'));

  /* ---------- 페이지 수 / 절 수 ---------- */
  const secTotal = book.chapters.reduce((n, ch) => n + (ch.sections || []).length, 0);
  if (pageCountEl) pageCountEl.textContent = String(book.totalPages || 100);
  const metaEl = document.querySelector('.reader-side__meta');
  if (metaEl) {
    metaEl.innerHTML = '<span id="pageCount">' + String(book.totalPages || 100) + '</span>페이지 · ' +
      book.chapters.length + '장 ' + secTotal + '절 · 무료 1–' + PREVIEW_CHAPTERS + '장';
  }

  /* ---------- 진행률 & 현재 장 ---------- */
  let activeIdx = -1;

  function scrollToY(y) {
    window.scrollTo({ top: Math.max(0, y), behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  function chapterTop(el) {
    return el.getBoundingClientRect().top + window.scrollY;
  }

  function goChapter(i, smooth) {
    if (i < 0) {
      if (smooth === false) window.scrollTo(0, 0);
      else scrollToY(0);
      return;
    }
    const el = chapters[Math.min(i, chapters.length - 1)];
    if (!el) return;
    const y = chapterTop(el) - navH - 16;
    if (smooth === false) window.scrollTo(0, y);
    else scrollToY(y);
  }

  function updateProgress() {
    const doc = document.documentElement;
    const max = doc.scrollHeight - window.innerHeight;
    const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    const pct = Math.round(ratio * 100);
    if (progressBar) progressBar.style.width = pct + '%';
    if (bottomBar) bottomBar.style.width = pct + '%';
    if (progressLabel) progressLabel.textContent = pct + '%';
  }

  function updateActive() {
    const line = window.scrollY + navH + 90;
    let idx = -1;
    for (let i = 0; i < chapters.length; i += 1) {
      if (chapterTop(chapters[i]) <= line) idx = i;
    }

    if (idx === activeIdx) return;
    activeIdx = idx;

    tocItems.forEach((item, i) => {
      const on = i === idx;
      item.classList.toggle('is-active', on);
      item.classList.toggle('is-open', on);
      const btn = item.querySelector('button');
      if (btn) btn.setAttribute('aria-expanded', String(on));
    });

    if (curLabel) {
      curLabel.textContent = idx >= 0
        ? (book.chapters[idx].no + '장 · ' + book.chapters[idx].title)
        : '표지';
    }
    if (prevBtn) prevBtn.disabled = idx < 0;
    if (nextBtn) nextBtn.disabled = idx >= chapters.length - 1;

    const activeItem = tocItems[idx];
    if (activeItem && sideEl && sideEl.scrollHeight > sideEl.clientHeight) {
      const top = activeItem.offsetTop - sideEl.clientHeight / 2;
      sideEl.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }

  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(() => {
      updateProgress();
      updateActive();
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });

  /* ---------- 목차 인터랙션 ---------- */
  tocEl.addEventListener('click', (e) => {
    const chBtn = e.target.closest('.reader-toc__ch > button');
    if (chBtn) {
      const chNo = Number(chBtn.parentElement.dataset.ch);
      const idx = book.chapters.findIndex((c) => Number(c.no) === chNo);
      if (idx >= 0) goChapter(idx);
      if (window.innerWidth <= 900) closeDrawer();
      return;
    }
    const link = e.target.closest('.reader-toc__secs a');
    if (link && window.innerWidth <= 900) closeDrawer();
  });

  /* ---------- 모바일 목차 드로어 ---------- */
  function openDrawer() {
    if (!sideEl) return;
    sideEl.classList.add('is-open');
    if (tocToggle) tocToggle.setAttribute('aria-expanded', 'true');
  }
  function closeDrawer() {
    if (!sideEl) return;
    sideEl.classList.remove('is-open');
    if (tocToggle) tocToggle.setAttribute('aria-expanded', 'false');
  }
  if (tocToggle && sideEl) {
    tocToggle.setAttribute('aria-expanded', 'false');
    tocToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      if (sideEl.classList.contains('is-open')) closeDrawer();
      else openDrawer();
    });
    document.addEventListener('click', (e) => {
      if (!sideEl.classList.contains('is-open')) return;
      if (sideEl.contains(e.target) || tocToggle.contains(e.target)) return;
      closeDrawer();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeDrawer();
    });
  }

  /* ---------- 이전 / 다음 / 처음부터 ---------- */
  if (prevBtn) prevBtn.addEventListener('click', () => goChapter(activeIdx - 1, false));
  if (nextBtn) nextBtn.addEventListener('click', () => goChapter(activeIdx + 1, false));
  if (startBtn) startBtn.addEventListener('click', () => goChapter(0));

  /* ---------- 인쇄 ---------- */
  if (printBtn) printBtn.addEventListener('click', () => window.print());

  /* ---------- 초기 상태 ---------- */
  updateProgress();
  updateActive();

  /* 초기 렌더 후 레이아웃이 바뀌므로 한 번 더 보정 */
  window.addEventListener('load', () => {
    updateProgress();
    updateActive();
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target) scrollToY(target.getBoundingClientRect().top + window.scrollY - navH - 16);
    }
  });
})();
