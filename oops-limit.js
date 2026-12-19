/* ============================================================
   🚨 oops-limit.js — 웁스튜브 일일 20분 제한 · 매일국어/중등 수학 보너스
   ------------------------------------------------------------
   2026-12-19 세연님 지시:
     "웁스 20분으로 제한하고 더 보고 싶으면 매일국어나 중등수학 하라거 해"

   · 기준 시청 시간 = Firebase RTDB
       family-lim-7660/activityLog/{오늘}/yunjin  중
       k === 'v' 이고 a 가 'idol'(윤진 트렌드 신문 영상) 또는 'oopstube' 인
       레코드의 sec 합계.
     → 새로고침·캐시 삭제·기기 저장소 초기화로 지워지지 않는다.
     → 이 화면에서 지금 보고 있는 영상의, 아직 저장되기 전 초는
       ActivityLog.state() 로 더해 1초 단위로 반영한다.

   · 하루 한도 = 기본 20분(1200초) + 보너스
       매일국어 완료          +10분 ← oopsBonus/{오늘}/korean
                                      (또는 dailyKorean/xmas/{오늘}/yunjin 전구·별)
       중등 수학 단원 통과    +10분 ← oopsBonus/{오늘}/math
       하루 최대 +20분 (총 40분)

   · 남은 시간 ≤ 0 이면:
       - 영상(iframe·video)을 즉시 멈추고 비운다.
       - 어두운 딥레드 배경 · 깜빡이는 빨간 경고 테두리의 경고 사이렌 화면.
         닫기/X 버튼 없음. 새로고침해도 유지. 화면을 지워도 다시 붙는다.
       - 버튼 두 개: 📖 매일국어 하러 가기 · 📐 중등 수학 하러 가기
   · 남은 시간 > 0 이면 상단 알약에 「오늘 남은 시간 OO분」 (5분 이하 주황 강조).
   · 상태 확인: window.OopsLimit.state()
   ------------------------------------------------------------
   붙이는 곳: pokemon-quest/idol.html · pokemon-quest/oopstube.html
              oopstube/index.html (독립 앱 — 같은 파일 복사본)
   ============================================================ */
(function (global) {
  'use strict';
  if (global.OopsLimit) return;

  var RTDB = 'https://pokemon-quest-lim-default-rtdb.asia-southeast1.firebasedatabase.app/family-lim-7660';
  var KID = 'yunjin';
  var BASE_SEC = 1200;        /* 20분 */
  var BONUS_SEC = 600;        /* +10분 */
  var MAX_BONUS = 2;          /* 하루 최대 +20분 */
  var REFRESH_MS = 10000;     /* 10초마다 Firebase 다시 읽기 */
  var CACHE_KEY = 'oopsLimit.v1';
  var DATE_KEY = 'oopsLimit.lastDate';
  var LOCK_ID = 'oopsLock';
  var VIDEO_APPS = { idol: 1, oopstube: 1 };
  var KOREAN_URL = 'https://seyeonac4-cell.github.io/daily-korean/';

  function mathUrl() {
    try {
      if (/\/oopstube(-repo)?\/(index\.html)?$/i.test(global.location.pathname)) {
        return '../pokemon-quest/math-middle.html';
      }
    } catch (e) {}
    return './math-middle.html';
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function lsGet(k) { try { return global.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { global.localStorage.setItem(k, v); } catch (e) {} }
  function readJSON(k) {
    try { var r = lsGet(k); return r ? JSON.parse(r) : null; } catch (e) { return null; }
  }

  var S = {
    loaded: false, offline: false, date: '',
    base: 0, sid: '', sidSec: 0,            /* Firebase 합계(+지금 세션 보정) */
    watchedSec: 0, limitSec: BASE_SEC, remainSec: BASE_SEC,
    korean: false, math: false, bonus: 0,
    locked: false, checkedAt: 0
  };

  /* ============================================================
     1. 집계
     ============================================================ */

  /* 기기 시계를 어제로 되돌려도 풀리지 않게: 지금까지 본 가장 늦은 날짜를 쓴다 */
  function effectiveDate() {
    var d = dateStr();
    var last = lsGet(DATE_KEY) || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(last) && last > d) return last;
    return d;
  }
  function rememberDate(d) {
    var last = lsGet(DATE_KEY) || '';
    if (d > last) lsSet(DATE_KEY, d);
  }

  /* 지금 이 화면에서 보고 있는 영상 세션 (activity-log.js) */
  function curSession() {
    try {
      var AL = global.ActivityLog;
      if (!AL || typeof AL.state !== 'function') return null;
      var st = AL.state();
      if (!st || !st.sid || st.kind !== 'v') return null;
      if (st.kid !== KID || st.date !== S.date) return null;
      var app = String(st.key || '').split('|')[0];
      if (!VIDEO_APPS[app]) return null;
      return st;
    } catch (e) { return null; }
  }

  function watchedNow() {
    var w = Number(S.base) || 0;
    var cur = curSession();
    if (cur) {
      var sec = Number(cur.sec) || 0;
      if (cur.sid === S.sid) w += Math.max(0, sec - S.sidSec);
      else w += Math.max(0, sec);
    }
    if (!isFinite(w) || w < 0) w = 0;
    return w;
  }

  function saveCache() {
    try {
      lsSet(CACHE_KEY, JSON.stringify({
        date: S.date, watched: Math.round(watchedNow()),
        korean: S.korean, math: S.math, limit: S.limitSec, at: Date.now()
      }));
    } catch (e) {}
  }
  function loadCache(date) {
    var c = readJSON(CACHE_KEY);
    if (!c || c.date !== date) return false;
    S.base = Math.max(0, Number(c.watched) || 0);
    S.sid = ''; S.sidSec = 0;
    S.korean = !!c.korean; S.math = !!c.math;
    S.bonus = Math.min(MAX_BONUS, (S.korean ? 1 : 0) + (S.math ? 1 : 0));
    S.limitSec = BASE_SEC + BONUS_SEC * S.bonus;
    S.checkedAt = Number(c.at) || 0;
    S.loaded = true;
    return true;
  }

  function fetchJSON(url, ms) {
    return new Promise(function (resolve, reject) {
      if (typeof global.fetch !== 'function') { reject(new Error('no fetch')); return; }
      var opt = { cache: 'no-store' };
      var ctl = null, timer = null;
      try {
        if (global.AbortController) {
          ctl = new global.AbortController();
          opt.signal = ctl.signal;
          timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, ms || 7000);
        }
      } catch (e) {}
      global.fetch(url, opt).then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r || !r.ok) { reject(new Error('http')); return; }
        return r.json();
      }).then(function (j) { resolve(j); }, function (e) {
        if (timer) clearTimeout(timer);
        reject(e);
      });
    });
  }

  function applyFetched(act, bon, xmas) {
    /* 활동 기록: 오늘 윤진이의 idol·oopstube 영상 시청 초 합계 */
    var node = (act && typeof act === 'object') ? act : {};
    var sum = 0;
    for (var sid in node) {
      if (!Object.prototype.hasOwnProperty.call(node, sid)) continue;
      var r = node[sid];
      if (!r || r.k !== 'v' || !VIDEO_APPS[r.a]) continue;
      var sec = Number(r.sec) || 0;
      if (sec > 0) sum += sec;
    }
    var cur = curSession();
    S.base = sum;
    S.sid = cur ? cur.sid : '';
    S.sidSec = (cur && cur.sid && node[cur.sid]) ? (Number(node[cur.sid].sec) || 0) : 0;

    /* 보너스: 매일국어 +10분 · 중등 수학 +10분 (하루 최대 +20분) */
    if (bon !== undefined || xmas !== undefined) {
      var korean = false, math = false;
      if (bon && typeof bon === 'object') {
        if (bon.korean || bon['daily-korean']) korean = true;
        if (bon.math || bon['math-middle']) math = true;
      }
      if (xmas && typeof xmas === 'object') {
        if (xmas.star) korean = true;
        else if (xmas.lit && xmas.lit.length) {
          for (var i = 0; i < xmas.lit.length; i++) {
            if (xmas.lit[i]) { korean = true; break; }
          }
        }
      }
      S.korean = korean; S.math = math;
    }
    S.bonus = Math.min(MAX_BONUS, (S.korean ? 1 : 0) + (S.math ? 1 : 0));
    S.limitSec = BASE_SEC + BONUS_SEC * S.bonus;
    S.loaded = true;
    S.offline = false;
    S.checkedAt = Date.now();
    rememberDate(S.date);
  }

  var refreshing = false;
  function refresh() {
    if (refreshing) return;
    refreshing = true;
    S.date = effectiveDate();
    var d = S.date;
    var uAct = RTDB + '/activityLog/' + d + '/' + KID + '.json';
    var uBon = RTDB + '/oopsBonus/' + d + '.json';
    var uXmas = RTDB + '/dailyKorean/xmas/' + d + '/' + KID + '.json';
    Promise.all([
      fetchJSON(uAct).catch(function () { return undefined; }),
      fetchJSON(uBon).catch(function () { return undefined; }),
      fetchJSON(uXmas).catch(function () { return undefined; })
    ]).then(function (res) {
      refreshing = false;
      var act = res[0], bon = res[1], xmas = res[2];
      if (act === undefined) {
        /* 활동 기록을 못 읽었으면(오프라인 등) 캐시로 계속 — 0으로 속지 않는다 */
        S.offline = true;
        if (!S.loaded) loadCache(d);
        applyState();
        return;
      }
      applyFetched(act, bon, xmas);
      saveCache();
      applyState();
    }, function () {
      refreshing = false;
      S.offline = true;
      applyState();
    });
  }

  /* ============================================================
     2. 화면 — 알약 배지 · 빨간 경고 사이렌 잠금
     ============================================================ */

  var CSS = '' +
    /* ── 상단 알약 배지 ── */
    '.oops-pill{display:inline-flex;align-items:center;justify-content:center;padding:4px 11px;border-radius:99px;' +
    'background:#F2F2F2;border:1.5px solid #DADADA;color:#0F0F0F;font-size:11.5px;font-weight:900;letter-spacing:-.02em;' +
    'white-space:nowrap;line-height:1.3;font-variant-numeric:tabular-nums;' +
    'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif}' +
    '.oops-pill.warn{background:#ff7a00!important;border-color:#ffa64d!important;color:#fff!important;' +
    'animation:oopsWarnPulse 1.1s ease-in-out infinite}' +
    '.oops-pillrow{display:flex;justify-content:center;padding:0 12px 6px}' +
    '.oops-float{position:fixed;left:50%;top:calc(6px + env(safe-area-inset-top));transform:translateX(-50%);' +
    'z-index:2147483500;pointer-events:none}' +
    '.oops-old-hidden{display:none!important}' +
    '@keyframes oopsWarnPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}' +
    '@media(max-width:480px){.topbar-in > span:not(.sp):not(.use-chip):not(.oops-pill){display:none}}' +
    /* ── 잠긴 동안: 영상·시청 화면은 숨기고 스크롤을 잠근다 ── */
    'html.oops-locked,body.oops-locked{overflow:hidden!important;overscroll-behavior:none!important;' +
    'height:100%!important;max-height:100%!important}' +
    'body.oops-locked .ov,body.oops-locked #watch{display:none!important}' +
    /* ── 빨간 경고 사이렌 화면 ── */
    '#oopsLock{position:fixed;left:0;top:0;right:0;bottom:0;width:100vw;height:100vh;height:100dvh;' +
    'z-index:2147483650;margin:0;padding:16px;box-sizing:border-box;display:none;align-items:center;justify-content:center;' +
    'overflow:auto;-webkit-overflow-scrolling:touch;text-align:center;color:#fff;' +
    'background:#120303;background-image:' +
    'radial-gradient(120% 70% at 50% 0%,rgba(130,10,10,.55) 0%,rgba(60,6,6,0) 62%),' +
    'radial-gradient(100% 60% at 50% 100%,rgba(86,6,6,.55) 0%,rgba(42,5,5,0) 70%),' +
    'linear-gradient(160deg,#120303 0%,#210404 52%,#120303 100%);' +
    'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif;' +
    '-webkit-tap-highlight-color:transparent;touch-action:manipulation;isolation:isolate;' +
    'animation:oopsEdge 1.05s steps(1,end) infinite}' +
    '#oopsLock.on{display:flex}' +
    '#oopsLock *{box-sizing:border-box}' +
    '@keyframes oopsEdge{0%,100%{box-shadow:inset 0 0 0 6px #ff2020,inset 0 0 26px rgba(255,30,30,.6)}50%{box-shadow:inset 0 0 0 6px #a00c0c,inset 0 0 10px rgba(255,30,30,.15)}}' +
    '#oopsLock .oops-card{position:relative;width:100%;max-width:396px;margin:auto;padding:24px 18px 18px;' +
    'border-radius:24px;border:4px solid #ff2020;' +
    'background:linear-gradient(180deg,rgba(70,7,7,.94) 0%,rgba(28,4,4,.97) 100%);' +
    'box-shadow:0 0 0 1px rgba(255,150,150,.5) inset,0 0 28px rgba(255,24,24,.75),0 0 80px rgba(255,0,0,.4),0 24px 60px rgba(0,0,0,.75);' +
    'animation:oopsBorder 1.05s steps(1,end) infinite}' +
    '@keyframes oopsBorder{0%,100%{border-color:#ff2a2a;box-shadow:0 0 0 1px rgba(255,150,150,.55) inset,0 0 28px rgba(255,24,24,.8),0 0 80px rgba(255,0,0,.42),0 24px 60px rgba(0,0,0,.75)}' +
    '50%{border-color:#c21212;box-shadow:0 0 0 1px rgba(255,120,120,.35) inset,0 0 12px rgba(255,24,24,.35),0 0 30px rgba(255,0,0,.18),0 24px 60px rgba(0,0,0,.75)}}' +
    '#oopsLock .oops-siren{font-size:clamp(58px,17vmin,100px);line-height:1;' +
    'filter:drop-shadow(0 0 18px rgba(255,40,40,.95));animation:oopsShake .9s ease-in-out infinite}' +
    '@keyframes oopsShake{0%,100%{transform:rotate(-7deg) scale(1)}50%{transform:rotate(7deg) scale(1.09)}}' +
    '#oopsLock .oops-title{margin:10px 0 0;font-size:clamp(25px,7.4vw,35px);font-weight:900;letter-spacing:-.045em;' +
    'line-height:1.24;color:#fff;text-shadow:0 0 20px rgba(255,40,40,.95),0 2px 0 #7a0000;word-break:keep-all}' +
    '#oopsLock .oops-sub{margin:12px 0 0;font-size:clamp(14px,4.1vw,17px);font-weight:800;line-height:1.5;' +
    'color:#ffdada;word-break:keep-all}' +
    '#oopsLock .oops-sub b{color:#fff}' +
    '#oopsLock .oops-stop{margin:16px 0 0;padding:12px 10px;border-radius:14px;background:#d40b0b;' +
    'font-size:clamp(21px,6.4vw,28px);font-weight:900;letter-spacing:-.03em;line-height:1.2;color:#fff;' +
    'box-shadow:0 0 24px rgba(255,20,20,.6),0 4px 0 #7a0404;animation:oopsPulse .8s ease-in-out infinite;word-break:keep-all}' +
    '@keyframes oopsPulse{0%,100%{transform:scale(1);background:#d40b0b}50%{transform:scale(1.035);background:#f01b1b}}' +
    '#oopsLock .oops-alt{margin:12px 0 0;font-size:clamp(13.5px,3.9vw,16px);font-weight:800;line-height:1.55;' +
    'color:#ffecec;word-break:keep-all}' +
    '#oopsLock .oops-alt .k{color:#ffd60a}' +
    '#oopsLock .oops-alt .m{color:#7ee3ff}' +
    '#oopsLock .oops-btns{margin-top:16px}' +
    '#oopsLock .oops-btn{display:block;width:100%;padding:14px 12px;border-radius:15px;text-decoration:none;' +
    'font-size:clamp(14.5px,4.2vw,16.5px);font-weight:900;letter-spacing:-.02em;line-height:1.2;border:0;cursor:pointer}' +
    '#oopsLock .oops-btn + .oops-btn{margin-top:8px}' +
    '#oopsLock .oops-btn:active{transform:translateY(2px)}' +
    '#oopsLock .oops-btn-k{background:linear-gradient(180deg,#ffe14a,#ffc800);color:#2b0a00;box-shadow:0 4px 0 #a57f00}' +
    '#oopsLock .oops-btn-m{background:linear-gradient(180deg,#7ef0ff,#22c8e6);color:#03222b;box-shadow:0 4px 0 #0a8ba0}' +
    '#oopsLock .oops-bonus{margin:12px 0 0;font-size:11.5px;font-weight:800;line-height:1.5;color:#ffb3b3}' +
    '#oopsLock .oops-bonus .on{color:#fff}' +
    '@media (prefers-reduced-motion:reduce){#oopsLock,#oopsLock .oops-card,#oopsLock .oops-siren,' +
    '#oopsLock .oops-stop,.oops-pill.warn{animation:none!important}}';

  function ensureStyle() {
    if (doc.getElementById('oopsLimitCss')) return;
    var st = doc.createElement('style');
    st.id = 'oopsLimitCss';
    st.appendChild(doc.createTextNode(CSS));
    (doc.head || doc.documentElement).appendChild(st);
  }

  var doc = global.document;
  var pill = null;

  function setupPillHost() {
    var old = doc.getElementById('usePill');
    if (old && old.parentNode && old.parentNode.className &&
        (' ' + old.parentNode.className + ' ').indexOf(' topbar-in ') >= 0) {
      /* idol.html 상단 띠: 기존 '⏰ 15:00' 칩 자리를 그대로 쓴다 */
      pill = old;
      pill.className = (pill.className || '').replace(/\b(warn|hot)\b/g, '') + ' oops-pill';
      pill.textContent = '오늘 남은 시간 …';
      pill.setAttribute('role', 'status');
      pill.setAttribute('aria-label', '오늘 남은 웁스튜브 시청 시간');
      return;
    }
    /* oopstube: 앱바의 '⏰ 0분' 알약은 숨기고, 그 아래 작은 줄에 새 알약을 둔다 */
    if (old) old.className = (old.className || '') + ' oops-old-hidden';
    var bar = doc.querySelector ? doc.querySelector('.top .appbar') : null;
    if (bar && bar.parentNode) {
      var row = doc.createElement('div');
      row.className = 'oops-pillrow';
      row.id = 'oopsPillRow';
      row.innerHTML = '<span class="oops-pill" id="oopsPill" role="status" aria-label="오늘 남은 웁스튜브 시청 시간">오늘 남은 시간 …</span>';
      bar.parentNode.insertBefore(row, bar.nextSibling);
      pill = row.firstChild;
      return;
    }
    /* 그 밖의 페이지: 화면 위쪽 가운데 떠 있는 알약 */
    if (!doc.body) return;
    var f = doc.createElement('span');
    f.id = 'oopsPill'; f.className = 'oops-pill oops-float';
    f.setAttribute('role', 'status');
    f.textContent = '오늘 남은 시간 …';
    doc.body.appendChild(f);
    pill = f;
  }

  function paintPill() {
    if (!pill) return;
    if (S.locked) {
      pill.textContent = '오늘 남은 시간 0분';
      pill.className = (pill.className || '').replace(/\bwarn\b/g, '') + ' warn';
      pill.setAttribute('aria-label', '오늘 남은 웁스튜브 시청 시간 없음');
      return;
    }
    if (!S.loaded) return;
    var m = Math.max(1, Math.ceil(S.remainSec / 60));
    pill.textContent = '오늘 남은 시간 ' + m + '분';
    if (S.remainSec <= 300) {
      if (pill.className.indexOf('warn') < 0) pill.className = (pill.className || '') + ' warn';
    } else {
      pill.className = (pill.className || '').replace(/\s*\bwarn\b/g, '');
    }
    pill.setAttribute('aria-label', '오늘 남은 웁스튜브 시청 시간 ' + m + '분');
  }

  /* ---------- 잠금 화면 ---------- */

  function lockHTML() {
    return '' +
      '<div class="oops-card">' +
        '<div class="oops-siren" aria-hidden="true">🚨</div>' +
        '<h1 class="oops-title" id="oopsLockTitle">🚨 경고! 시청 시간 초과!</h1>' +
        '<p class="oops-sub" id="oopsLockSub">오늘 웁스튜브 <b class="oops-limitmin">20</b>분을 이미 넘었어요!<br>' +
          '<b class="oops-watched">(오늘 0분 시청)</b></p>' +
        '<p class="oops-stop">지금 바로 화면을 끄세요!</p>' +
        '<p class="oops-alt">더 보고 싶으면 <b class="k">[매일국어]</b> 또는 <b class="m">[중등 수학]</b>을 먼저 하세요!</p>' +
        '<div class="oops-btns">' +
          '<a class="oops-btn oops-btn-k" href="' + KOREAN_URL + '">📖 매일국어 하러 가기</a>' +
          '<a class="oops-btn oops-btn-m" href="' + mathUrl() + '">📐 중등 수학 하러 가기</a>' +
        '</div>' +
        '<p class="oops-bonus" id="oopsBonusLine"></p>' +
      '</div>';
  }

  function lockTexts(el) {
    var limitMin = Math.round(S.limitSec / 60);
    var watchedMin = Math.max(1, Math.round(S.watchedSec / 60));
    var lm = el.querySelector('.oops-limitmin');
    if (lm) lm.textContent = String(limitMin);
    var w = el.querySelector('.oops-watched');
    if (w) w.textContent = '(오늘 ' + watchedMin + '분 시청)';
    var bl = el.querySelector('#oopsBonusLine');
    if (bl) {
      bl.innerHTML =
        '매일국어 ' + (S.korean ? '<span class="on">✅ +10분</span>' : '⬜ +10분') + ' · ' +
        '중등 수학 ' + (S.math ? '<span class="on">✅ +10분</span>' : '⬜ +10분') + ' · 하루 최대 +20분' +
        (S.offline ? ' · 오프라인 기록' : '');
    }
  }

  function stopMedia() {
    try {
      var frames = doc.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i++) {
        var f = frames[i];
        var src = '';
        try { src = f.getAttribute('src') || f.src || ''; } catch (e) {}
        if (!/youtu\.?be|youtube|videoplayback|\/video\//i.test(src)) continue;
        try {
          f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), '*');
          f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'stopVideo', args: [] }), '*');
        } catch (e) {}
        try { f.setAttribute('src', 'about:blank'); } catch (e) {}
        try { f.style.visibility = 'hidden'; } catch (e) {}
      }
      var ms = doc.querySelectorAll('video,audio');
      for (var j = 0; j < ms.length; j++) {
        try { if (!ms[j].paused) ms[j].pause(); ms[j].muted = true; } catch (e) {}
      }
    } catch (e) {}
  }

  function noFullscreen() {
    try {
      if (doc.fullscreenElement && doc.exitFullscreen) doc.exitFullscreen().catch(function () {});
    } catch (e) {}
    try {
      if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) doc.webkitExitFullscreen();
    } catch (e) {}
  }

  function showLock() {
    if (!doc.body) return;
    ensureStyle();
    var el = doc.getElementById(LOCK_ID);
    if (!el) {
      el = doc.createElement('div');
      el.id = LOCK_ID;
      el.className = 'oops-lock on';
      el.setAttribute('role', 'alertdialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-labelledby', 'oopsLockTitle');
      el.setAttribute('aria-describedby', 'oopsLockSub');
      el.innerHTML = lockHTML();
      doc.body.appendChild(el);
    } else if (el.className.indexOf(' on') < 0 && el.className !== 'on') {
      el.className = 'oops-lock on';
    }
    lockTexts(el);
    try {
      if (!doc.documentElement.className.match(/\boops-locked\b/)) doc.documentElement.className += ' oops-locked';
      if (!doc.body.className.match(/\boops-locked\b/)) doc.body.className += ' oops-locked';
    } catch (e) {}
    noFullscreen();
    stopMedia();
    wireBlocking();
  }

  function hideLock() {
    var el = doc.getElementById(LOCK_ID);
    if (el && el.parentNode) el.parentNode.removeChild(el);
    try {
      doc.documentElement.className = doc.documentElement.className.replace(/\s*\boops-locked\b/g, '');
      if (doc.body) doc.body.className = doc.body.className.replace(/\s*\boops-locked\b/g, '');
    } catch (e) {}
  }

  /* 잠금 화면 밖의 클릭·스크롤·키보드·재생을 전부 막는다 */
  function insideLock(t) {
    while (t) {
      if (t.id === LOCK_ID) return true;
      t = t.parentNode;
    }
    return false;
  }
  function block(e) {
    try {
      if (e.target && insideLock(e.target)) return;   /* 잠금 화면 안의 버튼은 그대로 */
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    } catch (x) {}
  }
  var EVENTS = ['click', 'dblclick', 'auxclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup',
    'pointermove', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'wheel', 'mousewheel',
    'contextmenu', 'dragstart', 'selectstart', 'gesturestart', 'gesturechange', 'keydown',
    'keypress', 'keyup', 'beforeinput', 'input'];
  var wired = false;
  function wireBlocking() {
    if (wired) return;
    wired = true;
    for (var i = 0; i < EVENTS.length; i++) {
      doc.addEventListener(EVENTS[i], block, true);
      global.addEventListener(EVENTS[i], block, true);
    }
    var plays = ['play', 'playing', 'fullscreenchange', 'webkitfullscreenchange'];
    for (var j = 0; j < plays.length; j++) {
      doc.addEventListener(plays[j], function (e) {
        try { if (e.target && e.target.pause) { e.target.pause(); e.target.currentTime = 0; } } catch (x) {}
        noFullscreen();
        if (S.locked) showLock();
      }, true);
    }
    doc.addEventListener('visibilitychange', function () {
      if (!doc.hidden && S.locked) showLock();
    }, true);
    try {
      var proto = global.Element && Element.prototype;
      if (proto && !proto.__oopsLimitFull) {
        if (typeof proto.requestFullscreen === 'function') {
          proto.requestFullscreen = function () { noFullscreen(); return Promise.reject(new Error('locked')); };
        }
        if (typeof proto.webkitRequestFullscreen === 'function') proto.webkitRequestFullscreen = function () {};
        proto.__oopsLimitFull = true;
      }
    } catch (e) {}
    try {
      var mp = global.HTMLMediaElement && HTMLMediaElement.prototype;
      if (mp && !mp.__oopsLimitPlay) {
        var origPlay = mp.play;
        mp.play = function () {
          if (S.locked) {
            try { this.pause(); } catch (e) {}
            return Promise.reject(new Error('locked'));
          }
          return origPlay ? origPlay.apply(this, arguments) : undefined;
        };
        mp.__oopsLimitPlay = true;
      }
    } catch (e) {}
  }

  /* ============================================================
     3. 상태 반영 · 주기 확인
     ============================================================ */

  function applyState() {
    S.watchedSec = watchedNow();
    S.remainSec = S.limitSec - S.watchedSec;
    var locked = S.remainSec <= 0;
    S.locked = locked;
    if (locked) showLock();
    else hideLock();
    paintPill();
  }

  function tick() {
    try { applyState(); } catch (e) {}
  }

  function ensureLocked() {
    /* 잠금 화면이 지워지거나 페이지가 화면을 갈아엎으면 다시 붙인다 */
    if (!S.locked) return;
    var el = doc.getElementById(LOCK_ID);
    if (!el || el.className.indexOf('on') < 0) showLock();
    else stopMedia();
  }

  function boot() {
    ensureStyle();
    setupPillHost();
    S.date = effectiveDate();
    loadCache(S.date);
    paintPill();
    applyState();
    refresh();
    global.setInterval(refresh, REFRESH_MS);
    global.setInterval(tick, 1000);
    global.setInterval(ensureLocked, 700);
    doc.addEventListener('visibilitychange', function () {
      if (!doc.hidden) refresh(); else saveCache();
    });
    global.addEventListener('pageshow', function () { refresh(); });
    global.addEventListener('focus', function () { refresh(); });
    global.addEventListener('online', function () { refresh(); });
    try {
      if (global.MutationObserver && doc.documentElement) {
        new global.MutationObserver(function () {
          if (!S.locked) return;
          setTimeout(function () { try { ensureLocked(); } catch (e) {} }, 0);
        }).observe(doc.documentElement, { childList: true, subtree: true });
      }
    } catch (e) {}
  }

  global.OopsLimit = {
    version: '1.0',
    BASE_SEC: BASE_SEC, BONUS_SEC: BONUS_SEC, MAX_BONUS: MAX_BONUS, KID: KID,
    state: function () {
      return {
        date: S.date, loaded: S.loaded, offline: S.offline,
        watchedSec: Math.round(S.watchedSec), limitSec: S.limitSec, remainSec: Math.round(S.remainSec),
        bonus: S.bonus, korean: S.korean, math: S.math,
        locked: S.locked, checkedAt: S.checkedAt
      };
    },
    refresh: refresh
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
