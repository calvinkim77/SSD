/* ============================================================
   사이트 설정 — PG · 수급 API · 동작 모드
   실제 운영 시 이 파일의 키만 채우면 됩니다.
   ============================================================ */
window.SR_CONFIG = {
  version: '3.0.0',

  /* 데이터 모드: 'auto' | 'local' | 'remote'
     auto = API가 설정되어 있으면 시도하고, 실패하면 내장 데이터로 폴백 */
  dataMode: 'auto',

  /* ---------- 사업자 정보 (전자상거래법 제10조 표시 의무) ----------
     사업자등록·통신판매업 신고를 마친 뒤 실제 값으로 채운다.
     채운 항목만 모든 페이지 푸터에 표시된다 (js/site.js).
     비어 있으면 tools/check_site.py 가 경고하고, --release 검사는 실패한다 — 판매 개시 전 필수. */
  business: {
    name: '',            // 상호
    owner: '',           // 대표자
    regNo: '',           // 사업자등록번호 000-00-00000
    mailOrderNo: '',     // 통신판매업 신고번호 제0000-서울○○-0000호
    address: '',         // 사업장 소재지
    email: '',           // 고객 문의 이메일
    phone: '',           // 전화번호 (선택)
    hosting: 'Cloudflare, Inc.'  // 호스팅 서비스 제공자
  },

  /* ---------- 수급/시세 API ----------
     baseUrl 을 비워도 현재가·등락률·PER·PBR 은 js/live.js 가
     Yahoo Finance 에서 실시간으로 받아옵니다 (105종목).
     외국인·기관 순매수/거래량 배수는 이 내장 샘플값이 표시됩니다.
     응답 형식은 js/supply-api.js 상단 주석 참고.
     KRX·증권사 API는 CORS를 허용하지 않으므로 반드시 프록시(Worker)를 거쳐야 합니다. */
  marketApi: {
    baseUrl: '',                        // 예: 'https://sr-market-proxy.example.workers.dev'
    quotesPath: '/api/quotes',          // ?market=kr|global
    flowPath: '/api/flow',              // ?code=005930&days=20
    timeoutMs: 3500
  },

  /* ---------- 결제(PG) ----------
     provider: 'demo' | 'toss' | 'stripe'
     demo   = 실제 결제 없이 주문만 저장 (기본값, 화면에 테스트 모드 표시)
     toss   = 토스페이먼츠 결제창. clientKey 필요 + 승인(confirm)은 백엔드 필수
     stripe = Stripe Checkout. publishableKey + 세션 생성 백엔드 필수 */
  pg: {
    provider: 'demo',
    tossClientKey: '',                  // test_ck_... / live_ck_...
    tossConfirmUrl: '/api/toss/confirm', // Cloudflare Function (functions/api/toss/confirm.js)
    stripePublishableKey: '',
    stripeCheckoutUrl: '',              // POST { ... } → { url } 반환하는 백엔드
    successUrl: 'checkout.html?payment=success',
    failUrl: 'checkout.html?payment=fail'
  },

  /* ---------- 실시간 시세 자동 갱신 ----------
     js/live.js 가 Yahoo Finance 를 공개 CORS 프록시 경유로 호출합니다.
     브라우저에서 직접 호출하면 CORS로 막히기 때문에 프록시 체인을 씁니다.
     enabled: false 로 두면 내장 샘플 데이터만 사용합니다. */
  live: {
    enabled: true,
    ttlSec: 60,          // 이 시간이 지나면 새로 요청
    refreshSec: 60,      // 자동 갱신 주기 (탭이 보일 때만)
    chunk: 8,            // 한 번에 요청할 종목 수 (실측: 8 초과 시 실패율 급상승)
    minGapMs: 1800,      // 요청 사이 최소 간격 (프록시 레이트리밋 회피)
    priorityCount: 24,   // 1단계에서 먼저 채울 종목 수
    timeoutMs: 16000,
    /* 자체 프록시(Cloudflare Worker 등)가 있으면 여기에 넣으세요.
       {url} 자리에 인코딩된 Yahoo URL 이 들어갑니다.
       예: 'https://sr-market-proxy.example.workers.dev/?url={url}'
       비워두면 공개 프록시(api.allorigins.win)를 사용합니다. */
    proxyUrl: '/api/yahoo?url={url}'   // Cloudflare Function (functions/api/yahoo.js). 로컬 서버에선 404 → 공개 프록시로 폴백
  },

  /* ---------- 참고 환율 (표시용·자동 갱신됨) ---------- */
  fx: { USD: 1385, JPY: 9.1, EUR: 1500 }
};
