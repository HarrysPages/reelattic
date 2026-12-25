(() => {
  const panel=document.getElementById('offlineStatus');
  const appMode=navigator.standalone===true || window.matchMedia('(display-mode: standalone)').matches;
  const note=document.getElementById('installNote');
  const show=(msg,ok=false)=>{
    panel.textContent=msg;
    if(!ok || !sessionStorageRead()){
      note.textContent=msg;
      note.hidden=false;
      if(ok)setTimeout(()=>{note.hidden=true;},9000);
    }
    if(ok)try{sessionStorage.setItem('mediathek.ready.180','yes');}catch{}
  };
  function sessionStorageRead(){try{return sessionStorage.getItem('mediathek.ready.180');}catch{return false;}}
  const unavailable=tr('offlineFail');
  async function check(){
    if(!window.isSecureContext || !('serviceWorker' in navigator))return show(unavailable);
    const worker=navigator.serviceWorker;
    let timer=setTimeout(()=>show(unavailable),12000);
    try{
      const path=new URL('sw.js',location.href).href;
      let registration=await worker.getRegistration('./');
      if(!registration || registration.active?.scriptURL!==path){
        registration=await worker.register('./sw.js',{scope:'./',updateViaCache:'none'});
      }
      await worker.ready;
      if(!worker.controller)await new Promise(resolve=>worker.addEventListener('controllerchange',resolve,{once:true}));
      if(worker.controller?.scriptURL!==path)throw Error();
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
  const files=['index.html','app.css','app.js','reel-player.js','languages.js','catalog-model.js','offline.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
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
  async function run(apply=false){
    if(busy)return;
    busy=true;lastCheck=Date.now();key=apply?'doingUpdate':'checkingUpdate';display();
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),apply?60000:12000);
    try{
      const info=await fetchRelease(abort.signal);
      if(available && newer(available,info.version))throw Error();
      if(newer(info.version,current)){
        available=info.version;
        try{localStorage.setItem(remember,available);}catch{}
      }
      if(apply && available){
        await stage(info,abort.signal);
        location.reload();
        return;
      }
      key=available?'':'noUpdate';
    }catch{abort.abort();key=apply?'installError':'updateError';}
    finally{clearTimeout(timer);}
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
