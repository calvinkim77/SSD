/* ============================================================
   market.js — 종목 데이터 · 캔들 생성 · 지표 계산
   ※ 모든 수치는 교육용 샘플입니다. 실제 시세가 아닙니다.
      실데이터는 js/supply-api.js 의 baseUrl 을 설정하면 교체됩니다.
   ============================================================ */
(function () {
  'use strict';

  const SR = window.SR = window.SR || {};
  const AS_OF = '2026-11-28';

  /* ---------- 종목 원본 ----------
     [code, name, sector, price, chg%, 거래량배수, 외인5일, 기관5일, 연속매집일, PER, PBR, ROE%, EPS성장%, 시총, 배당%]
     국내: 금액 단위 억원 / 시총 억원
     해외: 금액 단위 백만달러 / 시총 $B  */
  const KR_RAW = [
    /* ── 반도체 · 소부장 ──
       ※ 4번째 값(기준가)은 실시간 엔진(js/live.js)이 켜지기 전 표시되는
          폴백 값입니다. 페이지가 열리면 Yahoo Finance 시세로 곧 대체됩니다.
          검증된 종목(삼성전자·SK하이닉스·한미반도체·원익IPS·HPSP)은 실측값 반영. */
    ['005930','삼성전자','반도체',184600,2.35,1.42,1284,842,6,12.4,1.35,11.2,18,468000,2.1],
    ['000660','SK하이닉스','반도체',1179000,4.12,1.88,2910,1105,9,9.8,2.10,22.4,64,143000,0.9],
    ['042700','한미반도체','반도체장비',161600,5.72,2.41,342,168,11,28.6,7.42,28.9,52,12400,0.6],
    ['240810','원익IPS','반도체장비',36750,3.18,1.76,186,214,7,19.4,2.86,15.8,31,4180,1.2],
    ['036930','주성엔지니어링','반도체장비',31600,6.15,2.63,128,96,12,24.8,3.94,17.2,38,3050,0.4],
    ['403870','HPSP','반도체장비',36300,4.88,2.18,214,88,8,31.2,8.16,26.5,47,3560,0.0],
    ['319660','피에스케이','반도체장비',28650,3.76,2.02,96,68,7,16.8,2.42,14.6,34,1120,0.9],
    ['058470','리노공업','반도체부품',25400,2.11,1.34,142,118,5,18.6,3.12,18.4,14,3870,1.4],
    ['095340','ISC','반도체부품',17800,3.42,1.92,74,62,6,15.2,2.44,16.8,22,1840,0.8],
    ['353200','대덕전자','반도체부품',18600,4.26,2.12,68,52,7,16.8,1.94,12.4,27,1180,1.1],
    ['222800','심텍','반도체부품',14250,5.34,2.55,48,38,9,22.4,2.18,9.8,44,860,0.5],
    ['357780','솔브레인','반도체소재',268000,1.86,1.21,96,102,4,14.8,1.86,13.2,11,2090,1.6],
    ['104830','원익머트리얼즈','반도체소재',28450,2.05,1.48,52,44,5,12.6,1.42,11.8,9,1240,2.2],
    ['005290','동진쎄미켐','반도체소재',38600,1.64,1.38,68,54,4,13.2,1.64,12.8,14,1480,1.8],
    ['440110','파두','반도체',12400,4.18,2.24,58,22,8,0,3.46,-14.2,0,980,0.0],
    ['007660','이수페타시스','반도체부품',42800,6.42,2.84,124,52,10,34.6,6.24,22.4,58,2860,0.2],

    /* ── 2차전지 · 소재 ── */
    ['247540','에코프로비엠','2차전지',168200,-0.62,0.83,-94,42,2,86.4,2.86,3.2,-18,16400,0.1],
    ['086520','에코프로','2차전지',89200,-1.24,0.76,-142,-38,1,124.8,1.94,1.8,-32,11900,0.0],
    ['003670','포스코퓨처엠','2차전지',194500,0.44,0.94,86,64,3,68.2,2.42,3.6,8,15000,0.6],
    ['066970','엘앤에프','2차전지',112400,-0.88,0.88,-56,22,2,142.6,2.68,1.4,-24,4070,0.0],
    ['015750','천보','2차전지소재',18600,1.62,1.34,32,28,4,42.8,1.52,4.2,12,860,0.7],
    ['078600','대주전자재료','2차전지소재',98400,3.28,1.86,64,38,6,58.4,4.12,7.4,28,1420,0.2],
    ['121600','나노신소재','2차전지소재',142800,5.42,2.34,48,26,8,76.2,6.24,8.8,36,1960,0.1],
    ['336370','솔루스첨단소재','2차전지소재',12450,-1.68,0.72,-38,-12,1,0,1.24,-6.8,0,970,0.0],
    ['093370','후성','2차전지소재',9860,2.14,1.42,26,18,5,34.6,1.36,4.8,16,780,0.9],
    ['005070','코스모신소재','2차전지소재',48200,1.86,1.52,34,22,4,28.4,1.68,6.2,14,720,0.6],
    ['281740','레이크머티리얼즈','2차전지소재',18650,3.12,1.74,28,16,6,26.8,2.12,8.4,26,640,0.3],

    /* ── 전력기기 · 원전 ── */
    ['267260','HD현대일렉트릭','전력기기',398500,3.07,1.66,724,361,7,26.4,9.18,34.8,58,14400,0.5],
    ['010120','LS ELECTRIC','전력기기',248000,2.44,1.54,486,242,6,22.8,3.42,15.4,42,7400,0.9],
    ['298040','효성중공업','전력기기',468000,2.88,1.72,392,168,8,24.6,4.86,19.8,46,4300,0.7],
    ['062040','산일전기','전력기기',62400,5.84,2.46,186,92,10,31.2,7.84,25.2,62,1840,0.3],
    ['033100','제룡전기','전력기기',42800,4.62,2.18,124,58,7,28.4,5.12,18.4,38,860,0.4],
    ['034020','두산에너빌리티','원전',28750,1.77,1.14,338,204,5,32.6,1.86,5.8,24,18400,0.0],
    ['052690','한전기술','원전',78400,2.86,1.48,214,142,6,26.4,2.68,10.2,32,2980,1.2],
    ['083650','비에이치아이','원전',18400,3.94,1.88,86,54,7,18.6,2.12,11.4,28,1240,0.5],
    ['105840','우진','원전',9860,1.42,1.26,42,38,4,14.8,1.12,7.6,12,410,1.8],

    /* ── 방산 · 우주 ── */
    ['012450','한화에어로스페이스','방산',341000,5.63,2.34,1642,503,11,18.4,5.24,28.4,74,16600,0.4],
    ['079550','LIG넥스원','방산',268000,4.18,1.92,684,262,9,24.6,4.12,17.6,48,5900,0.6],
    ['047810','한국항공우주','방산',68400,2.62,1.48,412,186,6,16.8,2.24,13.2,32,6600,1.1],
    ['272210','한화시스템','방산',24800,3.24,1.66,286,124,7,22.4,1.86,8.4,28,3980,0.8],
    ['099320','쎄트렉아이','우주',58400,6.28,2.72,94,42,12,42.6,6.84,16.2,58,1240,0.0],
    ['451760','컨텍','우주',18650,4.86,2.38,68,26,9,0,4.26,3.4,0,680,0.0],
    ['211270','AP위성','우주',12480,5.12,2.14,42,18,8,28.4,3.12,11.4,38,520,0.2],

    /* ── 로봇 · 자동화 ── */
    ['277810','레인보우로보틱스','로봇',268000,3.68,1.84,262,88,8,0,18.4,-2.4,0,3480,0.0],
    ['108490','로보티즈','로봇',38400,4.42,2.26,86,32,9,0,6.42,1.8,0,960,0.0],
    ['117730','티로보틱스','로봇',14250,3.86,2.12,48,18,7,0,4.86,2.2,0,620,0.0],
    ['389500','에스비비테크','로봇',28600,3.24,1.96,38,14,6,86.4,5.24,4.2,24,480,0.0],
    ['437730','삼현','로봇',18400,2.86,1.72,32,12,5,32.4,3.42,8.6,22,380,0.4],

    /* ── AI · 소프트웨어 · 광통신 ── */
    ['035420','NAVER','인터넷',214500,0.94,0.94,286,197,3,18.6,1.24,7.8,12,33000,1.4],
    ['035720','카카오','인터넷',41850,-2.41,0.71,-512,-88,0,42.4,1.02,2.6,-18,18600,0.7],
    ['012510','더존비즈온','소프트웨어',64800,1.42,1.18,64,48,4,24.2,1.86,8.4,16,1900,1.2],
    ['402030','코난테크놀로지','AI',18400,2.68,1.68,26,18,5,0,3.24,-4.2,0,620,0.0],
    ['388790','라이콤','광통신',42600,6.84,2.88,72,34,11,28.6,4.12,16.4,54,860,0.3],
    ['138080','오이솔루션','광통신',18450,5.26,2.42,48,22,9,34.8,3.86,12.8,42,580,0.5],
    ['050890','쏠리드','광통신',6840,3.42,1.94,32,16,6,22.4,1.48,7.2,24,410,0.8],

    /* ── 바이오 · 제약 ── */
    ['196170','알테오젠','바이오',312000,-1.08,1.21,413,-128,4,86.4,14.2,18.6,42,33000,0.0],
    ['068270','셀트리온','바이오',182400,0.55,0.88,112,96,3,32.6,2.14,6.8,18,26400,0.6],
    ['028300','HLB','바이오',68400,2.86,1.52,86,42,6,0,8.42,-12.4,0,6200,0.0],
    ['298380','에이비엘바이오','바이오',48200,3.64,1.78,64,28,7,0,6.24,-8.6,0,2400,0.0],
    ['141080','리가켐바이오','바이오',128400,2.42,1.44,96,54,6,0,12.4,-4.8,0,3200,0.0],
    ['000100','유한양행','바이오',118400,1.86,1.32,142,88,5,26.4,2.86,11.2,28,8400,1.1],
    ['000250','삼천당제약','바이오',248000,4.26,1.86,168,62,8,68.4,9.24,14.2,46,2400,0.2],
    ['087730','펩트론','바이오',68400,5.42,2.18,112,38,9,0,18.6,-6.2,0,1680,0.0]
  ];

  const GLOBAL_RAW = [
    /* ── 반도체 ── */
    ['NVDA','NVIDIA','Semis',142.80,1.86,1.72,1420,860,8,38.4,32.6,68.4,42,3480,0.03],
    ['AMD','AMD','Semis',168.20,-1.35,0.74,-284,-62,0,42.6,4.86,9.8,-12,272,0.0],
    ['AVGO','Broadcom','Semis',186.40,2.94,1.51,523,244,6,34.8,12.4,32.6,38,872,1.2],
    ['TSM','TSMC','Semis',198.70,2.61,1.44,718,295,7,28.4,7.86,31.2,36,1030,1.1],
    ['ASML','ASML','Semi Equip',842.60,1.94,1.32,286,142,5,32.4,14.2,46.8,24,332,0.9],
    ['AMAT','Applied Materials','Semi Equip',186.40,2.42,1.48,246,128,6,24.6,8.42,34.2,28,152,0.8],
    ['LRCX','Lam Research','Semi Equip',92.40,2.86,1.56,198,96,5,26.8,12.4,48.6,26,118,1.1],
    ['KLAC','KLA','Semi Equip',682.40,1.68,1.28,164,88,4,30.2,22.4,78.2,22,91,0.8],
    ['MU','Micron','Semis',118.60,3.24,1.62,342,148,7,18.4,3.42,18.6,68,132,0.4],
    ['MRVL','Marvell','Semis',84.20,2.18,1.42,128,64,5,36.4,4.86,13.2,32,73,0.3],
    ['ARM','Arm Holdings','Semis',148.20,1.94,1.52,88,42,5,142.6,24.8,18.4,34,156,0.0],

    /* ── 네트워킹 · 전력 ── */
    ['ANET','Arista Networks','Networking',108.40,1.42,1.24,96,52,4,44.8,12.6,28.4,22,136,0.0],
    ['VRT','Vertiv','Power',128.60,2.86,1.68,142,68,6,38.2,18.4,52.4,48,49,0.1],
    ['GEV','GE Vernova','Power',428.60,2.64,1.58,186,92,6,48.2,12.4,18.6,44,118,0.2],
    ['ETN','Eaton','Power',368.40,1.86,1.32,142,74,5,32.6,8.42,24.8,18,146,1.2],
    ['CEG','Constellation Energy','Nuclear',248.20,2.42,1.62,168,82,7,34.8,8.86,28.4,32,78,0.6],
    ['OKLO','Oklo','Nuclear',42.60,5.84,2.86,82,34,11,0,18.4,-18.6,0,6.2,0.0],

    /* ── 소프트웨어 · 인터넷 ── */
    ['PLTR','Palantir','Software',78.90,3.51,2.05,684,231,10,218.4,42.6,18.2,58,178,0.0],
    ['MSFT','Microsoft','Software',438.60,0.77,1.08,412,188,4,34.2,12.4,32.8,16,3260,0.7],
    ['GOOGL','Alphabet','Internet',198.40,1.24,1.12,384,162,5,24.6,7.42,31.2,18,2420,0.4],
    ['META','Meta Platforms','Internet',624.80,1.66,1.18,486,204,6,26.4,9.86,38.4,22,1580,0.3],
    ['AMZN','Amazon','Retail',214.05,1.22,0.97,302,141,5,38.6,8.42,22.4,24,2240,0.0],
    ['AAPL','Apple','Hardware',232.15,0.42,0.91,196,74,3,36.8,48.2,142.6,8,3510,0.4],
    ['CRWD','CrowdStrike','Cybersecurity',382.60,2.14,1.34,186,84,5,142.8,28.4,12.4,32,94,0.0],
    ['SNOW','Snowflake','Software',168.40,1.86,1.42,124,58,4,0,9.86,-12.4,0,56,0.0],
    ['NOW','ServiceNow','Software',982.40,1.34,1.16,148,72,4,118.6,18.4,14.8,26,202,0.0],

    /* ── 소비 · 헬스 ── */
    ['TSLA','Tesla','EV',248.30,-2.14,0.86,-920,-310,0,86.4,12.6,9.8,-14,792,0.0],
    ['COIN','Coinbase','Fintech',312.40,4.88,2.61,441,157,12,48.6,9.42,24.6,62,78,0.0],
    ['HOOD','Robinhood','Fintech',48.20,3.86,2.24,128,52,8,58.4,12.6,22.4,48,42,0.0],
    ['SHOP','Shopify','Software',118.60,2.42,1.52,96,48,6,62.4,14.2,16.8,28,152,0.0],
    ['NFLX','Netflix','Media',892.40,1.12,1.06,168,82,3,42.6,18.4,32.4,18,384,0.0],
    ['SPOT','Spotify','Streaming',528.60,2.14,1.38,96,42,5,68.4,18.4,14.2,36,106,0.0],
    ['LLY','Eli Lilly','Pharma',784.20,0.86,0.94,242,124,4,62.4,42.8,68.4,34,742,0.6],
    ['NVO','Novo Nordisk','Pharma',108.60,-1.42,0.88,-142,-48,1,28.4,12.6,42.8,12,486,1.4],
    ['XOM','Exxon Mobil','Energy',118.40,0.62,0.92,96,62,3,14.2,1.94,14.6,4,522,3.2],
    ['JPM','JPMorgan','Banks',248.60,0.94,0.96,142,88,4,13.8,2.24,18.4,8,702,2.1],
    ['CAT','Caterpillar','Industrials',412.80,1.68,1.14,124,68,5,18.4,9.24,52.4,12,198,1.4],
    ['UBER','Uber','Mobility',82.40,1.44,1.16,112,58,4,32.4,8.24,18.6,24,172,0.0],
    ['RKLB','Rocket Lab','Space',28.40,4.26,2.42,68,26,9,0,18.6,-22.4,0,14.8,0.0],
    ['ASTS','AST SpaceMobile','Space',32.80,6.24,2.94,54,18,12,0,24.6,-38.4,0,9.6,0.0],
    ['IONQ','IonQ','Quantum',38.60,4.68,2.62,46,16,8,0,12.4,-42.6,0,8.4,0.0],
    ['ACHR','Archer Aviation','Space',9.84,5.12,2.48,32,12,7,0,4.24,-38.2,0,3.8,0.0]
  ];

  /* ---------- 스코어 ---------- */
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }

  function scoreOf(s) {
    const isKR = s.market === 'kr';
    const flowScale = isKR ? 2000 : 800;
    const daysN = clamp01(Math.min(s.days, 12) / 12);
    const flowN = clamp01(Math.max(0, s.foreign5 + s.organ5) / flowScale);
    const volN = clamp01((s.volRatio - 1) / 1.6);
    const bothN = (s.foreign5 > 0 && s.organ5 > 0) ? 1 : (s.foreign5 > 0 ? 0.5 : 0);
    const score = Math.round(30 * daysN + 30 * flowN + 20 * volN + 20 * bothN);
    return score;
  }

  function phaseOf(score) {
    if (score >= 86) return 4;
    if (score >= 70) return 3;
    if (score >= 46) return 2;
    return 1;
  }

  function build(raw, market) {
    return raw.map((r) => {
      const s = {
        code: r[0], name: r[1], sector: r[2], price: r[3], chg: r[4],
        volRatio: r[5], foreign5: r[6], organ5: r[7], days: r[8],
        per: r[9], pbr: r[10], roe: r[11], epsGrowth: r[12],
        cap: r[13], div: r[14], market: market, live: false
      };
      s.score = scoreOf(s);
      s.phase = phaseOf(s.score);
      return s;
    });
  }

  const stocks = build(KR_RAW, 'kr').concat(build(GLOBAL_RAW, 'global'));

  /* ---------- 시드 PRNG ---------- */
  function hashStr(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- 영업일 ---------- */
  function businessDays(endISO, count) {
    const out = [];
    const d = new Date(endISO + 'T00:00:00Z');
    while (out.length < count) {
      const day = d.getUTCDay();
      if (day !== 0 && day !== 6) {
        out.unshift(d.toISOString().slice(0, 10));
      }
      d.setUTCDate(d.getUTCDate() - 1);
    }
    return out;
  }

  const DATES = businessDays(AS_OF, 200);

  /* ---------- 캔들 생성 ---------- */
  const PHASE_DRIFT = { 1: -0.0022, 2: 0.0011, 3: 0.0038, 4: 0.0056 };
  const PHASE_VOL = { 1: 0.015, 2: 0.017, 3: 0.023, 4: 0.031 };

  function buildCandles(code, price, days, phase, streak) {
    const rnd = mulberry32(hashStr(code));
    const n = Math.min(days || 120, DATES.length);
    const dates = DATES.slice(DATES.length - n);
    const drift = PHASE_DRIFT[phase] || 0.002;
    const vol = PHASE_VOL[phase] || 0.02;

    // 1) 기본 시계열
    let p = 1;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const o = p * (1 + (rnd() - 0.5) * vol * 0.7);
      const c = o * (1 + drift + (rnd() - 0.5) * vol);
      const hi = Math.max(o, c) * (1 + rnd() * vol * 0.7);
      const lo = Math.min(o, c) * (1 - rnd() * vol * 0.7);
      const v = (0.55 + rnd() * 0.95) * (phase >= 3 ? 1.18 : 1);
      rows.push({ o: o, h: hi, l: lo, c: c, v: v });
      p = c;
    }

    // 2) 매집봉 주입 (최근 streak 구간) — 거래량 급증 + 상단 마감 + 작은 몸통
    const inject = Math.min(streak || 0, 12);
    for (let k = 0; k < inject; k++) {
      const idx = n - 1 - Math.floor((k * (n - 1)) / Math.max(inject, 1) * 0.28);
      if (idx < 1) continue;
      const row = rows[idx];
      const prev = rows[idx - 1].c;
      const o = prev * (1 + (rnd() - 0.5) * 0.006);
      const c = o * (1 + 0.004 + rnd() * 0.012);
      const hi = c * (1 + rnd() * 0.004);
      const lo = Math.min(o, prev) * (1 - rnd() * 0.004);
      row.o = o; row.c = c; row.h = hi; row.l = lo;
      row.v = row.v * (1.9 + rnd() * 1.1);
      row.acc = true;
    }

    // 3) 분산봉 주입 (phase 4)
    if (phase === 4) {
      const idx = n - 1 - 2;
      const row = rows[idx];
      const prev = rows[idx - 1].c;
      const o = prev * 1.004;
      const c = o * (1 - 0.018);
      row.o = o; row.c = c; row.h = o * (1 + 0.014); row.l = c * 0.996;
      row.v = row.v * 2.6;
      row.dist = true;
    }

    // 4) 가격 스케일 보정 (마지막 종가 = 현재가)
    const factor = price / rows[rows.length - 1].c;
    const out = rows.map((r, i) => {
      const o = round2(r.o * factor);
      const c = round2(r.c * factor);
      const h = round2(Math.max(r.h * factor, o, c));
      const l = round2(Math.min(r.l * factor, o, c));
      const isAcc = !!r.acc || (r.v > 1.75 && (c - l) / Math.max(h - l, 0.0001) > 0.62 && Math.abs(c - o) / o < 0.035);
      const isDist = !!r.dist || (r.v > 1.9 && (h - c) / Math.max(h - l, 0.0001) > 0.6);
      return {
        t: dates[i], o: o, h: h, l: l, c: c,
        v: Math.round(r.v * 1000000),
        acc: isAcc, dist: isDist
      };
    });
    return out;
  }

  function round2(v) {
    return Math.round(v * 100) / 100;
  }

  /* ---------- 지표 ---------- */
  function sma(arr, period) {
    if (arr.length < period) return null;
    const slice = arr.slice(-period);
    return slice.reduce((a, b) => a + b, 0) / period;
  }

  function emaSeries(arr, period) {
    const k = 2 / (period + 1);
    let e = arr[0];
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      e = i === 0 ? arr[0] : arr[i] * k + e * (1 - k);
      out.push(e);
    }
    return out;
  }

  function rsi(closes, period) {
    period = period || 14;
    if (closes.length <= period) return 50;
    let gain = 0, loss = 0;
    for (let i = closes.length - period; i < closes.length; i++) {
      const d = closes[i] - closes[i - 1];
      if (d >= 0) gain += d; else loss -= d;
    }
    const avgG = gain / period, avgL = loss / period;
    if (avgL === 0) return 100;
    const rs = avgG / avgL;
    return Math.round((100 - 100 / (1 + rs)) * 10) / 10;
  }

  function atr(candles, period) {
    period = period || 14;
    if (candles.length < period + 1) return 0;
    let sum = 0;
    for (let i = candles.length - period; i < candles.length; i++) {
      const c = candles[i], pc = candles[i - 1].c;
      sum += Math.max(c.h - c.l, Math.abs(c.h - pc), Math.abs(c.l - pc));
    }
    return Math.round((sum / period) * 100) / 100;
  }

  function technicals(candles) {
    const closes = candles.map((c) => c.c);
    const last = candles[candles.length - 1];
    const ma5 = sma(closes, 5);
    const ma20 = sma(closes, 20);
    const ma60 = sma(closes, 60);
    const ma120 = sma(closes, 120);

    const e12 = emaSeries(closes, 12);
    const e26 = emaSeries(closes, 26);
    const macdLine = e12.map((v, i) => v - e26[i]);
    const signalLine = emaSeries(macdLine, 9);
    const macd = macdLine[macdLine.length - 1] - signalLine[signalLine.length - 1];

    const bbMid = ma20 || last.c;
    const dev = Math.sqrt(
      closes.slice(-20).reduce((s, v) => s + Math.pow(v - bbMid, 2), 0) / Math.min(20, closes.length)
    );
    const bbUpper = bbMid + 2 * dev;
    const bbLower = bbMid - 2 * dev;
    const bbPos = bbUpper === bbLower ? 50 : ((last.c - bbLower) / (bbUpper - bbLower)) * 100;

    const window = candles.slice(-120);
    const high120 = Math.max.apply(null, window.map((c) => c.h));
    const low120 = Math.min.apply(null, window.map((c) => c.l));

    const accCount = candles.slice(-20).filter((c) => c.acc).length;
    const distCount = candles.slice(-20).filter((c) => c.dist).length;

    const vols = candles.slice(-20).map((c) => c.v);
    const avgVol20 = vols.reduce((a, b) => a + b, 0) / (vols.length || 1);

    return {
      ma5: ma5, ma20: ma20, ma60: ma60, ma120: ma120,
      rsi: rsi(closes),
      macd: Math.round(macd * 100) / 100,
      macdPos: macd > 0,
      bbUpper: bbUpper, bbLower: bbLower, bbPos: Math.max(0, Math.min(100, bbPos)),
      atr: atr(candles),
      high120: high120, low120: low120,
      accCount: accCount, distCount: distCount,
      avgVol20: Math.round(avgVol20),
      lastVol: last.v,
      volVsAvg: Math.round((last.v / avgVol20) * 100) / 100
    };
  }

  /* ---------- 밸류에이션 ---------- */
  function sectorMedianPer(market, sector) {
    const list = stocks.filter((s) => s.market === market && s.sector === sector && s.per > 0)
      .map((s) => s.per).sort((a, b) => a - b);
    if (!list.length) return null;
    return list[Math.floor(list.length / 2)];
  }

  function valuation(stock) {
    const medPer = sectorMedianPer(stock.market, stock.sector);
    const peRatio = (medPer && stock.per > 0) ? stock.per / medPer : null;

    let perGrade = 'N/A', perTone = 'neutral';
    if (peRatio !== null) {
      if (peRatio < 0.8) { perGrade = '업종 대비 저평가'; perTone = 'good'; }
      else if (peRatio < 1.15) { perGrade = '업종 평균 수준'; perTone = 'neutral'; }
      else if (peRatio < 1.6) { perGrade = '업종 대비 다소 높음'; perTone = 'warn'; }
      else { perGrade = '업종 대비 고평가'; perTone = 'bad'; }
    }

    let pbrGrade = 'N/A';
    if (stock.pbr > 0) {
      if (stock.pbr < 1.2) pbrGrade = '자산가치 이하';
      else if (stock.pbr < 3) pbrGrade = '적정 범위';
      else if (stock.pbr < 8) pbrGrade = '성장 프리미엄';
      else pbrGrade = '매우 높음';
    }

    let roeGrade = 'N/A';
    if (stock.roe > 0) {
      if (stock.roe >= 20) roeGrade = '자본 효율 우수';
      else if (stock.roe >= 10) roeGrade = '양호';
      else if (stock.roe >= 3) roeGrade = '낮음';
      else roeGrade = '취약';
    } else {
      roeGrade = '적자';
    }

    return {
      medPer: medPer, peRatio: peRatio,
      perGrade: perGrade, perTone: perTone,
      pbrGrade: pbrGrade, roeGrade: roeGrade
    };
  }

  /* ---------- 매집 근거 요약 ---------- */
  function caseNotes(stock, tech) {
    const notes = [];
    const isKR = stock.market === 'kr';
    const unit = isKR ? '억원' : '백만달러';

    if (stock.days >= 5) {
      notes.push({ tone: 'good', t: '연속 순매수 ' + stock.days + '일', d: '외국인·기관이 ' + stock.days + '거래일 연속 동방향으로 순매수했습니다. 단기 노이즈가 아닌 누적 매집의 전형적 신호입니다.' });
    }
    if (tech.accCount >= 2) {
      notes.push({ tone: 'good', t: '매집봉 ' + tech.accCount + '회 포착', d: '최근 20거래일 중 거래량이 20일 평균의 1.75배를 넘으면서 종가가 고가 부근에서 마감된 봉이 ' + tech.accCount + '회 나타났습니다. 세력이 물량을 받아내는 구간입니다.' });
    }
    if (stock.volRatio >= 1.8) {
      notes.push({ tone: 'good', t: '거래량 ' + stock.volRatio.toFixed(2) + '배 급증', d: '거래량은 속일 수 없습니다. 이 정도 배수는 개인 매수만으로 설명되지 않습니다.' });
    }
    if (stock.foreign5 > 0 && stock.organ5 > 0) {
      notes.push({ tone: 'good', t: '외국인·기관 동반 매수', d: '외국인 ' + (isKR ? '+' + stock.foreign5.toLocaleString() + unit : '+$' + stock.foreign5 + 'M') + ', 기관 ' + (isKR ? '+' + stock.organ5.toLocaleString() + unit : '+$' + stock.organ5 + 'M') + ' (5일 누적).' });
    }
    if (tech.ma20 && stock.price > tech.ma20) {
      notes.push({ tone: 'neutral', t: '20일선 상회', d: '종가가 20일 이동평균(' + Math.round(tech.ma20).toLocaleString() + ') 위에 있습니다. 추세 유지 여부를 확인할 수 있는 기준선입니다.' });
    }
    if (tech.rsi >= 70) {
      notes.push({ tone: 'warn', t: 'RSI ' + tech.rsi + ' 과열', d: '단기 과열 구간입니다. 신규 진입보다 분할 접근과 손절 기준 설정이 우선입니다.' });
    }
    if (stock.phase === 4) {
      notes.push({ tone: 'bad', t: '분산 경계 구간', d: '레이더 점수 86 이상은 세력이 물량을 넘기기 시작하는 구간일 수 있습니다. 청산 계획을 먼저 세우세요.' });
    }
    if (stock.days <= 1) {
      notes.push({ tone: 'bad', t: '매집 신호 없음', d: '연속 순매수가 없고 거래량도 평균 이하입니다. 관망 구간으로 분류됩니다.' });
    }
    if (tech.distCount >= 1) {
      notes.push({ tone: 'warn', t: '분산봉 ' + tech.distCount + '회', d: '거래량 급증 + 윗꼬리 긴 음봉이 관찰됩니다. 매도 물량 출회 여부를 확인하세요.' });
    }
    return notes.slice(0, 6);
  }

  /* ---------- 공개 API ---------- */
  SR.market = {
    asOf: AS_OF,
    stocks: stocks,

    get: function (code) {
      return stocks.find((s) => s.code === code) || null;
    },

    byMarket: function (market) {
      return stocks.filter((s) => s.market === market);
    },

    sectors: function (market) {
      const set = {};
      stocks.filter((s) => !market || s.market === market).forEach((s) => { set[s.sector] = 1; });
      return Object.keys(set).sort();
    },

    buildCandles: buildCandles,
    technicals: technicals,
    valuation: valuation,
    caseNotes: caseNotes,
    scoreOf: scoreOf,
    phaseOf: phaseOf,
    sectorMedianPer: sectorMedianPer,

    stats: function (market) {
      const list = stocks.filter((s) => !market || s.market === market);
      const strong = list.filter((s) => s.phase >= 3).length;
      const avg = Math.round(list.reduce((a, s) => a + s.score, 0) / (list.length || 1));
      return { total: list.length, strong: strong, avg: avg };
    }
  };

  SR.phaseLabel = {
    1: '관망 · 이탈',
    2: '초기 매집',
    3: '본격 매집',
    4: '과열 · 분산 경계'
  };

  SR.phaseShort = { 1: '관망', 2: '초기 매집', 3: '본격 매집', 4: '과열 경계' };
})();
