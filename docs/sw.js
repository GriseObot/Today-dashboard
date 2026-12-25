'use strict';

// 公開するファイルを変えたら、CHECKEDの全ファイルとここの版を、同じものに変える
const VERSION = '段階5-2';
const PREFIX = 'today-dashboard:';
const CACHE = PREFIX + VERSION;
// 中に版が書いてあるファイル。公開の直後は新旧がまざることがあるので、版がそろうまで切り替えない
const CHECKED = ['./', 'style.css', 'app.js', 'logic.js', 'data.js', 'import.js', 'timer.js', 'look.js'];
const FONTS = ['maru-500.woff2', 'maru-700.woff2', 'maru-num-500.woff2', 'maru-num-700.woff2'];
const OTHERS = ['manifest.webmanifest', 'scene.jpg', 'icon-180.png', 'icon-192.png', 'icon-512.png', ...FONTS];

async function download(file) {
  // 書体や絵は大きいので、変わっていなければ端末にあるものを使う
  const response = await fetch(new Request(file, { cache: CHECKED.includes(file) ? 'reload' : 'no-cache' }));
  if (!response.ok) throw new Error(`${file}を取得できません`);
  if (CHECKED.includes(file) && !(await response.clone().text()).includes(VERSION)) {
    throw new Error(`${file}がまだ古い版です`);
  }
  return [file, response];
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    // 全部そろってから保存する。失敗したら今の版のまま動き、次に開いたときにやり直す
    const files = await Promise.all([...CHECKED, ...OTHERS].map(download));
    const cache = await caches.open(CACHE);
    await Promise.all(files.map(([file, response]) => cache.put(file, response)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // 同じアカウントの別のページの分は消さない
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(request.mode === 'navigate' ? './' : request);
    return saved || fetch(request);
  })());
});
