/* ============================================================
   live.js — 실시간 시세 자동 갱신 엔진 (v4)
   ────────────────────────────────────────────────────────────
   소스 : Yahoo Finance  (query1.finance.yahoo.com/v8/finance/spark)
          브라우저 직접 호출은 CORS 차단 → 공개 CORS 프록시 경유
   환율 : open.er-api.com (1차) / api.frankfurter.dev (2차)

   ── 실측으로 확인한 제약 (v4 설계 근거) ──────────────────────
   1. 프록시(api.allorigins.win/raw)는 "작은 응답 + 충분한 간격"에서만
      안정적이다. 8심볼/1요청 ≈ 2~4초, 연속 최소간격 약 1.2초.
   2. 같은 요청을 몰아서(버스트) 보내면 408 페이지를 돌려주는데,
      그 408 응답에는 CORS 헤더가 없어 fetch 자체가 거부된다.
      → "레이트리밋"이 CORS 에러로 보인다. 원인은 속도.
   3. Yahoo v7/quote 는 현재 사용 불가("unable to access this feature").
   4. 12심볼 이상 배치는 실패율이 급상승 → 8심볼 고정.
   5. 한 번에 100종목 = 13요청 ≈ 50~70초. 그래서 **2단계 갱신**:
        1단계: 지금 화면에 보이는 시장 상위 24종목 (약 10초) — 먼저 채움
        2단계: 나머지 종목 — 뒤에서 이어서 채움 (회전 방식)
      자동 갱신은 매 주기 상위 24종목 + 나머지 일부만 회전 갱신해
      요청량을 분당 예산 안으로 유지한다.

   ── 정직성 ──────────────────────────────────────────────────
     현재가·등락률·PER·PBR 만 실시간입니다.
     외국인/기관 순매수·거래량 배수는 KRX·증권사 전용 데이터라
     브라우저에서 CORS 로 접근할 수 없어 샘플임을 화면에 명시합니다.
   ============================================================ */
(function () {
  'use strict';

  const SR = window.SR = window.SR || {};
  const cfg = (window.SR_CONFIG && window.SR_CONFIG.live) || {};
  if (cfg.enabled === false) return;

  const YF = 'https://query1.finance.yahoo.com/v8/finance';
  const QUOTE_KEY = 'sr_quotes_v4';
  const SYM_KEY = 'sr_sym_v4';
  const ROT_KEY = 'sr_rot_v1';

  /* 실측 한계 — config 에 더 큰 값을 넣어도 이 범위로 강제한다 */
  const CHUNK = Math.max(2, Math.min(cfg.chunk || 8, 8));
  const TIMEOUT = cfg.timeoutMs || 16000;
  const MIN_GAP = cfg.minGapMs || 1800;       // 요청 사이 최소 간격
  const TTL_MS = (cfg.ttlSec || 60) * 1000;
  const PRIORITY = cfg.priorityCount || 24;   // 1단계에서 먼저 받을 종목 수
  const DEADLINE = cfg.deadlineMs || 75000;   // 한 회차 전체 시간 상한

  const state = {
    ready: false,
    source: 'sample',   // 'sample' | 'live' | 'cache'
    at: 0,              // 마지막으로 시세를 반영한 시각
    applied: 0,
    failed: 0,
    error: '',
    fxUsd: 0,
    busy: false,
    symMap: {},
    progress: 0,        // 0~1
    requests: 0,
    lastMs: 0
  };

  /* ---------- 저장소 ---------- */
  function lsGet(key, dflt) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : dflt;
    } catch (e) { return dflt; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* ignore */ }
  }

  state.symMap = lsGet(SYM_KEY, {}) || {};

  /* ---------- 유틸 ---------- */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
  const round2 = (v) => Math.round((v || 0) * 100) / 100;
  const round4 = (v) => Math.round((v || 0) * 10000) / 10000;

  function lastOf(arr) {
    if (!Array.isArray(arr)) return NaN;
    for (let i = arr.length - 1; i >= 0; i--) {
      if (typeof arr[i] === 'number' && isFinite(arr[i])) return arr[i];
    }
    return NaN;
  }

  function chunk(arr, size) {
    const out = [];
    for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
    return out;
  }

  /* ---------- 요청 큐 (직렬 + 최소간격) ----------
     프록시가 동시요청에 약하기 때문에 모든 요청을 한 줄로 세우고
     요청과 요청 사이에 MIN_GAP 을 강제한다. */
  let queueTail = Promise.resolve();
  let lastReqAt = 0;

  function paced(task) {
    const run = async () => {
      const wait = Math.max(0, MIN_GAP - (Date.now() - lastReqAt));
      if (wait) await sleep(wait);
      lastReqAt = Date.now();
      state.requests++;
      return task();
    };
    const p = queueTail.then(run, run);
    queueTail = p.then(() => {}, () => {});
    return p;
  }

  async function fetchText(url, ms) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  }

  /** 프록시 후보. cfg.proxyUrl(자체 Worker) 이 있으면 그것을 최우선 사용 */
  function proxyUrls(target) {
    const enc = encodeURIComponent(target);
    const list = [];
    if (cfg.proxyUrl) list.push(String(cfg.proxyUrl).replace('{url}', enc));
    list.push('https://api.allorigins.win/raw?url=' + enc);
    list.push('https://api.codetabs.com/v1/proxy/?quest=' + enc);
    return list;
  }

  /** 프록시 체인을 통과해 JSON 을 얻는다. 전부 실패하면 throw */
  async function fetchJson(target, ms) {
    const urls = proxyUrls(target);
    let lastErr = null;
    for (let i = 0; i < urls.length; i++) {
      try {
        const text = await fetchText(urls[i], ms || TIMEOUT);
        if (!text || text.length < 8) throw new Error('empty');
        /* 프록시 자체 오류 페이지 감지 (CORS 헤더가 없어 fetch는 성공해도 내용이 오류) */
        if (/Oops|Request Timeout|Too many|rate limit|error code/i.test(text.slice(0, 160))) {
          throw new Error('proxy busy');
        }
        return JSON.parse(text);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('proxy failed');
  }

  /* ---------- 심볼 ---------- */
  function symbolFor(code, market) {
    if (market === 'global') return code;
    return state.symMap[code] || (code + '.KS');
  }

  /* ---------- 배치 시세 ----------
     spark 배치 1건. 8심볼 고정. 실패는 예외로 던진다. */
  async function sparkBatch(symbols) {
    const url = YF + '/spark?symbols=' + symbols.join(',') + '&range=1d&interval=1d';
    const data = await paced(() => fetchJson(url));
    if (!data || typeof data !== 'object') throw new Error('bad payload');
    if (data.chart && data.chart.error) throw new Error('yahoo error');

    const out = {};
    symbols.forEach((s) => {
      const v = data[s];
      if (!v) return;
      const price = num(v.fulldayPrice, num(lastOf(v.close), NaN));
      if (!isFinite(price) || price <= 0) return;
      out[s] = {
        price: price,
        chg: num(v.fulldayChangePercent, 0),
        prev: num(v.chartPreviousClose, NaN)
      };
    });
    return out;
  }

  /** 재시도 → 실패하면 반으로 쪼개기 (심볼 1개 때문에 묶음 전체를 잃지 않게) */
  async function resolveGroup(symbols, depth) {
    const d = depth || 0;
    let r = null;
    try {
      r = await sparkBatch(symbols);
    } catch (err) {
      r = null;
    }
    if (r && Object.keys(r).length > 0) return r;
    if (symbols.length <= 1) {
      /* 단일 심볼은 한 번 더 시도 (프록시가 간헐적으로 408 을 준다) */
      if (d < 2) {
        await sleep(1200 + d * 800);
        try { return await sparkBatch(symbols); } catch (err) { return {}; }
      }
      return {};
    }

    /* 요청이 이상하면 잠깐 쉬고 한 번 더 */
    if (d === 0) {
      await sleep(900);
      try {
        r = await sparkBatch(symbols);
      } catch (err) { r = null; }
      if (r && Object.keys(r).length > 0) return r;
    }
    if (symbols.length <= 2) return {};

    const mid = Math.ceil(symbols.length / 2);
    const a = await resolveGroup(symbols.slice(0, mid), d + 1);
    const b = await resolveGroup(symbols.slice(mid), d + 1);
    return Object.assign({}, a, b);
  }

  /**
   * 심볼 배열을 8개씩 끊어 순차 처리하고, 묶음마다 onChunk 로 즉시 알린다.
   * @returns {Promise<object>} 심볼 → 시세 맵
   */
  async function fetchSymbols(symbols, prog, onChunk) {
    const groups = chunk(symbols, CHUNK);
    const merged = {};
    const t0 = Date.now();

    for (let i = 0; i < groups.length; i++) {
      /* 회차 전체 시간 상한 — 무한 대기 방지 */
      if (Date.now() - t0 > DEADLINE) break;
      let r = {};
      try {
        r = await resolveGroup(groups[i]);
      } catch (err) { r = {}; }
      Object.assign(merged, r);
      if (prog) {
        prog.done++;
        state.progress = prog.total ? Math.min(1, prog.done / prog.total) : 1;
      }
      if (onChunk) onChunk(merged);
    }
    return merged;
  }

  /* ---------- 종목에 반영 ---------- */
  function applyQuotes(krRes, usRes) {
    const stocks = SR.market.stocks;
    let applied = 0;

    stocks.forEach((s) => {
      /* 최초 1회 원본 스냅샷 — 갱신할 때마다 누적되지 않게 하는 기준값 */
      if (!s._base) {
        s._base = { price: s.price, per: s.per, pbr: s.pbr };
      }
      const base = s._base;

      const sym = symbolFor(s.code, s.market);
      const q = (s.market === 'kr' ? krRes[sym] : usRes[sym]);
      if (!q) {
        if (s.live) applied++;
        return;
      }

      s.price = q.price;
      s.chg = q.chg;
      s.prevLive = q.prev;

      /* PER·PBR 은 주가에 정비례 (EPS·BPS 고정). 반드시 '원본' 주가 기준으로 계산 */
      const ratio = base.price > 0 ? q.price / base.price : 1;
      if (base.per > 0 && isFinite(ratio)) s.per = round2(base.per * ratio);
      if (base.pbr > 0 && isFinite(ratio)) s.pbr = round2(base.pbr * ratio);

      s.live = true;
      s.quoteAt = Date.now();
      applied++;
    });

    state.applied = applied;
    if (applied > 0) {
      /* 첫 실데이터가 들어오면 '캐시' 표시를 '실시간'으로 승격 */
      state.source = 'live';
      state.at = Date.now();
      state.ready = true;
    }
    return applied;
  }

  /**
   * 수렴 패스 — 아직 실시간이 아닌 심볼만 모아 재요청.
   * 프록시 성공률이 약 50% 라서, 몇 번 돌리면 사실상 전 종목이 채워진다.
   */
  async function fillGaps(krRes, usRes, paint, rounds) {
    const n = rounds || 3;
    for (let r = 0; r < n; r++) {
      const stocks = SR.market.stocks || [];
      const missingKr = stocks.filter((s) => s.market === 'kr' && !krRes[symbolFor(s.code, 'kr')])
        .map((s) => symbolFor(s.code, 'kr'));
      const missingUs = stocks.filter((s) => s.market === 'global' && !usRes[s.code])
        .map((s) => s.code);
      if (!missingKr.length && !missingUs.length) return;

      await sleep(400 + r * 500);
      if (missingKr.length) {
        await fetchSymbols(missingKr, null, (part) => {
          Object.assign(krRes, part);
          paint('partial');
        });
      }
      if (missingUs.length) {
        await fetchSymbols(missingUs, null, (part) => {
          Object.assign(usRes, part);
          paint('partial');
        });
      }
    }
  }

  /* ---------- 캐시 복원 (즉시 표시) ---------- */
  function applyCache() {
    const cache = lsGet(QUOTE_KEY, null);
    if (!cache || !cache.rows || !cache.rows.length) return false;
    if (cache.symMap) state.symMap = Object.assign(state.symMap, cache.symMap);

    const byCode = {};
    cache.rows.forEach((r) => { byCode[r.c] = r; });

    let applied = 0;
    (SR.market.stocks || []).forEach((s) => {
      const r = byCode[s.code];
      if (!r || !r.p) return;
      if (!s._base) s._base = { price: s.price, per: s.per, pbr: s.pbr };
      s.price = r.p;
      s.chg = r.g;
      if (r.r) s.per = r.r;
      if (r.b) s.pbr = r.b;
      s.live = true;
      s.quoteAt = r.t || cache.at;
      applied++;
    });

    if (applied) {
      state.applied = applied;
      state.at = cache.at;
      state.source = 'cache';
      state.ready = true;
    }
    return applied > 0;
  }

  function saveCache() {
    const stocks = SR.market.stocks || [];
    lsSet(SYM_KEY, state.symMap);
    lsSet(QUOTE_KEY, {
      at: state.at || Date.now(),
      symMap: state.symMap,
      rows: stocks.filter((s) => s.live).map((s) => ({
        c: s.code,
        p: round4(s.price),
        g: round2(s.chg),
        r: round2(s.per),
        b: round2(s.pbr),
        t: s.quoteAt || state.at
      }))
    });
  }

  /* ---------- 환율 ---------- */
  async function fx() {
    let krw = 0;
    try {
      const text = await fetchText('https://open.er-api.com/v6/latest/USD', 8000);
      krw = JSON.parse(text).rates.KRW;
    } catch (err) {
      try {
        const text = await fetchText('https://api.frankfurter.dev/v1/latest?base=USD&symbols=KRW', 8000);
        krw = JSON.parse(text).rates.KRW;
      } catch (err2) { krw = 0; }
    }
    if (krw && isFinite(krw)) {
      state.fxUsd = krw;
      if (SR.fx) SR.fx.USD = Math.round(krw);
      if (window.SR_CONFIG && window.SR_CONFIG.fx) window.SR_CONFIG.fx.USD = Math.round(krw);
    }
    emit('fx');
  }

  /* ---------- 실제 캔들 (종목 상세) ---------- */
  async function fetchCandles(code, market, months) {
    const sym = symbolFor(code, market);
    const range = (months && months > 6) ? '1y' : '6mo';
    const url = YF + '/chart/' + encodeURIComponent(sym) + '?range=' + range + '&interval=1d';
    const data = await paced(() => fetchJson(url));
    const result = data && data.chart && data.chart.result && data.chart.result[0];
    if (!result) throw new Error('no chart data');

    const ts = result.timestamp || [];
    const q = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
    if (!ts.length || !q.close) throw new Error('empty series');

    const raw = [];
    for (let i = 0; i < ts.length; i++) {
      const o = q.open && q.open[i];
      const h = q.high && q.high[i];
      const l = q.low && q.low[i];
      const c = q.close && q.close[i];
      const v = (q.volume && q.volume[i]) || 0;
      if (!isFinite(o) || !isFinite(c) || !isFinite(h) || !isFinite(l)) continue;
      raw.push({ t: new Date(ts[i] * 1000).toISOString().slice(0, 10), o: o, h: h, l: l, c: c, v: v });
    }
    if (raw.length < 10) throw new Error('series too short');

    /* 매집봉 판정 — market.js 와 동일 규칙을 실제 거래량으로 계산 */
    const out = raw.map((r, i) => {
      const win = raw.slice(Math.max(0, i - 20), i);
      const avg = win.length ? win.reduce((a, x) => a + x.v, 0) / win.length : r.v;
      const mult = avg > 0 ? r.v / avg : 1;
      const rangeHL = Math.max(r.h - r.l, 0.0001);
      const closePos = (r.c - r.l) / rangeHL;
      const bodyRatio = r.o > 0 ? Math.abs(r.c - r.o) / r.o : 0;

      return {
        t: r.t,
        o: round2(r.o), h: round2(r.h), l: round2(r.l), c: round2(r.c),
        v: Math.round(r.v),
        acc: mult >= 1.7 && closePos >= 0.7 && bodyRatio <= 0.035,
        dist: mult >= 1.9 && (r.h - r.c) / rangeHL >= 0.6,
        volMult: round2(mult)
      };
    });

    return {
      candles: out,
      source: 'live',
      asOf: out[out.length - 1].t,
      currency: result.meta && result.meta.currency,
      symbol: sym
    };
  }

  /* ---------- 이벤트 / 상태 ---------- */
  function emit(reason) {
    window.dispatchEvent(new CustomEvent('sr:quotes', {
      detail: {
        reason: reason,
        source: state.source,
        at: state.at,
        applied: state.applied,
        failed: state.failed,
        error: state.error,
        progress: state.progress,
        fxUsd: state.fxUsd,
        busy: state.busy,
        requests: state.requests
      }
    }));
  }

  function statusLabel() {
    if (state.source === 'live') {
      const d = new Date(state.at);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return { text: '실시간 · ' + hh + ':' + mm, tone: 'live' };
    }
    if (state.busy) return { text: '연결 중…', tone: 'muted' };
    if (state.source === 'cache') return { text: '캐시 데이터', tone: 'warn' };
    return { text: '샘플 데이터', tone: 'warn' };
  }

  function paintStatus() {
    const s = statusLabel();
    const stocks = (SR.market && SR.market.stocks) || [];
    const total = stocks.length;
    document.querySelectorAll('[data-live-status]').forEach((node) => {
      node.setAttribute('data-live-tone', s.tone);
      node.innerHTML = '<i class="live-dot"></i><span>' + s.text + '</span>';
      node.title = state.source === 'live'
        ? 'Yahoo Finance · ' + state.applied + '/' + total + '종목 실시간'
        : '내장 샘플 데이터 (실시간 연결 대기 또는 실패)';
    });
    document.querySelectorAll('[data-live-count]').forEach((node) => {
      node.textContent = String(state.applied || 0);
    });
    document.querySelectorAll('[data-live-sync]').forEach((node) => {
      node.textContent = state.busy ? '동기화 중' : '대기';
    });
  }

  /* ---------- 갱신 ---------- */
  let refreshPromise = null;
  let cacheTimer = 0;          // 부분 갱신 캐시 저장 디바운스

  /**
   * @param {'full'|'tick'} mode
   *  full = 전 종목 1회 순회 (최초 로드)
   *  tick = 상위 24종목 + 나머지 일부 회전 (자동 갱신)
   */
  async function refresh(mode) {
    if (refreshPromise) return refreshPromise;
    if (!SR.market || !SR.market.stocks) return state;
    if (state.busy) return state;

    const m = mode || 'full';
    state.busy = true;
    state.progress = 0;
    /* 즉시 상태 배지를 '연결 중…' 으로 — 샘플 데이터가 남아 보이지 않게 */
    paintStatus();
    emit('start');
    const t0 = Date.now();

    refreshPromise = (async () => {
      try {
        const stocks = SR.market.stocks;
        const kr = stocks.filter((s) => s.market === 'kr');
        const us = stocks.filter((s) => s.market === 'global');

        const krRes = {};
        const usRes = {};
        const paint = (reason) => {
          applyQuotes(krRes, usRes);
          emit(reason);
          /* 새 시세가 들어올 때마다 캐시를 갱신 → 다음 방문은 즉시 표시 */
          clearTimeout(cacheTimer);
          cacheTimer = setTimeout(saveCache, 1500);
        };

        /* 표시 중인 시장을 먼저 채워 체감 속도 확보 */
        const wantGlobal = /market=global/.test(location.search);
        const first = wantGlobal ? us : kr;
        const second = wantGlobal ? kr : us;

        const run = (list, res, isKr) => fetchSymbols(
          list.map((s) => (isKr ? symbolFor(s.code, 'kr') : s.code)),
          prog,
          (part) => { Object.assign(res, part); paint('partial'); }
        );

        let prog = { total: 0, done: 0 };

        if (m === 'full') {
          prog.total = Math.ceil(first.length / CHUNK) + Math.ceil(second.length / CHUNK);

          /* 1단계 — 지금 보이는 시장 상위 PRIORITY 종목 */
          await run(first.slice(0, PRIORITY), wantGlobal ? usRes : krRes, !wantGlobal);

          /* 2단계 — 보이는 시장의 나머지 */
          await run(second.slice(0, Math.min(PRIORITY, 12)), wantGlobal ? krRes : usRes, wantGlobal);

          /* 3단계 — 나머지 (보이는 시장 우선) */
          await run(first.slice(PRIORITY), wantGlobal ? usRes : krRes, !wantGlobal);
          await run(second.slice(Math.min(PRIORITY, 12)), wantGlobal ? krRes : usRes, wantGlobal);
        } else {
          /* tick — 요청량을 분당 예산 안으로 유지 */
          const rot = lsGet(ROT_KEY, 0) || 0;
          const pool2 = first.slice(PRIORITY).concat(second.slice(PRIORITY));
          const slice = pool2.slice(rot, rot + 16);
          const nextRot = rot + 16 >= pool2.length ? 0 : rot + 16;
          lsSet(ROT_KEY, nextRot);

          prog.total = Math.ceil(PRIORITY / CHUNK) + Math.ceil(slice.length / CHUNK);

          await run(first.slice(0, PRIORITY), wantGlobal ? usRes : krRes, !wantGlobal);
          if (slice.length) {
            const isKr = slice.every((s) => s.market === 'kr');
            if (isKr) await run(slice, krRes, true);
            else if (slice.every((s) => s.market === 'global')) await run(slice, usRes, false);
          }
        }

        /* 코스닥(.KQ) 재시도 — .KS 로 못 받은 국내 종목 */
        const unresolved = kr.filter((s) => !s.live && !krRes[symbolFor(s.code, 'kr')]);
        if (unresolved.length && unresolved.length < kr.length) {
          const kqSyms = unresolved.map((s) => s.code + '.KQ');
          await fetchSymbols(kqSyms, {
            total: prog.total + Math.ceil(kqSyms.length / CHUNK),
            done: prog.done
          }, (part) => {
            let hit = false;
            unresolved.forEach((s) => {
              const q = part[s.code + '.KQ'];
              if (q) { krRes[s.code + '.KQ'] = q; hit = true; }
            });
            if (hit) paint('partial');
          });

          let fixed = 0;
          unresolved.forEach((s) => {
            if (krRes[s.code + '.KQ'] && !state.symMap[s.code]) {
              state.symMap[s.code] = s.code + '.KQ';
              fixed++;
            }
          });
          if (fixed) paint('partial');
        }

        /* 4단계 — 남은 종목 수렴 (프록시 간헐 실패 대비) */
        await fillGaps(krRes, usRes, paint, m === 'full' ? 3 : 1);

        state.error = '';
        state.progress = 1;
        state.failed = stocks.length - state.applied;
        state.lastMs = Date.now() - t0;

        saveCache();
        emit('done');
        fx();
      } catch (err) {
        state.error = (err && err.message) || 'fetch failed';
        /* 진단용 — 조용히 실패하지 않도록 남긴다 */
        try { console.warn('[live] refresh 실패:', state.error, err); } catch (e) {}
        emit('error');
      } finally {
        state.busy = false;
        refreshPromise = null;
      }
    })();

    return refreshPromise;
  }

  /* ---------- 자동 갱신 ---------- */
  let timer = 0;
  function startAuto() {
    if (timer) clearInterval(timer);
    const every = Math.max(60, cfg.refreshSec || 60) * 1000;
    timer = setInterval(() => {
      if (document.hidden || state.busy) return;
      if (Date.now() - state.at < TTL_MS) return;
      refresh('tick');
    }, every);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || state.busy) return;
    if (!state.at || Date.now() - state.at > TTL_MS) refresh('tick');
  });

  /* ---------- 부트 ---------- */
  function boot() {
    if (!SR.market || !SR.market.stocks) return;
    applyCache();
    paintStatus();
    window.addEventListener('sr:quotes', paintStatus);

    refresh('full').then(() => {
      paintStatus();
      startAuto();
    });
  }

  SR.live = {
    state: state,
    refresh: refresh,
    fetchCandles: fetchCandles,
    fx: fx,
    statusLabel: statusLabel,
    paintStatus: paintStatus,
    symbolFor: symbolFor,
    limits: { chunk: CHUNK, minGap: MIN_GAP, timeout: TIMEOUT, priority: PRIORITY }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
