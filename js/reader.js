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

  const CALL_OUT = {
    key: { icon: 'fa-key', label: 'KEY POINT' },
    warn: { icon: 'fa-triangle-exclamation', label: 'CAUTION' },
    tip: { icon: 'fa-lightbulb', label: 'TIP' }
  };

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
        default:
          return '';
      }
    }).join('');
  }

  /* ---------- 본문 렌더 ---------- */
  content.innerHTML = book.chapters.map((ch) => {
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

  /* ---------- 목차 렌더 ---------- */
  tocEl.innerHTML = book.chapters.map((ch) =>
    '<div class="reader-toc__ch" data-ch="' + ch.no + '">' +
      '<button type="button" aria-expanded="false" aria-controls="toc-secs-' + ch.no + '">' +
        '<span class="reader-toc__num">' + pad2(ch.no) + '</span>' +
        '<span>' + esc(ch.title) + '</span>' +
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
      book.chapters.length + '장 ' + secTotal + '절';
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
