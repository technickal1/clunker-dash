// Rust to Rocket offline support. The publish workflow replaces VERSION on each release so installed copies update.
const VERSION='rr-dev',CORE=['./','index.html','controller.html','link.js','fonts/baloo2.woff2','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>Promise.all(CORE.map(f=>c.add(f).catch(()=>{})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==VERSION).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
const put=(req,res)=>{if(res&&res.ok){const copy=res.clone();caches.open(VERSION).then(c=>c.put(req,copy)).catch(()=>{})}return res};
self.addEventListener('fetch',e=>{const req=e.request,u=new URL(req.url);if(req.method!=='GET'||u.origin!==location.origin)return;
  // pages: newest copy when online, saved copy when offline. Everything else: saved copy first.
  if(req.mode==='navigate')return e.respondWith(fetch(req).then(r=>put(req,r)).catch(()=>caches.match(req,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))));
  e.respondWith(caches.match(req).then(r=>r||fetch(req).then(r=>put(req,r))))});
