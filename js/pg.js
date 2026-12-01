/* ============================================================
   pg.js — 결제(PG) 어댑터
   provider: 'demo' | 'toss' | 'stripe'  (js/config.js 에서 설정)

   ■ demo   : 실제 결제 없음. 주문·결제기록만 저장하고 화면에 '테스트 모드' 표시.
   ■ toss   : 토스페이먼츠 v2 표준결제창(js.tosspayments.com/v2/standard).
              clientKey 는 공개키라 브라우저에서 사용 가능.
              ★ 승인(confirm)은 secretKey 가 필요하므로 반드시 백엔드에서 호출해야 합니다.
                config.pg.tossConfirmUrl 에 그 엔드포인트를 지정하세요.
   ■ stripe : Stripe Checkout. 세션 생성은 secretKey 가 필요하므로 백엔드 필수.
              config.pg.stripeCheckoutUrl 이 { url } 을 반환하면 그쪽으로 이동합니다.

   카드번호·CVC 등 결제수단 정보는 이 사이트에 저장하지 않습니다.
   ============================================================ */
(function () {
  'use strict';

  const SR = window.SR = window.SR || {};
  const cfg = (window.SR_CONFIG && window.SR_CONFIG.pg) || { provider: 'demo' };

  /* 국내 결제수단 코드 → 토스페이먼츠 method 매핑 */
  const TOSS_METHOD = {
    card: '카드',
    kakaopay: '카드',        // 토스 표준결제창은 카드/계좌이체/가상계좌/휴대폰/토스페이 제공
    naverpay: '카드',
    tosspay: '카드',
    bank_transfer: '계좌이체',
    bank_wire: '가상계좌'
  };

  const state = {
    provider: cfg.provider || 'demo',
    mode: (cfg.provider && cfg.provider !== 'demo') ? 'live' : 'test',
    sdk: null,
    lastKey: '',
    lastOrderId: ''
  };

  function isConfigured() {
    if (state.provider === 'toss') return !!cfg.tossClientKey;
    if (state.provider === 'stripe') return !!cfg.stripePublishableKey;
    return true; // demo
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector('script[data-pg="' + src + '"]')) return resolve();
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.dataset.pg = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('스크립트 로드 실패: ' + src));
      document.head.appendChild(s);
    });
  }

  async function ensureToss() {
    if (state.sdk) return state.sdk;
    await loadScript('https://js.tosspayments.com/v2/standard');
    if (!window.TossPayments) throw new Error('TossPayments SDK를 찾을 수 없습니다.');
    state.sdk = window.TossPayments(cfg.tossClientKey);
    return state.sdk;
  }

  /**
   * 결제 시작.
   * @param {Object} p
   * @param {string} p.orderId    주문번호 (중복 불가)
   * @param {string} p.orderName  상품명
   * @param {number} p.amount     금액 (리전 통화)
   * @param {string} p.currency   'KRW' | 'USD'
   * @param {string} p.region     'KR' | 'GLOBAL'
   * @param {string} p.method     결제수단 코드
   * @param {Object} p.customer   { name, email, phone }
   * @returns {Promise<{status:string, paymentKey?:string, redirect?:string}>}
   */
  async function requestPayment(p) {
    if (!isConfigured()) {
      throw new Error('PG 설정이 완료되지 않았습니다. js/config.js 의 키를 확인하세요.');
    }

    /* ---------- demo ---------- */
    if (state.provider === 'demo') {
      const key = 'DEMO_' + Date.now().toString(36).toUpperCase() +
        '_' + Math.random().toString(36).slice(2, 8).toUpperCase();
      state.lastKey = key;
      state.lastOrderId = p.orderId;
      return { status: 'sandbox', paymentKey: key };
    }

    /* ---------- toss (국내) ---------- */
    if (state.provider === 'toss') {
      if (p.region !== 'KR' || p.currency !== 'KRW') {
        throw new Error('토스페이먼츠는 원화(KRW) 결제에 사용합니다. 해외 결제는 Stripe를 설정하세요.');
      }
      const toss = await ensureToss();
      const origin = location.origin + location.pathname;
      await toss.requestPayment({
        method: TOSS_METHOD[p.method] || '카드',
        amount: p.amount,
        orderId: p.orderId,
        orderName: p.orderName,
        customerName: p.customer.name || undefined,
        customerEmail: p.customer.email || undefined,
        successUrl: origin + '?payment=success',
        failUrl: origin + '?payment=fail'
      });
      // 성공 시 PG가 위 URL로 리다이렉트하므로 아래는 실행되지 않습니다.
      return { status: 'redirecting' };
    }

    /* ---------- stripe (해외) ---------- */
    if (state.provider === 'stripe') {
      if (!cfg.stripeCheckoutUrl) {
        throw new Error('Stripe 결제 세션 생성 URL이 없습니다. config.pg.stripeCheckoutUrl 을 설정하세요.');
      }
      const res = await fetch(cfg.stripeCheckoutUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: p.orderId,
          orderName: p.orderName,
          amount: p.amount,
          currency: p.currency.toLowerCase(),
          email: p.customer.email,
          successUrl: location.origin + location.pathname + '?payment=success',
          cancelUrl: location.origin + location.pathname + '?payment=fail'
        })
      });
      if (!res.ok) throw new Error('결제 세션 생성 실패 (' + res.status + ')');
      const data = await res.json();
      if (!data.url) throw new Error('결제 URL을 받지 못했습니다.');
      return { status: 'redirecting', redirect: data.url };
    }

    throw new Error('알 수 없는 PG 제공자입니다: ' + state.provider);
  }

  /**
   * PG 리다이렉트 복귀 처리.
   * URL 파라미터 payment=success|fail 과 paymentKey/orderId/amount 를 읽습니다.
   * @returns {Promise<null|Object>} 처리 결과 (없으면 null)
   */
  async function handleReturn() {
    const qs = new URLSearchParams(location.search);
    const phase = qs.get('payment');
    if (!phase) return null;

    if (phase === 'fail') {
      return {
        ok: false,
        status: 'failed',
        orderId: qs.get('orderId') || '',
        message: qs.get('message') || '결제가 취소되었거나 실패했습니다.'
      };
    }

    const paymentKey = qs.get('paymentKey') || '';
    const orderId = qs.get('orderId') || '';
    const amount = Number(qs.get('amount') || 0);

    if (state.provider === 'toss') {
      if (!cfg.tossConfirmUrl) {
        return {
          ok: false,
          status: 'pending',
          orderId: orderId,
          paymentKey: paymentKey,
          message: '승인(confirm) 백엔드가 설정되지 않아 결제가 확정되지 않았습니다.'
        };
      }
      try {
        const res = await fetch(cfg.tossConfirmUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paymentKey: paymentKey, orderId: orderId, amount: amount })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, status: 'failed', orderId: orderId, message: data.message || '승인 실패', paymentKey: paymentKey };
        }
        return { ok: true, status: 'approved', orderId: orderId, paymentKey: paymentKey, amount: amount };
      } catch (err) {
        return { ok: false, status: 'pending', orderId: orderId, paymentKey: paymentKey, message: '승인 요청 중 오류가 발생했습니다.' };
      }
    }

    /* stripe: 리다이렉트 URL 파라미터는 누구나 조작할 수 있으므로 승인 근거가 될 수 없습니다.
       최종 승인은 Stripe webhook(checkout.session.completed)을 받은 백엔드만 기록해야 합니다. */
    if (state.provider === 'stripe') {
      return {
        ok: false,
        status: 'pending',
        orderId: orderId,
        message: '결제가 접수되었습니다. 최종 승인 결과는 이메일로 안내됩니다.'
      };
    }

    /* demo: 데모 결제는 리다이렉트를 쓰지 않으므로 payment=success 복귀는 수동 조작된 URL입니다.
       아무것도 기록하지 않고 무시합니다. */
    return {
      ok: false,
      status: 'ignored',
      orderId: orderId,
      message: '유효하지 않은 결제 복귀 요청입니다.'
    };
  }

  /** 결제 기록 저장 (payments 테이블) */
  async function recordPayment(record) {
    const payload = Object.assign({
      provider: state.provider,
      mode: state.mode,
      created: new Date().toISOString()
    }, record);
    try {
      const res = await fetch('tables/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (err) {
      // 결제기록 실패는 주문 자체를 막지 않습니다(운영 시 서버 로그로 보완).
      console.warn('[pg] payments 저장 실패:', err.message);
      return null;
    }
  }

  /** 주문 상태 갱신 (PATCH) */
  async function updateOrder(orderRecordId, patch) {
    if (!orderRecordId) return null;
    try {
      const res = await fetch('tables/orders/' + orderRecordId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (err) {
      console.warn('[pg] 주문 상태 갱신 실패:', err.message);
      return null;
    }
  }

  SR.pg = {
    state: state,
    isConfigured: isConfigured,
    requestPayment: requestPayment,
    handleReturn: handleReturn,
    recordPayment: recordPayment,
    updateOrder: updateOrder,
    /** 화면 표시용 라벨 */
    label: function () {
      if (state.provider === 'toss') return '토스페이먼츠';
      if (state.provider === 'stripe') return 'Stripe';
      return '데모(테스트)';
    },
    isLive: function () { return state.provider !== 'demo'; }
  };
})();
