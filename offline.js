(() => {
  const panel=document.getElementById('offlineStatus');
  const appMode=navigator.standalone===true || window.matchMedia('(display-mode: standalone)').matches;
  const note=document.getElementById('installNote');
  const show=(msg,ok=false)=>{
    if(window.reelErasing)return;
    panel.textContent=msg;
    if(panel.dataset)panel.dataset.ready=ok?'yes':'no';
    if(!ok || !sessionStorageRead()){
      note.textContent=msg;
      note.hidden=false;
      if(ok)setTimeout(()=>{note.hidden=true;},9000);
    }
    if(ok)try{sessionStorage.setItem('mediathek.ready.180','yes');}catch{}
  };
  function sessionStorageRead(){try{return sessionStorage.getItem('mediathek.ready.180');}catch{return false;}}
  const unavailable=tr('offlineFail');
  // The 1.15.x installer only downloaded the original eleven shell files.
  // Wait for the worker that can serve the new tab icons before claiming readiness.
  async function ensureIcons(worker,registration){
    if(!registration.update || !('caches' in window))return;
    const cache=await caches.open('mediathek-ipad-shell-180');
    const icon=new URL('filmstreifen-32.png',location.href).href;
    const previous=worker.controller;
    if(await cache.match(icon))return;
    if(window.reelErasing)throw Error();
    await registration.update();
    if(worker.controller===previous){
      await new Promise((resolve,reject)=>{
        const done=()=>{clearTimeout(timer);resolve();};
        const timer=setTimeout(()=>{worker.removeEventListener('controllerchange',done);reject(Error());},9000);
        worker.addEventListener('controllerchange',done,{once:true});
      });
    }
    if(!await cache.match(icon))throw Error();
  }
  async function check(){
    if(window.reelErasing)return;
    if(!window.isSecureContext || !('serviceWorker' in navigator))return show(unavailable);
    const worker=navigator.serviceWorker;
    let timer=setTimeout(()=>show(unavailable),12000);
    try{
      const path=new URL('sw.js',location.href).href;
      let registration=await worker.getRegistration('./');
      if(window.reelErasing)return;
      if(!registration || registration.active?.scriptURL!==path){
        window.reelRegistration=worker.register('./sw.js',{scope:'./',updateViaCache:'none'});
        registration=await window.reelRegistration;
      }
      await worker.ready;
      if(!worker.controller)await new Promise(resolve=>worker.addEventListener('controllerchange',resolve,{once:true}));
      if(worker.controller?.scriptURL!==path)throw Error();
      await ensureIcons(worker,registration);
      const channel=new MessageChannel();
      channel.port1.onmessage=e=>{
        clearTimeout(timer);
        channel.port1.close();
        if(e.data!=='mediathek-ready-180')return show(unavailable);
        show(appMode?tr(location.hostname==='127.0.0.1'||location.hostname==='localhost'?'ready':'webReady'):tr('browserReady'),true);
      };
      worker.controller.postMessage('check-180',[channel.port2]);
    }catch{clearTimeout(timer);show(unavailable);}
  }
  window.addEventListener?.("languagechange",check);
  check();
})();

// An available release is separate from the installed shell. Checking never
// replaces a file or reloads a running player. Only the settings button installs.
(()=>{
  const by=id=>document.getElementById(id);
  const current=by('appVersion')?.textContent?.trim();
  if(!current || !window.isSecureContext || !('serviceWorker' in navigator)){
    if(current)by('updateStatus').textContent=tr('offlineFail');
    if(current)by('updateCheck').disabled=true;
    return;
  }
  const status=by('updateStatus'),button=by('updateCheck'),install=by('updateApply'),gear=by('settingsButton');
  const scope=new URL('./',location.href).href;
  const manifest=scope+'version.json',pointer=scope+'.installed-shell';
  const base='mediathek-ipad-shell-180',prefix='reelattic-bundle:'+scope;
  const files=['index.html','app.css','app.js','reel-player.js','languages.js','catalog-model.js','offline.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','filmstreifen-16.png','filmstreifen-32.png','filmstreifen-48.png','filmstreifen-64.png'];
  const versionRE=/^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
  const newer=(a,b)=>{
    const l=a.split('.').map(Number),r=b.split('.').map(Number);
    return (l[0]-r[0] || l[1]-r[1] || l[2]-r[2])>0;
  };
  let available='',busy=false,key='',lastCheck=0;
  const remember='reelattic.available:'+scope;
  try{
    const v=localStorage.getItem(remember);
    if(versionRE.test(v) && newer(v,current))available=v;
    else localStorage.removeItem(remember);
  }catch{}
  function display(){
    gear.dataset.update=available?'yes':'no';
    const label=tr('settings')+(available?' · '+tr('hasUpdate'):'');
    gear.setAttribute('aria-label',label);gear.title=label;
    button.disabled=install.disabled=busy;
    install.hidden=!available;
    status.textContent=[available?tr('hasUpdate')+' · '+available:'',key?tr(key):''].filter(Boolean).join(' — ');
  }
  async function get(url,signal){
    const res=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',signal});
    if(!res.ok)throw Error();
    return res;
  }
  async function fetchRelease(signal){
    const info=await (await get(manifest,signal)).json();
    if(!versionRE.test(info.version) || !files.every(name=>/^[a-f0-9]{64}$/.test(info.files?.[name])))throw Error();
    return info;
  }
  async function stage(info,signal){
    if(navigator.serviceWorker.controller?.scriptURL!==scope+'sw.js')throw Error();
    const cache=await caches.open(base),next=prefix+info.version;
    const active=await (await cache.match(pointer))?.text();
    if(active && active.startsWith(prefix) && newer(active.slice(prefix.length),info.version))throw Error();
    if(active===next)return;
    const bundle=await caches.open(next);
    await Promise.all(files.map(async name=>{
      // Versioned query bypasses the currently active app-shell fallback.
      const res=await get(scope+name+'?reelattic-install='+info.version,signal);
      const digest=await crypto.subtle.digest('SHA-256',await res.clone().arrayBuffer());
      const hex=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
      if(hex!==info.files[name])throw Error();
      await bundle.put(scope+name,res);
    }));
    if(signal.aborted || !(await (await bundle.match(scope+'index.html')).text()).includes('id="appVersion">'+info.version+'<'))throw Error();
    const stillActive=await (await cache.match(pointer))?.text();
    if(active!==stillActive && next!==stillActive)throw Error();
    await cache.put(pointer,new Response(next));
  }
  function rememberRelease(info){
    if(available && newer(available,info.version))throw Error();
    if(newer(info.version,current)){
      available=info.version;
      try{localStorage.setItem(remember,available);}catch{}
    }
  }
  function canCheckRelease(){
    return !window.reelErasing && !busy && !document.documentElement?.dataset?.demo;
  }
  function beginReleaseCheck(apply){
    if(apply)window.installingReelAttic=true;
    busy=true;lastCheck=Date.now();key=apply?'doingUpdate':'checkingUpdate';display();
  }
  async function run(apply=false){
    if(!canCheckRelease())return;
    beginReleaseCheck(apply);
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),apply?60000:12000);
    try{
      const info=await fetchRelease(abort.signal);
      if(window.reelErasing)return;
      rememberRelease(info);
      if(apply && available){
        await stage(info,abort.signal);
        location.reload();
        return;
      }
      key=available?'':'noUpdate';
    }catch{abort.abort();key=apply?'installError':'updateError';}
    finally{clearTimeout(timer);if(apply)window.installingReelAttic=false;}
    busy=false;display();
  }
  button.onclick=()=>run();install.onclick=()=>run(true);
  window.addEventListener('languagechange',display);
  const resume=()=>{if(!document.hidden && Date.now()-lastCheck>=300000)run();};
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('online',()=>run());
  window.setInterval(resume,1800000);
  run();
})();

// Demo media are optional. Only these nine named assets can enter this cache.
// Never pass a filename or URL from a personal library to the network.
(()=>{
const demoMedia = [
  {"asset": "demo-01.mp4", "folder": "Namibia", "name": "Deadvlei", "duration": 12, "date": "2026-01-25T00:00:00+00:00", "hash": "218cee8f1d5335ccd6b733e39d4cc4c3fb06dedc29c2346c80e9838a31134fb2"},
  {"asset": "demo-02.mp4", "folder": "Namibia", "name": "Etosha", "duration": 15, "date": "2026-01-08T00:00:00+00:00", "hash": "d93f0bc511dc827a71d020b4162f51a5d2823e8504b27a11b89ce59e79bd538e"},
  {"asset": "demo-03.mp4", "folder": "Namibia", "name": "Sossusvlei", "duration": 18, "date": "2026-01-17T00:00:00+00:00", "hash": "a684cd899491bdd703b80774a4b013f5f571db39ec77249d0bd0801ef03cb0fc"},
  {"asset": "demo-04.mp4", "folder": "Natur", "name": "Küste", "duration": 18, "date": "2026-01-15T00:00:00+00:00", "hash": "f37af646a2f48e95fd6e2bc8d02f60d91c38af6a103e0bdcea6ec0caf8696ff6"},
  {"asset": "demo-05.mp4", "folder": "Natur", "name": "Wald", "duration": 12, "date": "2026-01-23T00:00:00+00:00", "hash": "c81cbf18da93f2c062a98f51b9f7fb027e6766c31e87bc5905108a69e5ecc962"},
  {"asset": "demo-06.mp4", "folder": "Natur", "name": "Wasserfall", "duration": 15, "date": "2026-01-06T00:00:00+00:00", "hash": "6eead1a9cdc9392382ab6a49513fa0917b5e034bc8c28fcddbe438bdd64bdbf9"},
  {"asset": "demo-07.mp4", "folder": "Südtirol", "name": "Karersee", "duration": 18, "date": "2026-01-18T00:00:00+00:00", "hash": "8a266d3b92431ab803f2045e33231908befb0a863683e46cbf1fc890b6a60807"},
  {"asset": "demo-08.mp4", "folder": "Südtirol", "name": "Seceda", "duration": 15, "date": "2026-01-09T00:00:00+00:00", "hash": "49129c9b5bcf0b8204e567f3ac1e8544807029c009722cff99c0ce20aba0577b"},
  {"asset": "demo-09.mp4", "folder": "Südtirol", "name": "Seiser Alm", "duration": 12, "date": "2026-01-26T00:00:00+00:00", "hash": "feea6412f979d9b5108454ff23ed2b96af7a5004a83b705f3ff5a5d94a5b8e5a"}
];
  async function verified(response,hash){
    if(!response?.ok)return null;
    const bytes=await response.arrayBuffer();
    const sum=await crypto.subtle.digest('SHA-256',bytes);
    const hex=Array.from(new Uint8Array(sum),n=>n.toString(16).padStart(2,'0')).join('');
    return hex===hash?bytes:null;
  }
  window.reelDemoWrites=new Set();
  window.loadDemoMovies=async signal=>{
    if(window.reelDemoEnabled!==true || signal.aborted)throw Error('Demo unavailable');
    const scope=new URL('./',location.href).href;
    let cache;
    try{cache=await caches.open('reelattic-demo-v1:'+scope);}catch{}
    return Promise.all(demoMedia.map(async ({asset,folder,name,duration,date,hash})=>{
      const url=scope+asset;
      let bytes;
      try{bytes=await verified(await cache?.match(url),hash);}catch{}
      if(!bytes){
        const res=await fetch(url,{signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
        bytes=await verified(res,hash);
        if(!bytes)throw Error('Incomplete demo asset');
        if(!signal.aborted && cache){
          let write;
          try{
            write=cache.put(url,new Response(bytes,{headers:{'Content-Type':'video/mp4'}}));
            window.reelDemoWrites.add(write);await write;
          }catch{}finally{window.reelDemoWrites.delete(write);}
        }
      }
      const file=new File([bytes],name+'.mp4',{type:'video/mp4',lastModified:Date.parse(date)});
      return {demo:true,id:asset,key:'demo:'+asset,file,url:null,sourceId:'demo:'+folder,
        sourceName:folder,root:folder,folder,folderName:folder,fromFolder:true,name,
        fileName:file.name,size:file.size,lastModified:file.lastModified,duration,
        poster:'',position:0,previewRequested:false};
    }));
  };
})();

// Restrict the reset to this installation. Other sites on the same origin keep their data.
window.eraseOfflineData=async()=>{
  const scope=new URL('./',location.href).href;
  const key='reelattic.available:'+scope;
  let failed=false;
  try{localStorage.removeItem(key);if(localStorage.getItem(key)!==null)failed=true;}catch{failed=true;}
  async function unregisterOwnWorker(){
    await window.reelRegistration;
    if('serviceWorker' in navigator){
      const worker=await navigator.serviceWorker.getRegistration(scope);
      if(worker?.scope===scope && [worker.active,worker.waiting,worker.installing].some(x=>x?.scriptURL===scope+'sw.js')){
        if(!await worker.unregister())failed=true;
      }
    }
  }
  async function clearShell(name){
    const cache=await caches.open(name);
    for(const req of await cache.keys()){
      const url=new URL(req.url);
      if(url.href.startsWith(scope) && /^(index\.html|\.installed-shell|filmstreifen-(16|32|48|64)\.png|icon-(180|192|512)\.png|manifest\.webmanifest|app\.css|(app|catalog-model|reel-player|offline|languages)\.js)$/.test(url.href.slice(scope.length))){
        if(!await cache.delete(req))failed=true;
      }
    }
    if(!(await cache.keys()).length)await caches.delete(name);
  }
  async function clearCaches(){
    if('caches' in window){
      await Promise.allSettled([...window.reelDemoWrites]);
      const versions=['12','13','14','15','16','161','162','163','170','180'];
      const shells=versions.map(tag=>'mediathek-ipad-shell-'+tag);
      const bundle='reelattic-bundle:'+scope;
      for(const name of await caches.keys()){
        if(shells.includes(name)){
          await clearShell(name);
        }else if(name==='reelattic-demo-v1:'+scope ||
          (name.startsWith(bundle) && /^\d+\.\d+\.\d+$/.test(name.slice(bundle.length)))){
          if(!await caches.delete(name))failed=true;
        }
      }
    }
  }
  try{await unregisterOwnWorker();}catch{failed=true;}
  try{await clearCaches();}catch{failed=true;}
  if(failed)throw Error('Could not clear offline storage');
};
