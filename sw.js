// Clunker Dash offline support. The publish workflow replaces VERSION on each release.
// Everything is fetched fresh when online (so a new page never runs with an old script) and from the saved copy offline.
const VERSION='rr-dev',FILES=['./','index.html','game.js','gfx.js','split-bench.js','economy.js','roads.js','roads-more.js','roads-sky.js','cars.js','garage-art.js','garage.js','extras.js','qr.js','link.js','cast.js','controller.html','start.html','pad/index.html','music.mp3','fonts/baloo2.woff2','fonts/kanit-title.woff2','fonts/FasterOne-Regular.ttf','manifest.webmanifest','controller.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png','sfx/boing.mp3','sfx/whoosh.mp3','sfx/splash.mp3','sfx/boost.mp3','sfx/drive.wav','sfx/wind.wav',...[0,1,2,3,4,5,6].map(i=>'thumbs/road-'+i+'.jpg')];
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>Promise.all(FILES.map(f=>c.add(new Request(f,{cache:'reload'})).catch(()=>{})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==VERSION).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const req=e.request,u=new URL(req.url);if(req.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith(fetch(req).then(r=>{if(r.ok){const copy=r.clone();caches.open(VERSION).then(c=>c.put(req,copy)).catch(()=>{})}return r})
    .catch(()=>caches.match(req,{ignoreSearch:true}).then(r=>r||(req.mode==='navigate'?caches.match('index.html'):Response.error()))))});
