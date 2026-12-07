/* ============================================================
   supply-radar — shared site behaviour
   ============================================================ */
(function () {
  'use strict';

  /* ---------- Header ---------- */
  const header = document.querySelector('.site-header');
  if (header) {
    const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ---------- Mobile nav ---------- */
  const navToggle = document.querySelector('.nav-toggle');
  const navLinks = document.querySelector('.nav__links');
  if (navToggle && navLinks) {
    navToggle.addEventListener('click', () => {
      const open = navLinks.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', String(open));
      navToggle.innerHTML = open ? '<i class="fas fa-times"></i>' : '<i class="fas fa-bars"></i>';
    });
    navLinks.addEventListener('click', (e) => {
      if (e.target.closest('a')) {
        navLinks.classList.remove('is-open');
        navToggle.setAttribute('aria-expanded', 'false');
        navToggle.innerHTML = '<i class="fas fa-bars"></i>';
      }
    });
  }

  /* ---------- Reveal on scroll ---------- */
  const revealEls = document.querySelectorAll('.reveal');
  if (revealEls.length) {
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -60px 0px' });
      revealEls.forEach((el) => io.observe(el));
    } else {
      revealEls.forEach((el) => el.classList.add('is-in'));
    }
  }

  /* ---------- Accordions (FAQ / curriculum) ---------- */
  document.querySelectorAll('[data-accordion]').forEach((wrap) => {
    const single = wrap.dataset.accordion === 'single';
    wrap.addEventListener('click', (e) => {
      const trigger = e.target.closest('.faq__q, .lesson__head');
      if (!trigger) return;
      const item = trigger.parentElement;
      const open = item.classList.contains('is-open');
      if (single) {
        Array.from(wrap.children).forEach((c) => c.classList.remove('is-open'));
      }
      item.classList.toggle('is-open', !open);
      trigger.setAttribute('aria-expanded', String(!open));
    });
  });

  /* ---------- Toast ---------- */
  let toastHost = document.querySelector('.toast-host');
  window.showToast = function (message, type) {
    if (!toastHost) {
      toastHost = document.createElement('div');
      toastHost.className = 'toast-host';
      document.body.appendChild(toastHost);
    }
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'error' ? ' toast--err' : '');
    const icon = type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check';
    el.innerHTML = '<i class="fas ' + icon + '"></i><span></span>';
    el.querySelector('span').textContent = message;
    toastHost.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .3s, transform .3s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      setTimeout(() => el.remove(), 320);
    }, 4200);
  };

  /* ---------- Ticker (실시간 시세 연동 · 실패 시 정적 폴백) ---------- */
  const tickerTrack = document.querySelector('.ticker__track[data-ticker]');
  if (tickerTrack) {
    const fallback = [
      { n: '삼성전자', p: '—', d: '연결 중', up: true },
      { n: 'SK하이닉스', p: '—', d: '연결 중', up: true },
      { n: 'NVDA', p: '—', d: '연결 중', up: true },
      { n: 'AAPL', p: '—', d: '연결 중', up: true }
    ];

    const fmtPx = (s) => s.market === 'kr'
      ? Math.round(s.price).toLocaleString('ko-KR')
      : (s.price < 10 ? s.price.toFixed(3) : s.price.toFixed(2));

    function tickerItems() {
      const stocks = (window.SR && SR.market && SR.market.stocks) || [];
      if (!stocks.length) return fallback;
      return stocks.filter((s) => s.market === 'kr').slice(0, 6)
        .concat(stocks.filter((s) => s.market === 'global').slice(0, 5))
        .map((s) => ({
          n: s.name,
          p: fmtPx(s),
          d: (s.chg >= 0 ? '+' : '') + s.chg.toFixed(2) + '%',
          up: s.chg >= 0
        }));
    }

    function paintTicker() {
      const html = tickerItems().map((it) =>
        '<div class="ticker__item"><b>' + it.n + '</b><span>' + it.p + '</span>' +
        '<span class="' + (it.up ? 'up' : 'down') + '">' + it.d + '</span></div>'
      ).join('');
      /* 무한 스크롤을 위해 2배로 복제 */
      tickerTrack.innerHTML = html + html;
    }

    paintTicker();
    window.addEventListener('sr:quotes', paintTicker);
  }

  /* ---------- Newsletter (subscribers table) ---------- */
  document.querySelectorAll('form[data-subscribe]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const emailInput = form.querySelector('input[type="email"]');
      const market = form.querySelector('[name="market"]');
      const btn = form.querySelector('button[type="submit"]');
      const email = (emailInput.value || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        window.showToast('올바른 이메일 주소를 입력해 주세요.', 'error');
        emailInput.focus();
        return;
      }
      const original = btn.textContent;
      btn.disabled = true;
      btn.textContent = '등록 중...';
      try {
        const res = await fetch('tables/subscribers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email,
            market: (market && market.value) || '둘 다',
            interest: form.dataset.interest || '업데이트 소식',
            source: location.pathname.split('/').pop() || 'index.html',
            agree: true,
            created: new Date().toISOString()
          })
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        form.reset();
        window.showToast('알림 신청이 접수되었습니다. 소식이 생기면 이 이메일로 알려 드립니다.');
      } catch (err) {
        window.showToast('등록에 실패했습니다. 잠시 후 다시 시도해 주세요.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = original;
      }
    });
  });

  /* ---------- Inquiry form ---------- */
  document.querySelectorAll('form[data-inquiry]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const name = (fd.get('name') || '').trim();
      const email = (fd.get('email') || '').trim();
      const message = (fd.get('message') || '').trim();
      if (name.length < 2) return window.showToast('이름을 2자 이상 입력해 주세요.', 'error');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return window.showToast('올바른 이메일을 입력해 주세요.', 'error');
      if (message.length < 5) return window.showToast('문의 내용을 5자 이상 입력해 주세요.', 'error');

      const btn = form.querySelector('button[type="submit"]');
      const original = btn.textContent;
      btn.disabled = true;
      btn.textContent = '전송 중...';
      try {
        const res = await fetch('tables/inquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name,
            email: email,
            category: fd.get('category') || '기타',
            message: message,
            status: '접수',
            created: new Date().toISOString()
          })
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        form.reset();
        window.showToast('문의가 접수되었습니다. 영업일 기준 1~2일 내에 회신드립니다.');
      } catch (err) {
        window.showToast('전송에 실패했습니다. 잠시 후 다시 시도해 주세요.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = original;
      }
    });
  });

  /* ---------- Footer year ---------- */
  document.querySelectorAll('[data-year]').forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });

  /* ---------- 사업자 정보 (js/config.js business — 채운 항목만) ---------- */
  const biz = (window.SR_CONFIG && window.SR_CONFIG.business) || {};
  const BIZ_LABELS = [['name', '상호'], ['owner', '대표'], ['regNo', '사업자등록번호'], ['mailOrderNo', '통신판매업 신고'],
    ['address', '주소'], ['email', '이메일'], ['phone', '전화'], ['hosting', '호스팅 제공']];
  const bizItems = BIZ_LABELS.filter((x) => biz[x[0]]);
  if (bizItems.length) {
    document.querySelectorAll('.site-footer .footer-bottom').forEach((bottom) => {
      const box = document.createElement('div');
      box.className = 'biz-info';
      bizItems.forEach((x) => {
        const item = document.createElement('span');
        item.textContent = x[1] + ' ' + biz[x[0]];
        box.appendChild(item);
      });
      bottom.parentNode.insertBefore(box, bottom);
    });
  }
})();
