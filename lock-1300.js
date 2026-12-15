/* ============================================================
   🔒 2026-12-16 오후 1시까지 잠금 — 세연님 요청
   ------------------------------------------------------------
   · 이 스크립트를 넣은 페이지만 잠근다.
     (공부 앱 — 수학·영어·매일국어·영단어·신문 외 학습 앱과 apps.html — 에는 넣지 않았다)
   · 기기 시계를 바꿔도 풀리지 않는다. 시간을 아예 보지 않고 '무조건' 잠근다.
   · 오후 1시 해제: 이 파일 내용을 비우면(0바이트) 잠금이 곧바로 사라진다.
     script 태그는 그대로 두어도 된다 — 빈 파일은 아무 일도 하지 않는다.
   · 잠금 화면을 지우면 스스로 다시 붙고, 영상은 재생 즉시 멈춘다.
   ============================================================ */
(function () {
  'use strict';
  if (window.__lock1300) return;
  window.__lock1300 = true;

  var ID = 'lock1300';

  var CSS = '' +
    '#lock1300{position:fixed;left:0;top:0;right:0;bottom:0;width:100vw;height:100vh;' +
    'height:100dvh;z-index:2147483600;box-sizing:border-box;margin:0;padding:24px;' +
    'display:flex;align-items:center;justify-content:center;text-align:center;overflow:hidden;' +
    'background:linear-gradient(160deg,#FFE7C4 0%,#FFD3A5 46%,#FFC2D1 100%);color:#4A3226;' +
    'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",' +
    '"맑은 고딕","Noto Sans KR",system-ui,sans-serif;-webkit-tap-highlight-color:transparent;' +
    'touch-action:manipulation;isolation:isolate}' +
    '#lock1300 *{box-sizing:border-box}' +
    '#lock1300 .lk-wrap{width:100%;max-width:520px}' +
    '#lock1300 .lk-lock{font-size:clamp(54px,16vmin,104px);line-height:1;' +
    'filter:drop-shadow(0 8px 14px rgba(120,70,20,.18))}' +
    '#lock1300 .lk-t1{margin:18px 0 0;font-size:clamp(23px,6.2vmin,40px);line-height:1.28;' +
    'font-weight:900;letter-spacing:-.5px;color:#4A3226;word-break:keep-all}' +
    '#lock1300 .lk-t2{margin:14px 0 0;font-size:clamp(14px,3.6vmin,20px);font-weight:700;' +
    'line-height:1.45;color:#7A5238;word-break:keep-all}' +
    '#lock1300 .lk-t2 b{color:#C2410C}' +
    '#lock1300 .lk-t3{margin:12px 0 0;font-size:clamp(12px,3vmin,15px);line-height:1.5;' +
    'font-weight:600;color:#8A6C58;word-break:keep-all}' +
    '#lock1300 .lk-link{display:inline-block;margin-top:24px;padding:15px 26px;border-radius:999px;' +
    'background:#4A3226;color:#FFF7EC;text-decoration:none;font-weight:800;letter-spacing:-.2px;' +
    'font-size:clamp(14px,3.4vmin,18px);box-shadow:0 10px 22px rgba(74,50,38,.25)}' +
    '#lock1300 .lk-link:active{transform:scale(.97)}' +
    'html.lk-locked,body.lk-locked{overflow:hidden!important;overscroll-behavior:none!important;' +
    'height:100%!important;max-height:100%!important}';

  /* 공부 앱은 잠그지 않았다 — 잠금 화면에서 바로 갈 수 있게 링크만 둔다
     (독립 주소 /oopstube/ 에서도 같은 파일을 쓰므로 그때는 pokemon-quest 쪽으로 보낸다) */
  var appsHref = './apps.html';
  try {
    if (/\/oopstube\/(index\.html)?$/.test(location.pathname)) {
      appsHref = '../pokemon-quest/apps.html';
    }
  } catch (e) { }

  var CARD = '' +
    '<div class="lk-wrap">' +
    '<div class="lk-lock">🔒</div>' +
    '<h1 class="lk-t1">오늘 오후 1시까지<br>쉬는 시간이에요!</h1>' +
    '<p class="lk-t2"><b>2026년 12월 16일 오후 1시</b>에 다시 열려요</p>' +
    '<p class="lk-t3">엄마가 잠갔어요 · 공부 앱은 지금도 열려 있어요</p>' +
    '<a class="lk-link" href="' + appsHref + '">📱\uFE0F 공부 앱 열기</a>' +
    '</div>';

  var styleEl = null;

  function $(id) { return document.getElementById(id); }

  function ensureStyle() {
    if ($(ID + '-style')) return;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = ID + '-style';
      styleEl.appendChild(document.createTextNode(CSS));
    }
    (document.head || document.documentElement).appendChild(styleEl);
  }

  function setStyle(el, prop, val) {
    try { if (el.style[prop] !== val) el.style[prop] = val; } catch (e) { }
  }

  function stopMedia() {
    var m = document.querySelectorAll('video,audio');
    for (var i = 0; i < m.length; i++) {
      try { if (!m[i].paused) m[i].pause(); m[i].muted = true; } catch (e) { }
    }
    /* 유튜브·영상 임베드는 소리라도 나지 않게 비운다 */
    var f = document.querySelectorAll('iframe');
    for (var j = 0; j < f.length; j++) {
      var src = '';
      try { src = f[j].getAttribute('src') || ''; } catch (e) { }
      if (/youtu\.?be|youtube|videoplayback|\/video\//i.test(src)) {
        try { f[j].setAttribute('src', 'about:blank'); } catch (e) { }
      }
    }
  }

  function noFullscreen() {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(function () { });
      }
    } catch (e) { }
    try {
      if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    } catch (e) { }
  }

  function ensure() {
    var root = document.documentElement;
    if (!root) return;
    ensureStyle();
    var el = $(ID);
    if (!el) {
      el = document.createElement('div');
      el.id = ID;
      el.setAttribute('role', 'alertdialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', '오늘 오후 1시까지 쉬는 시간이에요');
      el.innerHTML = CARD;
      (document.body || root).appendChild(el);
    }
    try {
      if (!root.classList.contains('lk-locked')) root.classList.add('lk-locked');
      if (document.body && !document.body.classList.contains('lk-locked')) {
        document.body.classList.add('lk-locked');
      }
      setStyle(root, 'overflow', 'hidden');
      if (document.body) setStyle(document.body, 'overflow', 'hidden');
    } catch (e) { }
    noFullscreen();
    stopMedia();
  }

  /* 잠금 화면이 지워지면(스크립트로 지우거나 페이지가 화면을 갈아엎으면) 다시 붙인다 */
  function queueEnsure() {
    setTimeout(ensure, 0);
  }

  /* 잠금 화면 밖의 클릭·스크롤·키보드는 전부 막는다 */
  function insideLock(t) {
    while (t) {
      if (t.id === ID) return true;
      t = t.parentNode;
    }
    return false;
  }

  function block(e) {
    try {
      if (e.target && insideLock(e.target)) return;   /* 잠금 화면 안의 버튼은 그대로 동작 */
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    } catch (x) { }
  }

  var EVENTS = ['click', 'dblclick', 'auxclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup',
    'pointermove', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'wheel', 'mousewheel',
    'contextmenu', 'dragstart', 'selectstart', 'gesturestart', 'gesturechange', 'keydown',
    'keypress', 'keyup', 'beforeinput', 'input'];

  function wire() {
    for (var i = 0; i < EVENTS.length; i++) {
      document.addEventListener(EVENTS[i], block, true);
      window.addEventListener(EVENTS[i], block, true);
    }
    var plays = ['play', 'playing', 'fullscreenchange', 'webkitfullscreenchange'];
    for (var j = 0; j < plays.length; j++) {
      document.addEventListener(plays[j], function (e) {
        try { if (e.target && e.target.pause) { e.target.pause(); e.target.currentTime = 0; } } catch (x) { }
        noFullscreen();
        ensure();
      }, true);
    }
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) ensure();
    }, true);
  }

  /* 전체 화면·영상 재생 자체를 막는다 (전체 화면이 되면 잠금 화면이 가려지기 때문) */
  function lockApis() {
    try {
      var proto = window.Element && Element.prototype;
      if (proto && !proto.__lock1300Full) {
        if (typeof proto.requestFullscreen === 'function') {
          proto.requestFullscreen = function () {
            noFullscreen();
            return Promise.reject(new Error('locked'));
          };
        }
        if (typeof proto.webkitRequestFullscreen === 'function') {
          proto.webkitRequestFullscreen = function () { noFullscreen(); };
        }
        if (typeof proto.mozRequestFullScreen === 'function') {
          proto.mozRequestFullScreen = function () { noFullscreen(); };
        }
        proto.__lock1300Full = true;
      }
    } catch (e) { }
    try {
      var vp = window.HTMLVideoElement && HTMLVideoElement.prototype;
      if (vp && !vp.__lock1300Video) {
        if (typeof vp.webkitEnterFullscreen === 'function') {
          vp.webkitEnterFullscreen = function () { };
        }
        vp.__lock1300Video = true;
      }
    } catch (e) { }
    try {
      var mp = window.HTMLMediaElement && HTMLMediaElement.prototype;
      if (mp && !mp.__lock1300Play) {
        mp.play = function () {
          try { this.pause(); } catch (e) { }
          return Promise.reject(new Error('locked'));
        };
        mp.__lock1300Play = true;
      }
    } catch (e) { }
  }

  lockApis();
  wire();
  ensure();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ensure, true);
  }
  window.addEventListener('load', ensure);
  window.addEventListener('pageshow', ensure);
  window.addEventListener('resize', ensure);

  try {
    new MutationObserver(queueEnsure).observe(document.documentElement, {
      childList: true, subtree: true
    });
  } catch (e) { }

  setInterval(ensure, 800);
})();
