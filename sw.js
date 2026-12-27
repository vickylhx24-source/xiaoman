/* Service Worker：离线缓存 + 本地通知 */
const CACHE = 'item-keeper-v54';
const ASSETS = [
  './js/fflate.js?v=54','./js/stockbook.js?v=54',
  './assets/items/leisure.webp',
  './assets/app/fridge.webp',
  './assets/items/wanglaoji.webp','./assets/items/wahaha-ad.webp','./assets/items/assam.webp',
  './js/spaces.js?v=54', './assets/app/spaces.webp',
  './', './index.html', './styles.css?v=54',
  './js/app.js?v=54', './js/db.js?v=54', './js/knowledge.js?v=54', './js/recipes.js?v=54', './js/nutrition.js?v=54',
  './manifest.webmanifest', './assets/app/icon-192.png', './assets/app/icon-512.png',
   './assets/app/icon.svg', './assets/items/pocket-tissue.svg', './assets/items/yellow-carrot.webp', './assets/app/basket.webp', './assets/app/categories.webp', './assets/items/daily.webp', './assets/items/wardrobe.webp',
  './assets/items/veg.webp', './assets/items/fruit.webp', './assets/items/protein.webp', './assets/items/pantry.webp', './assets/items/care.webp', './assets/items/home.webp', './assets/items/tools.webp', './assets/recipes/dishes.webp',
  './assets/items/camera.webp', './assets/items/essentials.webp', './assets/items/greens.webp', './assets/items/plants.webp', './assets/items/orchard.webp', './assets/items/grains.webp', './assets/items/market.webp', './assets/items/kitchen.webp', './assets/items/clean.webp', './assets/items/personal.webp', './assets/items/staples.webp', './assets/items/house.webp', './assets/items/special.webp',
  './assets/recipes/dish-4.webp', './assets/recipes/dish-7.webp', './assets/recipes/dish-5.webp', './assets/items/tea.webp'
];

self.addEventListener('message',event=>{
  if(event.data?.type!=='repair-gallery' || !event.ports[0]) return;
  const port=event.ports[0];
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    const files=new Set(ASSETS.filter(p=>p.endsWith('.webp')||p.endsWith('tissue.svg')));
    for(let i=1;i<=7;i++) files.add('./assets/recipes/dish-'+i+'.webp');
    let repaired=0,failed=0,checked=0;
    async function valid(response,path) {
      if(!response?.ok || !response.headers.get('content-type')?.startsWith('image/')) return false;
      try {
        const blob=await response.blob();
        if(path.endsWith('.svg')) return (await blob.text()).includes('<svg');
        if(typeof createImageBitmap!=='function') return blob.size>0;
        const bmp=await createImageBitmap(blob);bmp.close();return true;
      } catch {return false;}
    }
    for(const path of files) {
      try {
        if(!await valid(await cache.match(path),path)){
          const fresh=await fetch(path,{cache:'reload',signal:AbortSignal.timeout?.(10000)});
          if(!await valid(fresh.clone(),path)) throw Error();
          await cache.put(path,fresh);
          repaired++;
        }
      } catch {failed++;}
      port.postMessage({checked:++checked,total:files.size,repaired,failed});
    }
  })().catch(()=>port.postMessage({error:true})));
});

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const isPicture = path => path.startsWith('./assets/');
    await cache.addAll(ASSETS.filter(path=>!isPicture(path)));
    const queue = ASSETS.filter(isPicture);
    // 单张图下载失败不影响应用安装，其余图片仍可离线使用。
    async function download() {
      while (queue.length) {
        const path = queue.shift();
        try {
          const response = await fetch(path,{signal:AbortSignal.timeout?.(15000)});
          if (response.ok && response.headers.get('content-type')?.startsWith('image/')) await cache.put(path,response);
        } catch { /* 下次访问时再请求 */ }
      }
    }
    await Promise.all(Array.from({length:4},download));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('item-keeper-v') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || e.request.cache === 'no-store') return;
  if (url.searchParams.has('diag') || url.searchParams.has('retry')) return;
  if (url.pathname.includes('/assets/') || /\/ocr\/[^/]+$/.test(url.pathname)) {
    // 本版本已缓存的图集直接读取，缺失时按需补齐。
    e.respondWith(caches.open(CACHE).then(async cache => {
      const hit = await cache.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok && (!url.pathname.includes('/assets/') || res.headers.get('content-type')?.startsWith('image/'))) await cache.put(e.request, res.clone()).catch(() => {});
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
