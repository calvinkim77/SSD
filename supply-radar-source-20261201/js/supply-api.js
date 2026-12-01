/* ============================================================
   supply-api.js — 수급/시세 데이터 어댑터
   내장 데이터(105종목·샘플) ↔ 외부 API 를 같은 형태로 맞춰줍니다.

   ■ 기대 응답 형식 (baseUrl/api/quotes?market=kr)
   {
     "asOf": "2026-11-28",
     "items": [
       {
         "code": "005930", "name": "삼성전자", "sector": "반도체",
         "price": 78400, "chg": 2.35, "volRatio": 1.42,
         "foreign5": 1284, "organ5": 842,        // 억원 (해외는 백만달러)
         "days": 6, "score": 87, "phase": 3
       }
     ]
   }

   ■ 기대 응답 형식 (baseUrl/api/flow?code=005930&days=20)
   {
     "candles": [{ "t":"2026-11-28","o":78000,"h":79000,"l":77500,"c":78400,"v":12840000 }],
     "asOf": "2026-11-28"
   }

   ※ KRX·증권사 OpenAPI 는 브라우저 CORS를 허용하지 않습니다.
     Cloudflare Worker 등 프록시를 두고 baseUrl 을 그 주소로 지정하세요.
     프록시는 API 키를 서버 측에 보관해야 하며, 브라우저에 키를 넣으면 안 됩니다.
   ============================================================ */
(function () {
  'use strict';

  const SR = window.SR = window.SR || {};
  const cfg = (window.SR_CONFIG && window.SR_CONFIG.marketApi) || {};
  const mode = (window.SR_CONFIG && window.SR_CONFIG.dataMode) || 'auto';

  const status = {
    source: 'local',        // 'local' | 'remote'
    asOf: '',
    lastError: '',
    tried: false
  };

  function withTimeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))
    ]);
  }

  function remoteEnabled() {
    if (mode === 'local') return false;
    return !!cfg.baseUrl;
  }

  async function getJSON(path, params) {
    const url = new URL(cfg.baseUrl.replace(/\/$/, '') + path);
    Object.keys(params || {}).forEach((k) => url.searchParams.set(k, params[k]));
    const res = await withTimeout(fetch(url.toString(), { headers: { Accept: 'application/json' } }),
      cfg.timeoutMs || 3500);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  /** 정규화: 숫자 필드 보정 + 누락 필드는 로컬 데이터로 보충 */
  function normalize(item, fallback) {
    const base = fallback || {};
    const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
    return Object.assign({}, base, {
      code: item.code || base.code,
      name: item.name || base.name,
      sector: item.sector || base.sector || '기타',
      price: num(item.price, base.price || 0),
      chg: num(item.chg, base.chg || 0),
      volRatio: num(item.volRatio, base.volRatio || 1),
      foreign5: item.foreign5 !== undefined ? item.foreign5 : base.foreign5,
      organ5: item.organ5 !== undefined ? item.organ5 : base.organ5,
      days: num(item.days, base.days || 0),
      score: num(item.score, base.score || 0),
      phase: num(item.phase, base.phase || 1),
      live: true
    });
  }

  /**
   * 종목 리스트 조회. 실패하면 내장 샘플을 반환합니다.
   * @param {'kr'|'global'} market
   */
  async function fetchStocks(market) {
    const local = (SR.market && SR.market.stocks.filter((s) => s.market === market)) || [];
    if (!remoteEnabled()) {
      status.source = 'local';
      status.asOf = (SR.market && SR.market.asOf) || '';
      return local;
    }

    status.tried = true;
    try {
      const data = await getJSON(cfg.quotesPath || '/api/quotes', { market: market });
      const items = Array.isArray(data) ? data : (data.items || []);
      if (!items.length) throw new Error('empty');

      const byCode = {};
      local.forEach((s) => { byCode[s.code] = s; });
      const merged = items.map((it) => normalize(it, byCode[it.code]));
      // API에 없는 로컬 종목은 유지하되 live=false
      const codes = new Set(merged.map((m) => m.code));
      local.forEach((s) => { if (!codes.has(s.code)) merged.push(Object.assign({}, s, { live: false })); });

      status.source = 'remote';
      status.asOf = data.asOf || '';
      status.lastError = '';
      return merged;
    } catch (err) {
      status.source = 'local';
      status.lastError = err.message;
      status.asOf = (SR.market && SR.market.asOf) || '';
      return local;
    }
  }

  /** 개별 종목 캔들 조회 (실패 시 내장 생성기) */
  async function fetchCandles(code, days) {
    if (remoteEnabled()) {
      try {
        const data = await getJSON(cfg.flowPath || '/api/flow', { code: code, days: days || 120 });
        const candles = data.candles || [];
        if (candles.length) return { candles: candles, source: 'remote', asOf: data.asOf || '' };
      } catch (err) {
        status.lastError = err.message;
      }
    }
    const stock = SR.market.get(code);
    const candles = SR.market.buildCandles(code, stock ? stock.price : 50000, days || 120,
      stock ? stock.phase : 2, stock ? stock.days : 3);
    return { candles: candles, source: 'local', asOf: SR.market.asOf };
  }

  SR.api = {
    status: status,
    fetchStocks: fetchStocks,
    fetchCandles: fetchCandles,
    remoteEnabled: remoteEnabled,
    label: function () {
      return status.source === 'remote' ? '실시간 API' : '내장 샘플';
    }
  };
})();
