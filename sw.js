// JaScan offline support: keeps the app itself on the phone so it opens without internet.
const C='jascan-2.0.0';
const FILES=['./','index.html','manifest.webmanifest','icons/logo.jpg','icons/icon-180.png','icons/icon-192.png','icons/icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('jascan-')&&k!==C).map(k=>caches.delete(k)))));self.clients.claim()});
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);if(e.request.method!=='GET'||(u.origin!==location.origin&&!u.href.startsWith('https://www.gstatic.com/firebasejs/')))return; // AI, exchange-rate and cloud calls always go to the network; the Firebase program files are kept so the app opens offline
 // app files: try the network first so updates arrive, fall back to the saved copy when offline
 e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
