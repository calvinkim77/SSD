/* ============================================================
   classroom.js — 내 강의실 (classroom.html)
   · 로그인: 결제 이메일 + 주문번호 → POST /api/auth/login (서명 쿠키, 비밀번호 없음)
   · 보유 상품: GET /api/me → 열람 가능한 콘텐츠별 카드
   · 진도: 강의 플레이어와 같은 localStorage(sr_course_v1)
   ============================================================ */
(function () {
  'use strict';

  const el = {
    login: document.getElementById('loginBox'),
    form: document.getElementById('loginForm'),
    notice: document.getElementById('loginNotice'),
    dash: document.getElementById('dashBox'),
    who: document.getElementById('dashWho'),
    cards: document.getElementById('dashCards'),
    owned: document.getElementById('dashOwned'),
    logout: document.getElementById('logoutBtn')
  };
  if (!el.form || !el.dash) return;

  const SR = window.SR || {};
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  /* 로그인 뒤 돌아갈 곳 — 이 사이트의 강의·전자책 주소만 허용 (오픈 리다이렉트 방지) */
  const nextParam = new URLSearchParams(location.search).get('next') || '';
  const safeNext = /^(course|read)\.html(\?[A-Za-z0-9=&%_-]*)?$/.test(nextParam) ? nextParam : '';

  function courseProgress(courseId, total) {
    try {
      const p = (JSON.parse(localStorage.getItem('sr_course_v1') || '{}')[courseId]) || { done: {} };
      const done = Object.keys(p.done).filter((k) => p.done[k]).map(Number);
      let next = 1;
      while (done.includes(next) && next < total) next++;
      return { done: done.length, next: next };
    } catch (e) {
      return { done: 0, next: 1 };
    }
  }

  function showLogin(message, isError) {
    el.dash.hidden = true;
    el.login.hidden = false;
    if (message) {
      el.notice.hidden = false;
      el.notice.textContent = message;
      el.notice.className = 'class-notice' + (isError ? ' is-error' : '');
    }
  }

  function showDash(me) {
    el.login.hidden = true;
    el.dash.hidden = false;
    el.who.textContent = me.email;
    const products = SR.products || {};
    el.owned.innerHTML = me.products.map((id) => '<span class="chip chip--teal">' + esc(products[id] ? products[id].name : id) + '</span>').join('') ||
      '<span class="class-muted">보유 상품이 없습니다.</span>';

    const cards = [];
    if (me.access.includes('course-basic')) {
      fetch('data/course/course-basic.json').then((r) => r.json()).then((m) => {
        const pr = courseProgress('course-basic', m.lessons.length);
        const card = document.getElementById('card-course-basic');
        if (!card) return;
        card.querySelector('[data-progress]').style.width = Math.round(pr.done / m.lessons.length * 100) + '%';
        card.querySelector('[data-progress-label]').textContent = '완료 ' + pr.done + ' / ' + m.lessons.length + '강';
        card.querySelector('[data-continue]').href = 'course.html?c=course-basic&l=' + pr.next;
      }).catch(() => {});
      cards.push('<article class="class-card" id="card-course-basic">' +
        '<div class="class-card__icon"><i class="fas fa-graduation-cap"></i></div>' +
        '<h3>수급 레이더 입문 과정</h3><p>실제 일봉·실제 수급으로 배우는 8강 · 실습 · 퀴즈 · 수료 평가</p>' +
        '<div class="class-card__bar"><i data-progress style="width:0%"></i></div><span class="class-muted" data-progress-label>진도 확인 중…</span>' +
        '<div class="class-card__cta"><a class="btn btn-primary btn-sm" data-continue href="course.html?c=course-basic&l=1">이어서 학습</a>' +
        '<a class="btn btn-ghost btn-sm" href="course.html?c=course-basic&l=1">처음부터</a></div></article>');
    }
    if (me.access.includes('ebook-full')) {
      cards.push('<article class="class-card">' +
        '<div class="class-card__icon"><i class="fas fa-book-open"></i></div>' +
        '<h3>수급 레이더 풀 패키지 (전자책)</h3><p>8장 전체 열람 · 실제 사례 차트 · 브라우저 인쇄로 PDF 저장</p>' +
        '<div class="class-card__cta"><a class="btn btn-primary btn-sm" href="read.html">전체 읽기</a>' +
        '<a class="btn btn-ghost btn-sm" href="read.html#ch-1">1장부터</a></div></article>');
    }
    const pending = me.products.filter((id) => ['course-master', 'package-all', 'report-monthly', 'ebook-supply-101', 'ebook-supply-pro'].includes(id));
    if (pending.length) {
      cards.push('<article class="class-card class-card--note">' +
        '<div class="class-card__icon"><i class="fas fa-calendar-days"></i></div>' +
        '<h3>개강·발행 안내 대기 상품</h3><p>' + pending.map((id) => esc(products[id] ? products[id].name : id)).join(', ') +
        ' — 일정이 확정되면 결제 이메일로 안내드립니다. 문의는 1:1 문의로 남겨 주세요.</p></article>');
    }
    el.cards.innerHTML = cards.join('') || '<p class="class-muted">열람 가능한 콘텐츠가 없습니다. 결제 직후라면 잠시 뒤 새로고침해 주세요.</p>';
  }

  /* 시작: 이미 로그인돼 있나 */
  fetch('/api/me', { credentials: 'same-origin' }).then((r) => {
    if (r.status === 200) return r.json().then((me) => (safeNext ? location.replace(safeNext) : showDash(me)));
    if (r.status === 401) return showLogin();
    showLogin('지금은 로그인 서버에 연결할 수 없습니다. 잠시 뒤 다시 시도해 주세요. (사이트를 로컬에서 미리보는 중이라면 정상입니다)', true);
  }).catch(() => showLogin('지금은 로그인 서버에 연결할 수 없습니다. 잠시 뒤 다시 시도해 주세요.', true));

  el.form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(el.form);
    const btn = el.form.querySelector('button[type="submit"]');
    btn.disabled = true;
    fetch('/api/auth/login', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: fd.get('email'), order_no: fd.get('order_no') })
    }).then((r) => r.json().catch(() => ({})).then((data) => {
      if (r.ok) {
        if (safeNext) { location.replace(safeNext); return; }
        showDash(data);
        if (window.showToast) window.showToast('로그인했습니다.');
      } else {
        showLogin(data.message || '로그인에 실패했습니다.', true);
      }
    })).catch(() => showLogin('지금은 로그인 서버에 연결할 수 없습니다.', true))
      .finally(() => { btn.disabled = false; });
  });

  el.logout.addEventListener('click', () => {
    fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).finally(() => location.replace('classroom.html'));
  });
})();
