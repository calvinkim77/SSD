/* ============================================================
   checkout.js — 상품 선택 · 결제수단 · PG 결제 · 주문 저장
   PG 어댑터(js/pg.js)를 통해 실제 결제창을 호출합니다.
   provider = demo 이면 결제 없이 주문/결제기록만 저장합니다.
   ============================================================ */
(function () {
  'use strict';

  const SR = window.SR;
  const products = SR.products;

  /* ---------- state ---------- */
  const params = new URLSearchParams(location.search);
  const initialId = params.get('product');
  const state = {
    /* 준비 중(status: 'soon') 상품은 결제 불가 — 링크로 들어와도 판매 중 상품으로 바꾸고 안내한다 */
    productId: initialId && SR.isOnSale(initialId) ? initialId : 'ebook-full',
    region: 'KR',
    method: '',
    coupon: '',
    submitting: false
  };

  /* ---------- elements ---------- */
  const el = {
    productSelect: document.getElementById('productSelect'),
    productDetail: document.getElementById('productDetail'),
    regionSeg: document.getElementById('regionSeg'),
    payList: document.getElementById('payList'),
    chosenPay: document.getElementById('chosenPay'),
    summaryItems: document.getElementById('summaryItems'),
    sumSubtotal: document.getElementById('sumSubtotal'),
    sumDiscount: document.getElementById('sumDiscount'),
    sumVat: document.getElementById('sumVat'),
    sumTotal: document.getElementById('sumTotal'),
    form: document.getElementById('orderForm'),
    submitBtn: document.getElementById('submitBtn'),
    submitLabel: document.getElementById('submitLabel'),
    agreeAll: document.getElementById('agreeAll'),
    modal: document.getElementById('receiptModal'),
    receiptBody: document.getElementById('receiptBody'),
    receiptTitle: document.getElementById('receiptTitle'),
    receiptNotice: document.getElementById('receiptNotice'),
    copyBtn: document.getElementById('copyOrderBtn'),
    closeBtn: document.getElementById('closeModalBtn'),
    pgNotice: document.getElementById('pgNotice'),
    pgBadge: document.getElementById('pgBadge')
  };

  if (!el.form) return; /* 결제 페이지가 아니면 종료 */

  const product = () => products[state.productId];

  /* 사용자 입력·URL 파라미터를 HTML에 넣을 때 반드시 거친다 (규칙 4) */
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  function receiptRows(rows) {
    return rows.map((r) =>
      '<div class="receipt__row"><span>' + esc(r[0]) + '</span><b>' + (r[1] ? esc(r[1]) : '—') + '</b></div>'
    ).join('');
  }

  /* ---------- formatting ---------- */
  function money(krw) {
    if (state.region === 'GLOBAL') {
      const usd = Math.max(1, Math.round(krw / SR.fx.USD));
      return SR.formatUSD(usd);
    }
    return SR.formatKRW(krw);
  }

  /* 결제 통화 기준 금액 */
  function chargeAmount(krw) {
    return state.region === 'GLOBAL'
      ? Math.max(1, Math.round(krw / SR.fx.USD))
      : Math.round(krw);
  }

  /* ---------- product select ---------- */
  function buildProductSelect() {
    el.productSelect.innerHTML = Object.keys(products).filter(SR.isOnSale).map((key) => {
      const p = products[key];
      const label = p.name + ' — ' + SR.formatKRW(p.price) +
        (p.type === 'membership' ? ' /월' : '');
      return '<option value="' + key + '"' + (key === state.productId ? ' selected' : '') + '>' + label + '</option>';
    }).join('');
  }

  function renderProductDetail() {
    const p = product();
    if (!p) return;
    el.productDetail.innerHTML =
      '<div style="display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap">' +
        '<div style="flex:1 1 240px">' +
          '<span class="chip chip--teal">' + p.short + '</span>' +
          '<h3 style="font-size:16px;margin:12px 0 8px">' + p.name + '</h3>' +
          '<p style="font-size:13px;color:var(--muted);line-height:1.7">' + p.desc + '</p>' +
          (p.duration ? '<p style="font-size:12px;color:var(--muted-2);margin-top:8px;font-family:var(--font-mono)">' + p.duration + '</p>' : '') +
          (p.pages ? '<p style="font-size:12px;color:var(--muted-2);margin-top:8px;font-family:var(--font-mono)">' + p.pages + '</p>' : '') +
          (p.id === 'ebook-full'
            ? '<a href="read.html" style="display:inline-flex;align-items:center;gap:7px;margin-top:12px;font-size:12px;color:var(--teal)">' +
              '<i class="fas fa-book-open"></i> 1–2장 무료 미리 읽기</a>'
            : '') +
        '</div>' +
        '<div style="text-align:right;flex:0 0 auto;margin-left:auto">' +
          (p.listPrice > p.price ? '<span class="price-old">' + money(p.listPrice) + '</span>' : '') +
          '<span class="price" style="font-size:22px">' + money(p.price) + '</span>' +
          '<span class="plan__note" style="display:block">VAT 포함</span>' +
        '</div>' +
      '</div>';
  }

  /* ---------- payment methods ---------- */
  function renderPayMethods() {
    const list = SR.paymentMethods[state.region] || [];
    if (!state.method || !list.some((m) => m.code === state.method)) {
      state.method = list[0] ? list[0].code : '';
    }
    el.payList.innerHTML = list.map((m) => (
      '<label class="pay-opt">' +
        '<input type="radio" name="payment_method" value="' + m.code + '"' +
          (m.code === state.method ? ' checked' : '') + '>' +
        '<span class="pay-opt__ico"><i class="fas ' + m.icon + '"></i></span>' +
        '<span class="pay-opt__txt"><b>' + m.label + '</b><span>' + m.desc + '</span></span>' +
        '<span class="pay-opt__tag">' + m.tag + '</span>' +
      '</label>'
    )).join('');
    renderChosenPay();
  }

  function currentMethod() {
    const list = SR.paymentMethods[state.region] || [];
    return list.find((m) => m.code === state.method) || null;
  }

  function renderChosenPay() {
    const m = currentMethod();
    if (!m) {
      el.chosenPay.innerHTML = '<i class="fas fa-circle-notch" style="color:var(--muted-2)"></i>' +
        '<span style="color:var(--muted-2);font-weight:400">아직 선택하지 않았습니다</span>';
      return;
    }
    el.chosenPay.innerHTML = '<span class="pay-opt__ico" style="width:28px;height:28px;font-size:12px">' +
      '<i class="fas ' + m.icon + '"></i></span><span>' + m.label +
      ' <span style="font-weight:400;color:var(--muted-2);font-size:11.5px">· ' +
      (state.region === 'KR' ? '국내' : '해외') + '</span></span>';
  }

  /* ---------- summary ---------- */
  function computeTotals() {
    const p = product();
    const listPrice = p.listPrice || p.price;
    const base = p.price;

    // 1) 정가 대비 기본 할인
    const priceOff = listPrice > base ? listPrice - base : 0;

    // 2) 쿠폰 할인 (판매가 기준)
    const code = (state.coupon || '').trim().toUpperCase();
    let couponOff = 0;
    if (code === 'RADAR10') couponOff = Math.round(base * 0.1);
    else if (code === 'KRW5000' && base > 5000) couponOff = 5000;

    const discount = priceOff + couponOff;
    const charged = Math.max(0, listPrice - discount);

    return { listPrice, base, discount, charged };
  }

  function renderSummary() {
    const p = product();
    const t = computeTotals();
    const vat = Math.round(t.charged / 11);

    el.summaryItems.innerHTML =
      '<div style="display:flex;gap:12px;align-items:flex-start;padding:12px;border:1px solid var(--line);border-radius:10px;background:rgba(8,13,21,.5)">' +
        '<span style="width:34px;height:34px;border-radius:9px;display:grid;place-items:center;background:rgba(51,229,208,.1);border:1px solid rgba(51,229,208,.24);color:var(--teal);flex-shrink:0">' +
          '<i class="fas ' + (p.type === 'ebook' ? 'fa-book' : p.type === 'membership' ? 'fa-file-lines' : 'fa-graduation-cap') + '"></i>' +
        '</span>' +
        '<span style="flex:1;min-width:0">' +
          '<b style="display:block;font-size:13px;line-height:1.5">' + p.name + '</b>' +
          '<span style="font-size:11.5px;color:var(--muted-2)">' + p.short + '</span>' +
        '</span>' +
        '<b class="mono" style="font-size:13px;white-space:nowrap">' + money(p.price) + '</b>' +
      '</div>';

    el.sumSubtotal.textContent = money(t.listPrice);
    el.sumDiscount.textContent = t.discount > 0 ? '-' + money(t.discount) : money(0);
    el.sumVat.textContent = money(vat);
    el.sumTotal.textContent = money(t.charged);
  }

  /* ---------- order no ---------- */
  function makeOrderNo() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const datePart = '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    return 'SR-' + datePart + '-' + rand;
  }

  /* ---------- receipt ---------- */
  function showReceipt(order, extra) {
    const rows = [
      ['주문번호', order.order_no],
      ['상품', order.product_name],
      ['결제 금액', order.currency === 'USD' ? SR.formatUSD(order.amount) : SR.formatKRW(order.amount)],
      ['결제 수단', order.payment_method],
      ['결제 리전', order.payment_region === 'KR' ? '국내 (KRW)' : '해외 (USD)'],
      ['주문자', order.buyer_name],
      ['이메일', order.buyer_email],
      ['관심 시장', order.market_interest],
      ['상태', order.status]
    ];
    if (extra && extra.paymentKey) rows.push(['결제 키', extra.paymentKey]);
    if (extra && extra.provider) rows.push(['PG', extra.provider]);

    el.receiptBody.innerHTML = receiptRows(rows);

    if (el.receiptTitle) {
      el.receiptTitle.textContent = (extra && extra.approved)
        ? '결제가 완료되었습니다'
        : '주문이 접수되었습니다';
    }
    if (el.receiptNotice) {
      el.receiptNotice.innerHTML = (extra && extra.approved)
        ? '<b>결제 완료</b> — <a href="classroom.html">내 강의실</a>에서 <b>' + esc(order.buyer_email) + '</b> 과 주문번호 <b>' + esc(order.order_no) + '</b> 로 로그인하면 바로 열람할 수 있습니다.'
        : '<b>' + esc((extra && extra.label) || '데모(테스트) 모드') + '</b> — 실제 카드 승인 없이 주문과 결제 기록만 저장되었습니다. ' +
          '운영 시 <code>js/config.js</code> 의 <code>pg.provider</code> 를 <code>toss</code> 또는 <code>stripe</code> 로 바꾸면 실제 결제창이 열립니다.';
    }

    el.modal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    el.copyBtn.dataset.orderNo = order.order_no;
  }

  function closeReceipt() {
    el.modal.classList.remove('is-open');
    document.body.style.overflow = '';
  }

  /* ---------- PG 상태 표시 ---------- */
  function renderPgState() {
    if (!SR.pg) return;
    const live = SR.pg.isLive();
    const configured = SR.pg.isConfigured();
    const label = SR.pg.label();

    if (el.pgBadge) {
      el.pgBadge.textContent = live ? label : '데모 모드';
      el.pgBadge.style.color = live ? 'var(--teal)' : 'var(--amber)';
      el.pgBadge.style.borderColor = live ? 'rgba(51,229,208,.4)' : 'rgba(255,176,32,.4)';
    }
    if (el.pgNotice) {
      if (live && !configured) {
        el.pgNotice.innerHTML = '<b>PG 설정 필요</b> — <code>js/config.js</code> 에 ' + label +
          ' 키가 비어 있습니다. 키를 채우기 전까지 결제창이 열리지 않습니다.';
      } else if (live) {
        el.pgNotice.innerHTML = '<b>' + label + ' 연동됨</b> — 결제 버튼을 누르면 ' + label +
          ' 결제창이 열립니다. 카드 정보는 이 사이트에 저장되지 않습니다.';
      } else {
        el.pgNotice.innerHTML = '<b>데모 모드</b> — 실제 카드 승인 없이 주문과 결제 기록만 저장됩니다. ' +
          '운영 시 <code>js/config.js</code> 의 <code>pg.provider</code> 를 <code>toss</code>(국내) 또는 ' +
          '<code>stripe</code>(해외)로 바꾸면 실제 결제창이 열립니다.';
      }
    }
  }

  /* ---------- 테이블 저장 ---------- */
  async function saveOrder(payload) {
    const res = await fetch('tables/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json().catch(() => null);
  }

  /* ---------- submit ---------- */
  async function submitOrder(e) {
    e.preventDefault();
    if (state.submitting) return;

    const form = el.form;
    const fd = new FormData(form);

    const name = (fd.get('buyer_name') || '').trim();
    const email = (fd.get('buyer_email') || '').trim();

    if (name.length < 2) {
      window.showToast('이름을 2자 이상 입력해 주세요.', 'error');
      form.querySelector('[name="buyer_name"]').focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      window.showToast('올바른 이메일 주소를 입력해 주세요.', 'error');
      form.querySelector('[name="buyer_email"]').focus();
      return;
    }
    const required = ['agree_terms', 'agree_privacy', 'agree_refund'];
    const missing = required.filter((k) => !form.querySelector('[name="' + k + '"]').checked);
    if (missing.length) {
      window.showToast('필수 약관 3개에 모두 동의해 주세요.', 'error');
      return;
    }

    if (!SR.pg) {
      window.showToast('결제 모듈을 불러오지 못했습니다. 페이지를 새로고침해 주세요.', 'error');
      return;
    }

    const p = product();
    const t = computeTotals();
    const m = currentMethod();
    const amount = chargeAmount(t.charged);
    const currency = state.region === 'GLOBAL' ? 'USD' : 'KRW';
    const live = SR.pg.isLive();

    if (t.charged <= 0) {
      window.showToast('결제 금액이 0원입니다. 쿠폰을 확인해 주세요.', 'error');
      return;
    }

    const orderNo = makeOrderNo();
    const isMonthly = p.type === 'membership';

    const payload = {
      order_no: orderNo,
      product_id: p.id,
      product_name: p.name,
      product_type: p.type,
      amount: amount,
      currency: currency,
      payment_region: state.region,
      payment_method: m ? m.label : '',
      buyer_name: name,
      buyer_email: email,
      buyer_phone: (fd.get('buyer_phone') || '').trim(),
      market_interest: fd.get('market_interest') || '둘 다',
      coupon: state.coupon || '',   /* 서버가 금액을 다시 계산할 때 사용 (functions/tables) */
      memo: [
        (fd.get('memo') || '').trim(),
        state.coupon ? '쿠폰: ' + state.coupon : '',
        isMonthly ? '월 구독' : ''
      ].filter(Boolean).join(' | '),
      status: live ? '결제 대기' : '접수',
      agree_terms: true,
      agree_privacy: true,
      agree_refund: true,
      created: new Date().toISOString()
    };

    const originalLabel = el.submitLabel.textContent;
    state.submitting = true;
    el.submitBtn.disabled = true;
    el.submitLabel.textContent = live ? '결제창 여는 중...' : '저장 중...';

    let orderRow = null;
    try {
      /* 1) 주문 먼저 저장 (PG 실패해도 주문 이력이 남도록) */
      orderRow = await saveOrder(payload);
    } catch (err) {
      window.showToast('주문 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.', 'error');
      state.submitting = false;
      el.submitBtn.disabled = false;
      el.submitLabel.textContent = originalLabel;
      return;
    }

    if (orderRow && orderRow.id) {
      try { sessionStorage.setItem('sr_last_order_row', orderRow.id); } catch (err) { /* ignore */ }
    }

    /* 2) PG 결제 요청 */
    let result;
    try {
      result = await SR.pg.requestPayment({
        orderId: orderNo,
        orderName: p.name,
        amount: amount,
        currency: currency,
        region: state.region,
        method: state.method,
        customer: { name: name, email: email, phone: (fd.get('buyer_phone') || '').trim() }
      });
    } catch (err) {
      /* 결제 실패 → 주문 상태 되돌리기 + 결제 실패 기록 */
      if (orderRow && orderRow.id) {
        SR.pg.updateOrder(orderRow.id, { status: '결제 실패' });
      }
      await SR.pg.recordPayment({
        order_no: orderNo,
        payment_key: '',
        status: 'failed',
        amount: amount,
        currency: currency,
        method: m ? m.label : '',
        payment_region: state.region,
        order_name: p.name,
        failure_message: err.message || '결제 요청 실패',
        approved_at: ''
      });
      window.showToast(err.message || '결제 요청에 실패했습니다.', 'error');
      state.submitting = false;
      el.submitBtn.disabled = false;
      el.submitLabel.textContent = originalLabel;
      return;
    }

    /* 3) 리다이렉트형 PG (토스·Stripe) */
    if (result.status === 'redirecting') {
      if (result.redirect) {
        /* Stripe: 세션 URL로 이동 */
        location.href = result.redirect;
        return;
      }
      /* 토스: requestPayment 가 successUrl로 이동시킴 */
      window.showToast('결제창으로 이동합니다...');
      return;
    }

    /* 4) 즉시 완료형 (demo / sandbox) */
    const approved = result.status === 'approved';
    const finalStatus = approved
      ? '결제 완료'
      : (result.status === 'sandbox' ? '결제 대기(샌드박스)' : '결제 대기');

    await SR.pg.recordPayment({
      order_no: orderNo,
      payment_key: result.paymentKey || '',
      status: result.status === 'sandbox' ? 'sandbox' : (result.status || 'requested'),
      amount: amount,
      currency: currency,
      method: m ? m.label : '',
      payment_region: state.region,
      order_name: p.name,
      failure_message: '',
      approved_at: approved ? new Date().toISOString() : ''
    });

    if (orderRow && orderRow.id) {
      SR.pg.updateOrder(orderRow.id, { status: finalStatus });
    }

    showReceipt(
      Object.assign({}, payload, { status: finalStatus }),
      {
        approved: approved,
        paymentKey: result.paymentKey || '',
        provider: SR.pg.label(),
        label: SR.pg.label()
      }
    );
    window.showToast(approved ? '결제가 완료되었습니다.' : '주문이 접수되었습니다.');

    form.reset();
    el.agreeAll.checked = false;
    state.coupon = '';
    renderSummary();

    state.submitting = false;
    el.submitBtn.disabled = false;
    el.submitLabel.textContent = originalLabel;
  }

  /* ---------- PG 복귀 처리 (successUrl / failUrl) ---------- */
  async function handlePgReturn() {
    if (!SR.pg) return;
    let outcome;
    try {
      outcome = await SR.pg.handleReturn();
    } catch (err) {
      console.warn('[checkout] PG 복귀 처리 오류:', err);
      return;
    }
    if (!outcome) return;

    if (outcome.ok) {
      /* 승인 기록과 주문 '결제 완료' 변경은 서버(functions/api/toss/confirm.js)가 이미 마쳤다.
         브라우저는 결과만 보여준다. */

      if (el.receiptTitle) el.receiptTitle.textContent = '결제가 완료되었습니다';
      el.receiptBody.innerHTML = receiptRows([
        ['주문번호', outcome.orderId],
        ['결제 금액', SR.formatKRW(outcome.amount || 0)],
        ['결제 키', outcome.paymentKey],
        ['상태', '승인 완료']
      ]);
      if (el.receiptNotice) {
        el.receiptNotice.innerHTML = '<b>결제 승인 완료</b> — 결제에 쓴 이메일과 주문번호 <b>' + esc(outcome.orderId) + '</b> 로 ' +
          '<a href="classroom.html">내 강의실</a>에 로그인하면 바로 수강·열람할 수 있습니다. 주문번호를 꼭 보관해 주세요.';
      }
      if (el.copyBtn) el.copyBtn.dataset.orderNo = outcome.orderId || '';
      el.modal.classList.add('is-open');
      document.body.style.overflow = 'hidden';
      window.showToast('결제가 완료되었습니다.');
    } else if (outcome.status === 'ignored') {
      /* 데모 모드에서 조작된 복귀 URL — 아무것도 기록하지 않음 */
      console.warn('[checkout] 무시된 결제 복귀 요청:', outcome.message);
    } else {
      window.showToast(outcome.message || '결제가 완료되지 않았습니다.', 'error');
      if (outcome.status === 'pending' && el.pgNotice) {
        el.pgNotice.innerHTML = '<b>승인 대기</b> — ' + esc(outcome.message || '') +
          '<br>결제는 요청되었지만 최종 승인이 완료되지 않았습니다. <code>js/config.js</code> 의 ' +
          '<code>pg.tossConfirmUrl</code> 에 승인 API를 연결하세요.';
      }
    }

    /* URL 정리 */
    try {
      const url = new URL(location.href);
      ['payment', 'paymentKey', 'orderId', 'amount', 'message', 'code'].forEach((k) => url.searchParams.delete(k));
      history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash);
    } catch (err) { /* ignore */ }
  }

  /* ---------- events ---------- */
  el.productSelect.addEventListener('change', () => {
    state.productId = el.productSelect.value;
    const url = new URL(location.href);
    url.searchParams.set('product', state.productId);
    history.replaceState(null, '', url);
    renderProductDetail();
    renderSummary();
    renderPgState();
  });

  el.regionSeg.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-region]');
    if (!btn) return;
    Array.from(el.regionSeg.children).forEach((b) => {
      b.classList.remove('is-active');
      b.setAttribute('aria-selected', 'false');
    });
    btn.classList.add('is-active');
    btn.setAttribute('aria-selected', 'true');
    state.region = btn.dataset.region;
    state.method = '';
    renderPayMethods();
    renderProductDetail();
    renderSummary();
  });

  el.payList.addEventListener('change', (e) => {
    if (e.target.name !== 'payment_method') return;
    state.method = e.target.value;
    renderChosenPay();
  });

  // 쿠폰: 입력 후 반영
  const couponInput = el.form.querySelector('[name="coupon"]');
  if (couponInput) {
    couponInput.addEventListener('change', () => {
      state.coupon = couponInput.value;
      const code = state.coupon.trim().toUpperCase();
      if (code && code !== 'RADAR10' && code !== 'KRW5000') {
        window.showToast('사용할 수 없는 쿠폰 코드입니다.', 'error');
      } else if (code) {
        window.showToast('쿠폰이 적용되었습니다.');
      }
      renderSummary();
    });
  }

  el.agreeAll.addEventListener('change', () => {
    el.form.querySelectorAll('input[name^="agree_"]').forEach((cb) => {
      cb.checked = el.agreeAll.checked;
    });
  });

  el.form.addEventListener('submit', submitOrder);
  el.closeBtn.addEventListener('click', closeReceipt);
  el.copyBtn.addEventListener('click', async () => {
    const no = el.copyBtn.dataset.orderNo || '';
    try {
      await navigator.clipboard.writeText(no);
      window.showToast('주문번호를 복사했습니다: ' + no);
    } catch (err) {
      window.showToast('주문번호: ' + no);
    }
  });
  el.modal.addEventListener('click', (e) => {
    if (e.target === el.modal) closeReceipt();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && el.modal.classList.contains('is-open')) closeReceipt();
  });

  /* ---------- init ---------- */
  /* 해외 결제는 Stripe 키가 설정됐을 때만 연다 (그 전에는 국내 결제만) */
  const pgCfg = (window.SR_CONFIG && window.SR_CONFIG.pg) || {};
  const globalTab = el.regionSeg.querySelector('[data-region="GLOBAL"]');
  if (globalTab && !(pgCfg.provider === 'stripe' && pgCfg.stripePublishableKey)) globalTab.hidden = true;
  if (initialId && products[initialId] && !SR.isOnSale(initialId) && window.showToast) {
    window.showToast(products[initialId].name + '은(는) 준비 중이라 아직 결제를 받지 않습니다. 오픈 알림은 가격 페이지에서 신청할 수 있습니다.', 'error');
  }
  buildProductSelect();
  renderProductDetail();
  renderPayMethods();
  renderSummary();
  renderPgState();
  handlePgReturn();
})();
