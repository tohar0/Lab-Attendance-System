// Keep attendance, authentication and game responses out of offline storage.
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.mode !== 'navigate' || request.method !== 'GET' ||
      url.origin !== self.location.origin || url.pathname !== '/v3') return;
  event.respondWith(fetch(request).catch(() => new Response(
    `<!doctype html><html lang="ja"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>LAS | オフライン</title>
    <body style="background:#e8f0ed;color:#003b32;font:16px/1.8 system-ui;padding:12vh 8%">
    <strong>SRL　/　LAS</strong><h1>オフラインです</h1>
    <p>打刻には通信が必要です。接続が戻ったら、在室状況を確認してください。</p>
    <a style="display:inline-block;padding:12px 24px;background:#007662;color:white;border-radius:12px" href="/v3">再読み込み</a></body></html>`,
    {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});

self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('LAS ｜ 退室の確認', {
    body:'まだ研究室にいますか？ 帰った場合は、ここから退室時刻を修正できます。',
    icon:'/las/icon-192.png', tag:'las-exit'
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/v3'));
});
