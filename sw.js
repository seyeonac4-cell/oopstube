/* 웁스튜브 OopsTube 전용 서비스 워커
 * 범위(scope): /oopstube/  — 2026-12-12 독립 앱 배포
 *
 * 원칙
 *  - 앱 껍데기(HTML·목록 데이터·설치 스크립트·아이콘)만 담아 둔다.
 *  - 영상은 유튜브 임베드라서 어차피 인터넷이 필요하므로 캐시하지 않는다.
 *  - 온라인이면 항상 네트워크에서 새 파일을 받고(Network-First), 오프라인일 때만
 *    마지막으로 본 화면을 보여 준다. 그래서 영상 목록을 고쳐도 폰에서 옛 화면에
 *    묶이는 일이 없다.
 *  - 같은 출처(seyeonac4-cell.github.io)의 다른 경로(/pokemon-quest/ 등)는 절대
 *    가로채지 않는다.
 */
const CACHE_NAME = 'oopstube-shell-v6';   /* v6: 2026-12-19 웁스튜브 일일 20분 제한(oops-limit.js) 추가 */

/* 오프라인에서도 '앱이 열리게' 하는 최소 껍데기 — 전부 상대경로(sw.js 위치 기준) */
const SHELL_FILES = [
  './',
  './index.html',
  './lock-1300.js',
  './oopstube-data.js',
  './activity-log.js',
  './oops-limit.js',
  './pwa-install.js',
  './manifest.json',
  './assets/oopstube/oopstube-icon-180.png',
  './assets/oopstube/oopstube-icon-192.png',
  './assets/oopstube/oopstube-icon-512.png',
  './assets/oopstube/oopstube-icon-512-maskable.png'
];

const BASE = new URL('./', self.location).pathname;            // '/oopstube/'
const SHELL_URLS = SHELL_FILES.map(function (p) { return new URL(p, self.location).href; });
const SHELL_PATHS = {};
SHELL_URLS.forEach(function (u) { SHELL_PATHS[new URL(u).pathname] = u; });

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      // 하나가 실패해도 설치는 끝나게 파일별로 담는다
      return Promise.all(SHELL_URLS.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (n) {
        if (n !== CACHE_NAME && n.indexOf('oopstube-shell-') === 0) return caches.delete(n);
      }));
    }).then(function () { return self.clients.claim(); })
      .then(function () {
        /* 🔒 잠금(lock-1300.js) 배포 직후: 이미 열어 둔 화면은 한 번 새로 고쳐
           옛 캐시(잠금 없는 화면)로 계속 보는 일을 막는다 */
        return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
          list.forEach(function (c) {
            try {
              if (new URL(c.url).pathname.indexOf(BASE) === 0 && c.navigate) {
                c.navigate(c.url).catch(function () { });
              }
            } catch (e) { }
          });
        });
      })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;        // 폰트·유튜브 썸네일 등 외부는 손대지 않는다
  if (url.pathname.indexOf(BASE) !== 0) return;           // /oopstube/ 밖(다른 앱)은 그대로 네트워크

  const isDoc = req.mode === 'navigate' || req.destination === 'document';
  const canon = SHELL_PATHS[url.pathname];
  if (isDoc) { event.respondWith(networkFirst(req, SHELL_PATHS[BASE] || SHELL_URLS[1])); return; }
  if (!canon) return;
  event.respondWith(networkFirst(req, canon));
});

/* 네트워크 우선 + 실패 시 캐시 폴백 (쿼리 스트링은 무시) */
function networkFirst(req, canonUrl) {
  return caches.open(CACHE_NAME).then(function (cache) {
    return fetch(req).then(function (res) {
      if (res && res.ok) {
        const copy = res.clone();
        cache.put(canonUrl, copy).catch(function () {});
      }
      return res;
    }).catch(function () {
      return cache.match(canonUrl, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        return cache.match(req, { ignoreSearch: true }).then(function (hit2) {
          if (hit2) return hit2;
          return offlineResponse(req);
        });
      });
    });
  });
}

function offlineResponse(req) {
  const isDoc = req.mode === 'navigate' || req.destination === 'document';
  if (isDoc) {
    return new Response(
      '<!doctype html><html lang="ko"><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>오프라인 · 웁스튜브</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;' +
      'font-family:system-ui,\'Apple SD Gothic Neo\',\'Malgun Gothic\',sans-serif;background:#FFFFFF;color:#0F0F0F;text-align:center">' +
      '<div><div style="font-size:44px">📴</div><p style="font-size:18px;font-weight:800;margin:12px 0 6px">인터넷이 없어요</p>' +
      '<p style="font-size:14px;color:#606060;margin:0;line-height:1.6">웁스튜브 영상은 인터넷이 있어야 나와요.<br>' +
      '와이파이나 데이터를 켜고 다시 열어 주세요.</p></div></body></html>',
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
  return new Response('offline', { status: 504, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
