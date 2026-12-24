// A closed list of app resources. Neither media nor user requests enter this cache.
const CACHE='mediathek-ipad-shell-170';
const urls=['index.html','app.css','app.js','reel-player.js','languages.js','catalog-model.js','offline.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'].map(file=>new URL(file,self.registration.scope).href);
const allowed=new Set(urls);
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(urls.map(url=>new Request(url,{cache:'reload',credentials:'omit',redirect:'error'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()){
    if(key.startsWith('mediathek-ipad-shell-') && key!==CACHE)await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener('message',event=>{
  if(event.data!=='check-170' || !event.ports[0])return;
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    const entries=new Set((await cache.keys()).map(req=>req.url));
    event.ports[0].postMessage(urls.every(u=>entries.has(u))?'mediathek-ready-170':'missing');
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const target=new URL(req.url);
  if(target.origin!==self.location.origin)return;
  target.search='';target.hash='';
  const url=target.href===self.registration.scope?urls[0]:target.href;
  if(!allowed.has(url))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    return (await cache.match(url)) || fetch(url);
  })());
});
