/* Service Worker：离线缓存 + 本地通知 */
const CACHE = 'item-keeper-v18';
const ASSETS = [
  './', './index.html', './styles.css',
  './js/app.js', './js/db.js', './js/knowledge.js', './js/recipes.js', './js/nutrition.js',
  './manifest.webmanifest', './assets/app/icon-192.png', './assets/app/icon-512.png',
   './assets/app/icon.svg', './assets/items/pocket-tissue.svg', './assets/items/yellow-carrot.png', './assets/app/basket.png', './assets/app/categories.png', './assets/items/daily.png', './assets/items/wardrobe.png',
  './assets/items/veg.png', './assets/items/fruit.png', './assets/items/protein.png', './assets/items/pantry.png', './assets/items/care.png', './assets/items/home.png', './assets/items/tools.png', './assets/recipes/dishes.png',
  './assets/items/essentials.png', './assets/items/greens.png', './assets/items/plants.png', './assets/items/orchard.png', './assets/items/grains.png', './assets/items/market.png', './assets/items/kitchen.png', './assets/items/clean.png', './assets/items/personal.png', './assets/items/staples.png', './assets/items/house.png', './assets/items/special.png',
  './assets/recipes/dish-4.png', './assets/recipes/dish-7.png', './assets/recipes/dish-5.png', './assets/items/tea.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('item-keeper-v') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || e.request.cache === 'no-store') return;
  if (/\/(?:dish-\d+\.png|ocr\/[^/]+)$/.test(url.pathname)) {
    // 菜品图集和本地识别组件按需缓存，不拖慢首次安装。
    e.respondWith(caches.open(CACHE).then(async cache => {
      const hit = await cache.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) await cache.put(e.request, res.clone()).catch(() => {});
      return res;
    }));
    return;
  }
  // 网络优先：保证每次部署更新都能拿到最新文件；离线时回退缓存
  e.respondWith(
    fetch(e.request).then(resp => {
      if (!resp.ok) return resp;
      const copy = resp.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      return resp;
    }).catch(() => caches.match(e.request))
  );
});

// 接收主线程发来的本地通知请求
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'notify') {
    const d = e.data.payload || {};
    self.registration.showNotification(d.title || '小满提醒', {
      body: d.body || '',
      icon: './assets/app/icon.svg',
      badge: './assets/app/icon.svg',
      tag: d.tag || 'ik-reminder',
      renotify: true
    });
  }
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cls => {
    for (const c of cls) if ('focus' in c) return c.focus();
    if (self.clients.openWindow) return self.clients.openWindow('./index.html');
  }));
});
