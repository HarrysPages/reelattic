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
    if(ok)try{sessionStorage.setItem('mediathek.ready.170','yes');}catch{}
  };
  function sessionStorageRead(){try{return sessionStorage.getItem('mediathek.ready.170');}catch{return false;}}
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
        if(e.data!=='mediathek-ready-170')return show(unavailable);
        show(appMode?tr(location.hostname==='127.0.0.1'||location.hostname==='localhost'?'ready':'webReady'):tr('safariReady'),true);
      };
      worker.controller.postMessage('check-170',[channel.port2]);
    }catch{clearTimeout(timer);show(unavailable);}
  }
  window.addEventListener?.("languagechange",check);
  check();
})();
