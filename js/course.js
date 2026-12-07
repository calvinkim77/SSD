/* ============================================================
   course.js — 강의 플레이어 (course.html?c=course-basic&l=3)
   · 목차: data/course/{과정}.json (공개)
   · 무료 강의: data/course/{과정}/lNN.json (공개)
   · 유료 강의: /api/content/{과정}/lNN.json (로그인 + 권한 확인 — functions/api/content)
   · 진도·퀴즈 점수: 이 브라우저(localStorage sr_course_v1) — 기기별 저장
   ============================================================ */
(function () {
  'use strict';

  const el = {
    toc: document.getElementById('courseToc'),
    body: document.getElementById('lessonBody'),
    main: document.getElementById('lessonMain'),
    title: document.getElementById('courseTitle'),
    meta: document.getElementById('courseMeta'),
    bar: document.getElementById('courseBar'),
    progress: document.getElementById('courseProgress'),
    side: document.getElementById('readerSide'),
    tocToggle: document.getElementById('tocToggle')
  };
  if (!el.toc || !el.body || !window.SR || !window.SR.blocks) return;
  const B = window.SR.blocks;
  const esc = B.esc;

  const params = new URLSearchParams(location.search);
  const courseId = /^[a-z0-9-]+$/.test(params.get('c') || '') ? params.get('c') : 'course-basic';
  const lessonNo = Math.max(1, parseInt(params.get('l') || '1', 10) || 1);
  const pad2 = (n) => String(n).padStart(2, '0');
  const KEY = 'sr_course_v1';
  const PASS = 0.6;   /* 수료: 전 강의 완료 + 퀴즈 정답률 60% 이상 */

  /* ---------- 진도 저장 ---------- */
  function progress() {
    const all = B.store(KEY) || {};
    return all[courseId] || { done: {}, quiz: {} };
  }
  function saveProgress(p) {
    const all = B.store(KEY) || {};
    all[courseId] = p;
    B.store(KEY, all);
  }

  let manifest = null;

  function renderToc() {
    const p = progress();
    const total = manifest.lessons.length;
    const doneCount = manifest.lessons.filter((l) => p.done[l.lesson]).length;
    const pct = Math.round(doneCount / total * 100);
    el.bar.style.width = pct + '%';
    el.progress.textContent = pct + '%';
    el.title.textContent = manifest.title;
    el.meta.textContent = total + '강 · 약 ' + manifest.lessons.reduce((a, l) => a + l.minutes, 0) + '분 · 완료 ' + doneCount + '/' + total;
    el.toc.innerHTML = manifest.lessons.map((l) =>
      '<a class="course-toc__item' + (l.lesson === lessonNo ? ' is-active' : '') + (p.done[l.lesson] ? ' is-done' : '') + '"' +
        ' href="course.html?c=' + encodeURIComponent(courseId) + '&l=' + l.lesson + '">' +
        '<span class="course-toc__no">' + (p.done[l.lesson] ? '<i class="fas fa-check"></i>' : pad2(l.lesson)) + '</span>' +
        '<span class="course-toc__t">' + esc(l.title) + '<small>' + l.minutes + '분' + (l.free ? ' · 무료 공개' : '') + '</small></span>' +
      '</a>').join('');
  }

  /* ---------- 강의 불러오기 ---------- */
  function lessonUrl(l) {
    return l.free
      ? 'data/course/' + courseId + '/l' + pad2(l.lesson) + '.json'
      : '/api/content/' + courseId + '/l' + pad2(l.lesson) + '.json';
  }

  function gate(kind) {
    const buy = 'checkout.html?product=' + encodeURIComponent(courseId);
    const msg = kind === 401
      ? ['로그인이 필요한 강의입니다', '구매하신 분은 내 강의실에서 결제 이메일과 주문번호로 로그인해 주세요.',
        '<a class="btn btn-primary" href="classroom.html?next=' + encodeURIComponent(location.pathname.split('/').pop() + location.search) + '">내 강의실 로그인</a>' +
        '<a class="btn btn-ghost" href="' + buy + '">수강 신청</a>']
      : kind === 403
        ? ['이 강의를 열람할 권한이 없습니다', '로그인한 계정에 이 과정 구매 내역이 없습니다.',
          '<a class="btn btn-primary" href="' + buy + '">수강 신청</a><a class="btn btn-ghost" href="classroom.html">내 강의실</a>']
        : ['강의를 불러오지 못했습니다', '네트워크 상태를 확인한 뒤 새로고침해 주세요. 계속되면 1:1 문의로 알려 주세요.',
          '<a class="btn btn-ghost" href="support.html">1:1 문의</a>'];
    el.body.innerHTML = '<div class="course-gate"><div class="course-gate__icon"><i class="fas fa-lock"></i></div>' +
      '<h2>' + msg[0] + '</h2><p>' + msg[1] + '</p><div class="course-gate__cta">' + msg[2] + '</div>' +
      '<p class="course-gate__free">1강은 누구나 볼 수 있습니다 → <a href="course.html?c=' + encodeURIComponent(courseId) + '&l=1">1강 무료로 보기</a></p></div>';
  }

  function renderLesson(lesson) {
    const p = progress();
    const prev = manifest.lessons.find((l) => l.lesson === lesson.lesson - 1);
    const next = manifest.lessons.find((l) => l.lesson === lesson.lesson + 1);
    document.title = lesson.lesson + '강 ' + lesson.title + ' | ' + manifest.title;
    el.body.innerHTML =
      '<header class="lesson-head">' +
        '<div class="lesson-head__no">LESSON ' + pad2(lesson.lesson) + ' · 약 ' + lesson.minutes + '분' + (lesson.free ? ' · 무료 공개' : '') + '</div>' +
        '<h1>' + esc(lesson.title) + '</h1>' +
        '<p class="lesson-head__sum">' + esc(lesson.summary) + '</p>' +
        '<div class="lesson-goals"><b>이 강의를 마치면</b><ul>' + (lesson.goals || []).map((g) => '<li>' + esc(g) + '</li>').join('') + '</ul></div>' +
      '</header>' +
      '<div class="lesson-body">' + B.render(lesson.blocks) + '</div>' +
      '<footer class="lesson-foot">' +
        '<button type="button" class="btn ' + (p.done[lesson.lesson] ? 'btn-ghost' : 'btn-primary') + '" id="doneBtn">' +
          (p.done[lesson.lesson] ? '<i class="fas fa-check"></i> 완료한 강의' : '<i class="fas fa-flag-checkered"></i> 이 강의 완료로 표시') + '</button>' +
        '<div class="lesson-foot__nav">' +
          (prev ? '<a class="btn btn-ghost btn-sm" href="course.html?c=' + courseId + '&l=' + prev.lesson + '"><i class="fas fa-chevron-left"></i> ' + prev.lesson + '강</a>' : '') +
          (next ? '<a class="btn btn-ghost btn-sm" href="course.html?c=' + courseId + '&l=' + next.lesson + '">' + next.lesson + '강 <i class="fas fa-chevron-right"></i></a>' : '') +
        '</div>' +
      '</footer>';

    B.mount(el.body, {
      storePrefix: 'sr_check_' + courseId + '_l' + lesson.lesson,
      onQuiz: (right, total, bid) => {
        const q = progress();
        q.quiz[lesson.lesson + ':' + bid] = { right: right, total: total };
        saveProgress(q);
        renderFinal();
      }
    });

    document.getElementById('doneBtn').addEventListener('click', () => {
      const q = progress();
      q.done[lesson.lesson] = !q.done[lesson.lesson];
      saveProgress(q);
      renderToc();
      renderLesson(lesson);
      if (window.showToast) window.showToast(q.done[lesson.lesson] ? lesson.lesson + '강을 완료로 표시했습니다.' : '완료 표시를 취소했습니다.');
    });
    renderFinal();
    window.scrollTo(0, 0);
  }

  /* 수료 블록 (8강의 { type:'final' }) */
  function renderFinal() {
    const box = el.body.querySelector('[data-kind="final"]');
    if (!box) return;
    const p = progress();
    const total = manifest.lessons.length;
    const done = manifest.lessons.filter((l) => p.done[l.lesson]).length;
    let right = 0, asked = 0;
    Object.values(p.quiz).forEach((s) => { right += s.right; asked += s.total; });
    const rate = asked ? right / asked : 0;
    const passed = done === total && rate >= PASS;
    box.innerHTML = '<div class="bx-final__card' + (passed ? ' is-pass' : '') + '">' +
      '<div class="bx-final__icon"><i class="fas ' + (passed ? 'fa-award' : 'fa-hourglass-half') + '"></i></div>' +
      '<div><b>' + (passed ? '수료 기준을 충족했습니다' : '수료 기준') + '</b>' +
      '<p>강의 완료 ' + done + ' / ' + total + ' · 퀴즈 정답률 ' + (asked ? Math.round(rate * 100) + '%' : '—') +
      ' (기준: 전 강의 완료 + 정답률 ' + Math.round(PASS * 100) + '% 이상)</p>' +
      (passed ? '<p>수고하셨습니다. 이제 수급 레이더에서 실제 후보를 찾고, 8강 체크리스트로 한 종목씩 검증해 보세요.</p>' : '') +
      '</div></div>';
  }

  /* ---------- 시작 ---------- */
  fetch('data/course/' + courseId + '.json').then((r) => {
    if (!r.ok) throw new Error('manifest');
    return r.json();
  }).then((m) => {
    manifest = m;
    renderToc();
    const meta = m.lessons.find((l) => l.lesson === lessonNo);
    if (!meta) { gate(404); return; }
    return fetch(lessonUrl(meta), { credentials: 'same-origin' }).then((r) => {
      if (r.status === 401 || r.status === 403) { gate(r.status); return; }
      /* 로컬 정적 서버처럼 /api 가 없는 곳 → 로그인 안내 */
      if (!r.ok) { gate(meta.free ? 500 : 401); return; }
      return r.json().then(renderLesson);
    });
  }).catch(() => gate(500));

  /* 모바일 목록 */
  if (el.tocToggle && el.side) {
    el.tocToggle.addEventListener('click', (e) => { e.stopPropagation(); el.side.classList.toggle('is-open'); });
    document.addEventListener('click', (e) => {
      if (el.side.classList.contains('is-open') && !el.side.contains(e.target) && !el.tocToggle.contains(e.target)) el.side.classList.remove('is-open');
    });
  }
})();
