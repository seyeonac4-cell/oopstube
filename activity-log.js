/* ============================================================
   📊 activity-log.js — 게임·영상 이용 기록 수집 (2026-12-17)
   ------------------------------------------------------------
   아이들이 게임을 하거나 영상을 본 시간을 Firebase RTDB
     family-lim-7660/activityLog/{YYYY-MM-DD}/{kid}/{sid}
   에 세션 단위로 남깁니다.
   (통계 화면: mini-apps/kids-activity-stats/app.py)

   · 세션 하나 = 레코드 하나(PUT). 30초마다, 그리고 화면을 끄거나
     페이지를 떠날 때(visibilitychange·pagehide, keepalive:true) 저장합니다.
     읽고-더하고-쓰기 없이 세션 칸에 PUT만 하므로 기기가 여러 대여도 겹치지 않아요.
   · 네트워크·오프라인·Firebase 오류는 전부 삼켜서 게임·영상 실행에
     아무 영향도 주지 않습니다.
   · 화면이 꺼져 있는 동안(document.hidden) 받은 초는 세지 않습니다.

   레코드
     공통: { k:'g'|'v', sec(초), at(시작 ms), up(마지막 ms) }
     게임: { k:'g', id, n(이름) }
     영상: { k:'v', a(앱), vid, n(제목), c(채널/폴더) }

   쓰는 법
     ActivityLog.logGame(gameId, gameName, kid, seconds)      // 이어서 누적
     ActivityLog.logVideo(appId, videoId, title, channel, kid, seconds)
     ActivityLog.trackGame(gameId, gameName, kid, opts)       // 화면 보이는 동안 1초씩
     ActivityLog.getKid(defaultKid)  ActivityLog.pageGame()  ActivityLog.flush()
   ============================================================ */
(function (global) {
  'use strict';
  if (global.ActivityLog) return;

  var ROOT = 'https://pokemon-quest-lim-default-rtdb.asia-southeast1.firebasedatabase.app/family-lim-7660/activityLog';
  var FLUSH_MS = 30000;
  var KIDS = { yunjin: 1, hyungwon: 1 };
  var ADULTS = { mom: 1, dad: 1 };

  /* 파일 이름 → 게임 id·이름 (게임 오락실 18종 + 티니핑) */
  var PAGES = {
    'marble.html':       { id: 'marble',       name: '세계여행 부루마블' },
    'duo-arcade.html':   { id: 'duo-arcade',   name: '2인용 마주보기 오락실' },
    'matchstick.html':   { id: 'matchstick',   name: '성냥개비 퍼즐' },
    'snake.html':        { id: 'snake',        name: '지렁이 대결' },
    'pacman.html':       { id: 'pacman',       name: '팩맨 미로' },
    'memory-match.html': { id: 'memory-match', name: '같은 그림 찾기' },
    'suika.html':        { id: 'suika',        name: '수박게임' },
    'pinball.html':      { id: 'pinball',      name: '핀볼 벽돌깨기' },
    'bungeoppang.html':  { id: 'bungeoppang',  name: '붕어빵 타이쿤' },
    'burger.html':       { id: 'burger',       name: '햄버거 타이쿤' },
    'tanghulu.html':     { id: 'tanghulu',     name: '탕후루 달인' },
    'fashion-codi.html': { id: 'fashion-codi', name: '패션 코디 & 쇼핑' },
    'kart-race.html':    { id: 'kart-race',    name: '피클 카트 월드' },
    'piano.html':        { id: 'piano',        name: '터치 피아노' },
    'block-world.html':  { id: 'block-world',  name: '블록 월드' },
    'grow-garden.html':  { id: 'grow-garden',  name: '그로우 어 가든' },
    'dress-up.html':     { id: 'dress-up',     name: '드레스 투 임프레스' },
    'world-3d.html':     { id: 'world-3d',     name: '3D 가족 마을' },
    'teenieping.html':   { id: 'teenieping',   name: '형원이 티니핑' }
  };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function lsGet(k) { try { return global.localStorage.getItem(k); } catch (e) { return null; } }

  function normKid(v) {
    if (!v) return null;
    v = String(v).trim().toLowerCase();
    if (v === 'yunjin' || v === '윤진') return 'yunjin';
    if (v === 'hyungwon' || v === 'hyeongwon' || v === '형원') return 'hyungwon';
    if (v === 'mom' || v === '엄마') return 'mom';
    if (v === 'dad' || v === '아빠') return 'dad';
    if (v === 'unknown') return 'unknown';
    return null;
  }
  function urlWho() {
    try {
      var q = new URLSearchParams(global.location.search || '');
      return normKid(q.get('who') || q.get('kid'));
    } catch (e) { return null; }
  }
  /* ?who= → 이 기기에서 마지막에 고른 아이 → 없으면 앱 성격에 맞는 기본값 */
  function getKid(def) {
    var u = urlWho();
    if (u && (KIDS[u] || ADULTS[u])) return u;
    var keys = ['lim_active_kid', 'lim:gamesWho', 'pq:kid'];
    for (var i = 0; i < keys.length; i++) {
      var v = normKid(lsGet(keys[i]));
      if (v && KIDS[v]) return v;
    }
    var d = normKid(def);
    if (d && (KIDS[d] || ADULTS[d] || d === 'unknown')) return d;
    return 'unknown';
  }
  function pageGame() {
    try {
      var p = String(global.location.pathname || '').split('/').pop();
      return PAGES[p] || null;
    } catch (e) { return null; }
  }
  function visible() {
    try { return !global.document || !global.document.hidden; } catch (e) { return true; }
  }

  /* ---------------- 지금 세션 ---------------- */
  var S = { sid: '', kind: '', key: '', kid: '', date: '', sec: 0, at: 0, up: 0, lastPush: 0, dirty: false, meta: {}, timer: 0 };

  function newSid() {
    return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function startSession(kind, key, kid) {
    S.sid = newSid();
    S.kind = kind; S.key = key; S.kid = kid; S.date = today();
    S.sec = 0; S.at = Date.now(); S.up = S.at; S.lastPush = 0; S.dirty = false; S.meta = {};
  }
  function payload() {
    var o = {};
    if (S.kind === 'g') {
      o.k = 'g'; o.id = S.meta.id || S.key; o.n = S.meta.name || '';
    } else {
      o.k = 'v'; o.a = S.meta.app || ''; o.vid = S.meta.vid || '';
      o.n = S.meta.title || ''; o.c = S.meta.channel || '';
    }
    o.sec = Math.max(1, Math.round(S.sec));
    o.at = S.at;
    o.up = Date.now();
    return o;
  }
  function push(keepalive) {
    if (!S.sid || !(S.sec >= 1)) return;
    var url = ROOT + '/' + S.date + '/' + S.kid + '/' + S.sid + '.json';
    var body;
    try { body = JSON.stringify(payload()); } catch (e) { return; }
    S.lastPush = Date.now();
    S.dirty = false;
    try {
      if (typeof global.fetch !== 'function') return;
      var p = global.fetch(url, {
        method: 'PUT',
        body: body,
        keepalive: !!keepalive,
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store'
      });
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
  function flush(keepalive) {
    try { push(!!keepalive); } catch (e) {}
  }
  function checkFlush() {
    try {
      if (!S.sid || !S.dirty) return;
      if (Date.now() - S.lastPush >= FLUSH_MS) push(false);
    } catch (e) {}
  }

  function record(kind, key, kid, meta, seconds) {
    try {
      seconds = Number(seconds);
      if (!isFinite(seconds) || seconds <= 0) return false;
      if (seconds > 600) seconds = 600;
      if (!visible()) return false;
      var k = normKid(kid) || 'unknown';
      var d = today();
      if (!S.sid || S.kind !== kind || S.key !== key || S.kid !== k || S.date !== d) {
        flush(true);
        startSession(kind, key, k);
      }
      S.meta = meta;
      S.sec += seconds;
      S.up = Date.now();
      S.dirty = true;
      if (!S.timer) S.timer = global.setInterval(checkFlush, 5000);
      if (S.lastPush && S.up - S.lastPush >= FLUSH_MS) push(false);
      return true;
    } catch (e) { return false; }
  }

  /* 페이지를 떠날 때 — keepalive 로 마지막 값을 남긴다 */
  try {
    global.addEventListener('pagehide', function () { flush(true); });
    global.addEventListener('beforeunload', function () { flush(true); });
    if (global.document && global.document.addEventListener) {
      global.document.addEventListener('visibilitychange', function () {
        try { if (global.document.hidden) flush(true); } catch (e) {}
      });
    }
  } catch (e) {}

  global.ActivityLog = {
    version: '1.0',
    today: today,
    getKid: getKid,
    pageGame: pageGame,
    /* 게임 플레이 seconds 만큼 누적 (같은 게임이면 이어서, 다른 게임이면 새 세션) */
    logGame: function (gameId, gameName, kid, seconds) {
      try {
        if (!gameId) return false;
        return record('g', String(gameId), kid, { id: String(gameId), name: String(gameName || '') }, seconds);
      } catch (e) { return false; }
    },
    /* 영상 시청 seconds 만큼 누적 (같은 영상이면 이어서, 다른 영상이면 새 세션) */
    logVideo: function (appId, videoId, title, channel, kid, seconds) {
      try {
        if (!videoId) return false;
        var a = String(appId || 'video');
        var v = String(videoId);
        return record('v', a + '|' + v, kid,
          { app: a, vid: v, title: String(title || ''), channel: String(channel || '') }, seconds);
      } catch (e) { return false; }
    },
    /* 화면이 보이는 동안 1초씩 자동 기록. opts.active() 가 false 인 동안은 쉼.
       돌려받는 함수를 부르면 멈추고 마지막 값을 저장합니다. */
    trackGame: function (gameId, gameName, kid, opts) {
      opts = opts || {};
      var iv = global.setInterval(function () {
        try {
          if (!visible()) return;
          if (typeof opts.active === 'function' && !opts.active()) return;
          var k = (typeof kid === 'function') ? kid() : kid;
          global.ActivityLog.logGame(gameId, gameName, k, 1);
        } catch (e) {}
      }, 1000);
      return function () { try { global.clearInterval(iv); flush(true); } catch (e) {} };
    },
    flush: flush,
    /* 확인용 */
    state: function () { return { sid: S.sid, kind: S.kind, key: S.key, kid: S.kid, date: S.date, sec: Math.round(S.sec) }; }
  };
})(window);
