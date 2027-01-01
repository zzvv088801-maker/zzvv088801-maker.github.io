/*
 * AI 비밀방 — Web Share Target 전용 최소 서비스 워커
 *
 * 목적: 안드로이드 공유 목록에서 'AI 비밀방'으로 보낸 내용(POST /chat-share)만
 *       가로채서 Cache API('chat-share-inbox-v1')에 잠시 담아 두고
 *       /chat.html?shared=1 로 303 리다이렉트한다.
 *
 * 주의: 그 밖의 모든 요청(GET 페이지·API 호출·이미지 등)은 전혀 손대지 않는다.
 *       오프라인 캐시·프리캐시·라우팅 없음.
 */
var SHARE_ACTION_PATH = '/chat-share';
var SHARE_REDIRECT_URL = '/chat.html?shared=1';
var SHARE_CACHE_NAME = 'chat-share-inbox-v1';
var SHARE_MAX_FILES = 8;

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (!request || request.method !== 'POST') return;
  var url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname !== SHARE_ACTION_PATH) return;
  event.respondWith(handleShare(request));
});

function handleShare(request) {
  return request.formData().then(function (formData) {
    var title = safeString(formData.get('title'));
    var text = safeString(formData.get('text'));
    var url = safeString(formData.get('url'));
    var files = [];
    try {
      var all = formData.getAll('media');
      for (var i = 0; i < all.length && files.length < SHARE_MAX_FILES; i++) {
        var item = all[i];
        if (!item || typeof item === 'string') continue;
        if (typeof item.size === 'number' && item.size <= 0) continue;
        files.push(item);
      }
    } catch (e) {}

    var meta = {
      title: title,
      text: text,
      url: url,
      fileCount: files.length,
      savedAt: Date.now()
    };

    // 이전에 남아 있던 공유 데이터는 지우고 새로 담는다.
    return caches.delete(SHARE_CACHE_NAME).catch(function () {}).then(function () {
      return caches.open(SHARE_CACHE_NAME);
    }).then(function (cache) {
      var jobs = [
        cache.put('/__share_meta__', new Response(JSON.stringify(meta), {
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        }))
      ];
      files.forEach(function (file, idx) {
        var fileName = safeString(file.name) || ('shared-' + (idx + 1));
        var fileType = safeString(file.type) || 'application/octet-stream';
        var key = idx === 0 ? '/__share_file__' : ('/__share_file__' + idx);
        jobs.push(cache.put(key, new Response(file, {
          headers: {
            'Content-Type': fileType,
            'X-File-Name': encodeURIComponent(fileName),
            'X-File-Type': encodeURIComponent(fileType),
            'X-File-Size': String(file.size || 0)
          }
        })));
      });
      return Promise.all(jobs);
    });
  }).catch(function () {
    // 공유 데이터를 읽지 못해도 채팅방으로는 들어가게 한다.
  }).then(function () {
    return Response.redirect(SHARE_REDIRECT_URL, 303);
  });
}

function safeString(v) {
  if (v == null) return '';
  return String(v).trim();
}
