/* ============================================================
   supply-radar — product catalog & payment method config
   checkout.html / pricing.html 이 공유하는 단일 소스
   ============================================================ */
window.SR = window.SR || {};

window.SR.products = {
  'ebook-full': {
    id: 'ebook-full',
    type: 'ebook',
    name: '수급 레이더 풀 패키지 (100p)',
    short: '전자책 · 풀 패키지',
    desc: '매집봉·장기 매집·우상향 종목 선별까지 100페이지로 완성한 종합판',
    price: 59000,
    listPrice: 89000,
    currency: 'KRW',
    pages: 'PDF 100p · 워크시트 8종 · 사례 60건',
    badge: '신규',
    features: [
      'PDF 100페이지 (전 8장 32절)',
      '매집봉 판별 워크시트 8종',
      '소부장 중소형주 사례 60건',
      '거래량 검증 체크리스트',
      '평생 업데이트 (2판 무료)'
    ]
  },
  'ebook-supply-101': {
    id: 'ebook-supply-101',
    type: 'ebook',
    name: '수급 레이더 입문 전자책',
    short: '전자책 · 입문',
    desc: '세력 매집의 원리를 128페이지로 정리한 PDF + 예제 파일',
    price: 29000,
    listPrice: 39000,
    currency: 'KRW',
    pages: 'PDF 128p · ePub · 매집 스코어 시트',
    badge: 'BEST',
    features: [
      'PDF 128p + ePub (태블릿 최적화)',
      '수급 레이더 점수 산출 엑셀 템플릿',
      '국내·해외 실전 사례 24건 해설',
      '평생 업데이트(2판 무료)'
    ]
  },
  'ebook-supply-pro': {
    id: 'ebook-supply-pro',
    type: 'ebook',
    name: '수급 레이더 실전 전자책',
    short: '전자책 · 실전',
    desc: '기관·외국인·프로그램 수급을 교차 검증하는 실전편 (238p)',
    price: 49000,
    listPrice: 65000,
    currency: 'KRW',
    pages: 'PDF 238p · 케이스북 · API 예제',
    badge: '',
    features: [
      'PDF 238p · 케이스북 40건',
      '거래량·체결강도·대차잔고 결합 모델',
      '해외 13F · 옵션 플로우 해석 챕터',
      'Python 검증 코드 12개 포함'
    ]
  },
  'course-basic': {
    id: 'course-basic',
    type: 'course',
    name: '수급 레이더 입문 과정',
    short: '강의 · 입문 (4주)',
    desc: '수급 데이터를 처음 읽는 분을 위한 8강 온라인 클래스',
    price: 149000,
    listPrice: 199000,
    currency: 'KRW',
    duration: '총 8강 · 6시간 20분',
    badge: '',
    features: [
      'VOD 8강 (180일 수강)',
      '주간 수급 리포트 4회',
      '워크시트 & 체크리스트 제공',
      '커뮤니티 Q&A 참여'
    ]
  },
  'course-master': {
    id: 'course-master',
    type: 'course',
    name: '수급 레이더 마스터 클래스',
    short: '강의 · 심화 (8주)',
    desc: '국내·해외 시장을 아우르는 매집 판별 실전 과정',
    price: 590000,
    listPrice: 790000,
    currency: 'KRW',
    duration: '총 24강 · 21시간 + 라이브 8회',
    badge: '추천',
    features: [
      'VOD 24강 (365일 수강)',
      '주 1회 라이브 세션 (녹화 제공)',
      '실시간 스크리너 접근권 3개월',
      '과제 1:1 피드백 4회',
      '수료 후 동문 네트워크'
    ]
  },
  'package-all': {
    id: 'package-all',
    type: 'package',
    name: '올인원 패키지',
    short: '강의 + 전자책 + 리포트',
    desc: '마스터 클래스 + 전자책 2종 + 12개월 수급 리포트',
    price: 790000,
    listPrice: 1167000,
    currency: 'KRW',
    duration: '평생 소장 + 12개월 멤버십',
    badge: '최대 혜택',
    features: [
      '마스터 클래스 전체 (평생 수강)',
      '전자책 입문·실전 2종 소장',
      '주간 수급 리포트 12개월',
      '월 1회 그룹 코칭 (12회)',
      '스크리너 연간 라이선스'
    ]
  },
  'report-monthly': {
    id: 'report-monthly',
    type: 'membership',
    name: '수급 레이더 리포트 (월)',
    short: '구독 · 월간',
    desc: '매주 화요일 발행되는 국내·해외 수급 리포트',
    price: 39000,
    listPrice: 39000,
    currency: 'KRW',
    duration: '월 자동결제 · 언제든 해지',
    badge: '',
    features: [
      '주간 리포트 4회 / 월',
      '국내 · 해외 매집 후보 리스트',
      '월간 리뷰 영상 (40분)',
      '해지 시 다음 결제일부터 종료'
    ]
  }
};

/* 현지 통화 표기 (참고 환율, 실제 결제는 PG 견적 기준) */
window.SR.fx = { USD: 1385, JPY: 9.1, EUR: 1500 };

window.SR.paymentMethods = {
  KR: [
    { code: 'card', label: '신용·체크카드', desc: '국내 모든 카드사 · 3D Secure 인증', icon: 'fa-credit-card', tag: '즉시' },
    { code: 'kakaopay', label: '카카오페이', desc: '카카오톡 간편결제 · 앱 승인', icon: 'fa-comment', tag: '즉시' },
    { code: 'naverpay', label: '네이버페이', desc: '포인트 적립·사용 가능', icon: 'fa-n', tag: '즉시' },
    { code: 'tosspay', label: '토스페이', desc: '토스 앱 간편송금 결제', icon: 'fa-bolt', tag: '즉시' },
    { code: 'bank_transfer', label: '계좌이체 (가상계좌)', desc: '입금 확인 후 1영업일 내 개설', icon: 'fa-building-columns', tag: '1일' },
    { code: 'bank_wire', label: '무통장 입금 (법인/단체)', desc: '세금계산서 발행 · 견적서 제공', icon: 'fa-file-invoice', tag: '협의' }
  ],
  GLOBAL: [
    { code: 'visa_master', label: 'Visa / Mastercard / JCB', desc: '해외 발급 카드 · 3DS2 인증', icon: 'fa-credit-card', tag: 'Instant' },
    { code: 'amex', label: 'American Express', desc: 'AMEX 카드 전용 승인 채널', icon: 'fa-credit-card', tag: 'Instant' },
    { code: 'paypal', label: 'PayPal', desc: '페이팔 계정 또는 카드 없이 결제', icon: 'fa-paypal', tag: 'Instant' },
    { code: 'applepay', label: 'Apple Pay', desc: 'iOS / macOS Safari 전용', icon: 'fa-apple', tag: 'Instant' },
    { code: 'googlepay', label: 'Google Pay', desc: 'Android · Chrome 지원', icon: 'fa-google', tag: 'Instant' },
    { code: 'wise', label: 'Wise / SWIFT 송금', desc: 'USD · EUR · JPY 계좌 송금 (수수료 별도)', icon: 'fa-globe', tag: '1–3 days' }
  ]
};

/* ※ 과거 window.SR.radar 정적 배열은 제거되었습니다.
   가격은 이제 js/market.js 의 SR.market.stocks + js/live.js 실시간 시세에서 옵니다. */

window.SR.phaseLabel = {
  1: '관망 · 이탈',
  2: '초기 매집',
  3: '본격 매집',
  4: '과열 · 분산 경계'
};

window.SR.formatKRW = function (n) {
  return '₩' + Number(n).toLocaleString('ko-KR');
};

window.SR.formatUSD = function (n) {
  return '$' + Number(n).toLocaleString('en-US');
};

window.SR.getParam = function (key) {
  return new URLSearchParams(window.location.search).get(key);
};
