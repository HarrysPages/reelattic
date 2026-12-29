// A closed list of app resources. Neither media nor user requests enter this cache.
const CACHE='mediathek-ipad-shell-180';
const urls=['index.html','app.css','app.js','reel-player.js','languages.js','catalog-model.js','offline.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','filmstreifen-16.png','filmstreifen-32.png','filmstreifen-48.png','filmstreifen-64.png'].map(file=>new URL(file,self.registration.scope).href);
const allowed=new Set(urls);
// The bootstrap cache stays stable. A new complete release is activated by a
// single pointer write. The network-only manifest is never served from cache.
const pointer=self.registration.scope+'.installed-shell';
const prefix='reelattic-bundle:'+self.registration.scope;
async function activeShell(){
  const initial=await caches.open(CACHE);
  const entry=await initial.match(pointer);
  if(!entry)return initial;
  const name=await entry.text();
  return name.startsWith(prefix)?caches.open(name):initial;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  // Keep the installed version until the user applies the update.
  const legacy=await cache.match(urls[0]);
  const additions=legacy?urls.filter(url=>url.includes('/filmstreifen-')):urls;
  await cache.addAll(additions.map(url=>new Request(url,{cache:'reload',credentials:'omit',redirect:'error'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()){
    if(key.startsWith('mediathek-ipad-shell-') && key!==CACHE)await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener('message',event=>{
  if(event.data!=='check-180' || !event.ports[0])return;
  event.waitUntil((async()=>{
    const cache=await activeShell();
    const entries=new Set((await cache.keys()).map(req=>req.url));
    for(const url of urls.filter(u=>u.includes('/filmstreifen-'))){
      if(!entries.has(url) && await (await caches.open(CACHE)).match(url))entries.add(url);
    }
    event.ports[0].postMessage(urls.every(u=>entries.has(u))?'mediathek-ready-180':'missing');
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const target=new URL(req.url);
  if(target.origin!==self.location.origin)return;
  if(target.searchParams.has('reelattic-install'))return;
  target.search='';target.hash='';
  const url=target.href===self.registration.scope?urls[0]:target.href;
  if(!allowed.has(url))return;
  event.respondWith((async()=>{
    const cache=await activeShell();
    // Older updaters only staged the original eleven files. The worker
    // also installs the four immutable tab icons in its bootstrap cache.
    const hit=await cache.match(url);
    if(hit)return hit;
    if(url.includes('/filmstreifen-')){
      const icon=await (await caches.open(CACHE)).match(url);
      if(icon)return icon;
    }
    return fetch(url);
  })());
});
