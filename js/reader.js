/* ============================================================
   reader.js — 전자책 리더 렌더러
   js/ebook-content.js 의 window.SR.ebook 을 읽어 목차·본문·진행률을 그립니다.
   ============================================================ */
(function () {
  'use strict';

  if (!document.getElementById('bookContent') || !window.SR || !window.SR.ebook || !window.SR.blocks) return;

  /* 무료 미리보기 범위 — tools/build_ebook_preview.py 가 이 값을 읽는다 */
  const PREVIEW_CHAPTERS = 2;

  /* ---------- 부팅: 로그인한 구매자면 전체 원고(/api/content)를 받아 전부 렌더 ---------- */
  function boot() {
    const preview = () => run(window.SR.ebook, PREVIEW_CHAPTERS, null);
    if (!/^https?:/.test(location.protocol)) return preview();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 2500);
    fetch('/api/me', { credentials: 'same-origin', signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((me) => {
        clearTimeout(timer);
        if (!me || !(me.access || []).includes('ebook-full')) return preview();
        const sc = document.createElement('script');
        sc.src = '/api/content/ebook-full/ebook-full.js';
        sc.onload = () => run(window.SR.ebook, Infinity, me.email);
        sc.onerror = preview;
        document.head.appendChild(sc);
      })
      .catch(() => { clearTimeout(timer); preview(); });
  }

  function run(book, previewChapters, buyer) {
  const content = document.getElementById('bookContent');
  const tocEl = document.getElementById('readerToc');
  if (!book || !content || !tocEl) return;
  if (buyer) {
    const badge = document.querySelector('.reader-cover__badge');
    if (badge) badge.textContent = '구매자 전체 열람 · ' + buyer;
    document.title = '전자책 | 수급 레이더 풀패키지';
    document.body.classList.add('is-buyer');
  }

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

  /* 무료 미리보기 범위: 1장 ~ previewChapters 장까지만 본문을 렌더합니다 (구매자는 Infinity).
     나머지 장은 제목·요약·절 목록만 보여주고 구매 안내로 연결합니다.
     공개 파일 js/ebook-content.js 에는 미리보기 밖 장의 본문이 아예 없다 (tools/build_ebook_preview.py). */
  const BUY_URL = 'checkout.html?product=ebook-full';
  const isLocked = (ch) => Number(ch.no) > previewChapters;

  /* 블록·차트 렌더는 공용 js/blocks.js (강의 플레이어와 같은 모양) */
  const renderBlocks = (blocks) => window.SR.blocks.render(blocks);
  const mountCharts = (root) => window.SR.blocks.mount(root, { storePrefix: 'sr_check_ebook' });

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
      '<h3>' + previewChapters + '장까지 읽으셨습니다. 나머지 ' + locked.length + '개 장은 풀 패키지에서 이어집니다.</h3>' +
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
      book.chapters.length + '장 ' + secTotal + (buyer ? '절 · 전체 열람' : '절 · 무료 1–' + previewChapters + '장');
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
  /* 로그인 확인 뒤 렌더되면 load 가 이미 지났을 수 있다 — 그때는 바로 실행 */
  const afterLoad = () => {
    updateProgress();
    updateActive();
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target) scrollToY(target.getBoundingClientRect().top + window.scrollY - navH - 16);
    }
  };
  if (document.readyState === 'complete') afterLoad(); else window.addEventListener('load', afterLoad);
  }

  boot();
})();
