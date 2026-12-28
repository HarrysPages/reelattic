const {start}=require('./lab.cjs'),{test}=require('node:test'),assert=require('node:assert/strict');
function both(name,fn,setup){
 for(const local of [false,true])test((local?'HTML':'Web')+' · '+name,async()=>{
  const env=await start(process.cwd(),local,setup);
  try{await fn(env)}finally{await env.finish()}
 });
}
both('storage blocked → no blind write',async({p})=>{
 assert.deepEqual(await p.evaluate(async()=>{
  await lab.addFiles([movie('A/a.mp4')]);
  return [lab.state.items.length,document.querySelector('#storageWarning').hidden,window.opens];
 }),[0,false,1]);
},p=>p.addInitScript(()=>{
 window.opens=0;
 IDBFactory.prototype.open=function(){window.opens++;const req={};queueMicrotask(()=>req.onblocked());return req};
}));
both('read abort after success → no partial restore',async({p,reload})=>{
 await p.evaluate(async()=>{await lab.addFiles([movie('A/a.mp4')]);localStorage.abortRead='1'});
 await reload();
 assert.deepEqual(await p.evaluate(()=>[lab.state.items.length,lab.persistence.readFailed]),[0,true]);
 await p.evaluate(()=>delete localStorage.abortRead);await reload();
 assert.equal(await p.evaluate(()=>lab.state.items.length),1);
},p=>p.addInitScript(()=>{
 if(!localStorage.abortRead)return;
 const orig=IDBObjectStore.prototype.getAll;
 IDBObjectStore.prototype.getAll=function(...args){
  const req=orig.apply(this,args);req.addEventListener('success',()=>this.transaction.abort());return req;
 };
}));
both('atomic import · new + replacement · put 1/2 · throw + abort · reload + retry',async({p,reload})=>{
 await p.evaluate(async()=>{
  await lab.addFiles([movie('Base/A.mp4')]);
  const a=lab.state.items[0];a.position=17;a.favorite=true;
  await lab.persistence.save(a);lab.setSort('reverse');
 });
 for(const change of [false,true])for(const mode of ['throw','abort'])for(const at of [1,2]){
  const result=await p.evaluate(async({change,mode,at})=>{
   const a=lab.state.items.find(i=>i.root==='Base'),root=change?'Base':'New';
   const files=[movie(root+'/A.mp4',500),movie(root+'/Sub/B.mp4')];
   const snap=()=>lab.state.items.map(i=>[i.key,i.sourceId,i.position,!!i.favorite,i.lastModified]);
   const before=snap(),disk=JSON.stringify(await lab.records());
   const args=[files,'',true,change?'Base':null,null,change?a.sourceId:null,null];
   const plan=lab.planImport(...args).next();
   if(!plan.done||plan.value.changes.length!==2||JSON.stringify(snap())!==JSON.stringify(before))throw Error('planning');
   const original=IDBObjectStore.prototype.put;let n=0;
   IDBObjectStore.prototype.put=function(...args){
    if(n<at&&++n===at){
     if(mode==='throw')throw Error('test');
     const req=original.apply(this,args);this.transaction.abort();return req;
    }
    return original.apply(this,args);
   };
   try{await lab.addFiles(...args)}finally{IDBObjectStore.prototype.put=original}
   const toast=document.querySelector('#toast');
   return [n,before,snap(),disk===JSON.stringify(await lab.records()),!toast.hidden&&toast.textContent.includes('nicht gespeichert'),files[0].file.lastModified];
  },{change,mode,at});
  assert.equal(result[0],at);assert.deepEqual(result[1],result[2]);assert.deepEqual(result.slice(3),[true,true,500]);
  await reload();
  assert.deepEqual(await p.evaluate(()=>[lab.state.sort,...lab.state.items.map(i=>[i.key,i.sourceId,i.position,!!i.favorite,i.lastModified])]),['reverse',...result[1]]);
  if(mode==='abort'&&at===2){
   await p.evaluate(async change=>{
    const a=lab.state.items.find(i=>i.root==='Base'),root=change?'Base':'New';
    await lab.addFiles([movie(root+'/A.mp4',500),movie(root+'/Sub/B.mp4')],'',true,change?'Base':null,null,change?a.sourceId:null);
   },change);await reload();
   assert.deepEqual(await p.evaluate(async()=>{
    const rows=await lab.records();
    return [lab.state.items.length,new Set(rows.map(i=>i.key)).size,rows.some(i=>i.file||i.url),rows.filter(i=>i.favorite).length];
   }),[change?5:3,change?5:3,false,1]);
  }
 }
});
both('two sources · overlapping refresh / pull / auto · switch, lock, revoke, abort, retry',async({p})=>{
 const result=await p.evaluate(async()=>{
  const {state:s,sessionFolders:sessions,storedFolders:stored}=lab;
  await lab.addFiles([movie('A/a.mp4'),movie('B/a.mp4')]);
  const [a,b]=s.items,events=[];
  a.favorite=true;a.position=23;await lab.persistence.save(a);
  let release,delay=true,fail=false;
  const dir={name:'A',async *values(){
   events.push('scan');if(fail)throw Error('offline');
   if(delay)await new Promise(r=>release=r);
   for(const name of ['a','b'])yield {kind:'file',name:name+'.mp4',getFile:()=>movie('A/'+name+'.mp4').file};
  }};
  sessions.set(a.sourceId,dir);
  const old=lab.requestRefresh();
  lab.pull();await lab.requestRefresh();await lab.autoConnect();
  lab.selectRoot('B');lab.selectRoot('A');release();await old;
  events.push('switch='+s.items.length);
  const next=lab.requestRefresh();s.locked=true;release();await next;s.locked=false;
  events.push('lock='+s.items.length);
  fail=true;await lab.requestRefresh();fail=false;
  window.showDirectoryPicker=()=>{events.push('cancel');throw new DOMException('cancel','AbortError')};
  await lab.requestRefresh();
  sessions.set(a.sourceId,dir);delay=false;await lab.requestRefresh();
  events.push('retry='+s.items.length);
  a.file=null;
  const handle={async queryPermission(){events.push('query');return new Promise(r=>release=r)},
   requestPermission(){events.push('prompt')},getFileHandle(){events.push('file');return {getFile:()=>movie('A/a.mp4').file}}};
  stored.set(a.sourceId,handle);
  const pending=lab.autoConnect();await lab.requestRefresh();lab.pull();
  lab.selectRoot('B');release('granted');await pending;
  if(a.file)throw Error('late file');
  const denied=lab.autoConnect();release('denied');await denied;
  const retry=lab.autoConnect();release('granted');await retry;
  return [events,!!a.file,a.favorite,a.position,b.file.name,s.items.length,lab.busy,lab.connecting];
 });
 console.log('refresh',result[0].join(' → '));
 assert.deepEqual(result,[['scan','switch=2','scan','lock=2','scan','cancel','scan','retry=3','query','query','query','file'],true,true,23,'a.mp4',3,false,false]);
});
both('deterministic projection · list, search, eight sorts, original order',async({p})=>{
 const results=await p.evaluate(async()=>{
  const {state:s}=lab;
  await lab.addFiles([movie('A/Ort/2.mp4'),movie('B/Ort/2.mp4'),movie('A/Ort/1.mp4')]);
  const keys=()=>s.items.map(i=>i.key).join();
  const original=keys();
  const order=[];
  for(const id of ['Reverse','Long','Short','Date','Old','Recent','Added','Name']){
   document.querySelector('#sort'+id).click();
   const data=lab.libraryIndex();
   const select=()=>lab.project(data,{...s,root:'A',folder:'A/Ort'},()=>0).matching.map(i=>i.name).join();
   const value=select();
   if(value!==select()||keys()!==original)throw Error('mutation');
   order.push(value);
  }
  lab.openFolder('A/Ort');
  const input=document.querySelector('#searchInput');input.focus();input.value='no-result';
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  const empty=!document.querySelector('#noResults').hidden;
  lab.goBack();
  return [order[0],order.at(-1),empty,s.folder,keys()===original];
 });
 assert.deepEqual(results,['2,1','1,2',true,null,true]);
});
both('same title · list, menu, player · delayed writes, failure and retry',async({p,reload})=>{
 const result=await p.evaluate(async()=>{
  const q=id=>document.getElementById(id);
  await lab.addFiles([movie('A/a.mp4'),movie('B/a.mp4')]);q('viewButton').click();
  const [a,b]=lab.state.items,storage=lab.persistence,original=storage.saveMany;
  const heart=lab.state.cards.get(a.id)[0].heart;
  let active=0,peak=0;const order=[];
  storage.saveMany=async(...args)=>{
   if(!args[3])return original(...args);
   const id=order.length;
   order.push(args[3].value);peak=Math.max(peak,++active);
   await new Promise(r=>setTimeout(r,[100,1,14,2][id]||1));
   active--;
   if(id===2)throw Error('forced');
   return original(...args);
  };
  const drain=async()=>{while(lab.pending)await new Promise(r=>setTimeout(r,5))};
  heart.click();heart.click();heart.click();await drain();
  const failed=!a.favorite&&heart.getAttribute('aria-pressed')==='false'&&q('toast').textContent.includes('nicht gespeichert');
  const card=heart.closest('.video-card');
  card.querySelector('.movie-more').click();q('actionFavorite').click();await drain();
  const success=a.favorite&&heart.isConnected&&heart.getAttribute('aria-pressed')==='true';
  card.querySelector('.movie-more').click();
  const menu=q('actionFavorite').getAttribute('aria-pressed');q('movieActions').close();
  const rows=await lab.records();
  lab.openPlayer(a);
  const player=q('playerFavorite').getAttribute('aria-pressed');
  q('playerFavorite').click();await drain();lab.closePlayer();
  return [order,peak,failed,success,menu,player,rows.filter(i=>i.favorite).length,!!b.favorite,!!document.querySelector('.favorite-shelf'),heart.isConnected];
 });
 assert.deepEqual(result,[[true,false,true,true,false],1,true,true,'true','true',1,false,false,true]);
 await reload();assert.deepEqual(await p.evaluate(()=>lab.state.items.map(i=>!!i.favorite)),[false,false]);
});
both('twenty preview, playback and source cycles · release blob URLs',async({p})=>{
 const result=await p.evaluate(async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const live=new Set(),create=URL.createObjectURL,revoke=URL.revokeObjectURL;
  URL.createObjectURL=file=>{const url=create(file);live.add(url);return url};
  URL.revokeObjectURL=url=>{live.delete(url);revoke(url)};
  await lab.addFiles([movie('A/a.mp4'),movie('B/b.mp4')]);
  for(let i=0;i<150&&!lab.state.items.every(v=>v.verified);i++)await wait(40);
  if(!lab.state.items.every(v=>v.poster))throw Error('no thumbnails');
  for(let i=0;i<20;i++){
   const item=lab.state.items[i%2];
   lab.selectRoot(item.root);
   const img=document.querySelector('.artwork');
   lab.startInlinePreview(item,img);await wait(50);
   if(!img.querySelector('video'))throw Error('no preview');
   lab.stopInlinePreview();lab.openPlayer(item);await wait(60);
   if(lab.state.currentVideo!==item)throw Error('no player');
   lab.closePlayer();
  }
  await wait(300);
  return [live.size,document.querySelectorAll('.inline-preview').length,lab.state.currentVideo];
 });
 assert.deepEqual(result,[0,0,null]);
});

// Do not inject a test adapter into the app. Hold an independent, real
// readwrite transaction until the next attempt to add a movie.
for(const local of [false,true])test((local?'HTML':'Web')+' · RA-024 · slow import, guarded selection, cancel, abort, retry and reload',async()=>{
 const {p,reload,finish}=await start(process.cwd(),local,null,true);
 const add=async name=>{
  await p.click('#addButton');
  const dialog=p.waitForEvent('filechooser');
  await p.click('#chooseFiles');
  await (await dialog).setFiles({name:name+'.mp4',mimeType:'video/mp4',buffer:require('node:fs').readFileSync('color.mp4')});
 };
 const titles=()=>p.locator('.video-title').allTextContents().then(v=>v.sort());
 const ready=async n=>p.waitForFunction(n=>document.querySelectorAll('.video-title').length===n,n);
 try{
  await add('A');await ready(1);
  await p.evaluate(()=>new Promise((resolve,reject)=>{
   const open=indexedDB.open('mediathek-lokal-katalog-v1');
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
    const db=open.result,tx=db.transaction('videos','readwrite'),os=tx.objectStore('videos');
    let running=true;window.releaseWrite=()=>{running=false};
    const pump=()=>{if(running)os.get('gate').onsuccess=pump};
    tx.oncomplete=()=>db.close();pump();resolve();
   };
  }));
  await add('B');await p.click('#addButton');
  const guarded=await p.evaluate(()=>!document.querySelector('#addDialog').open&&
   !document.querySelector('#toast').hidden&&document.querySelector('#toast').textContent.includes('Import'));
  if(!guarded){
   if(await p.locator('#addDialog').isVisible())await p.setInputFiles('#filesInput',{name:'C.mp4',mimeType:'video/mp4',buffer:Buffer.from('C')});
   await p.evaluate(()=>releaseWrite());await ready(2);await reload();
   throw Error('Selection not guarded. Reload: '+JSON.stringify(await titles()));
  }
  assert.deepEqual(await titles(),['A']);
  await p.evaluate(()=>releaseWrite());await ready(2);
  await p.click('#addButton');await p.waitForSelector('#addDialog');
  await p.keyboard.press('Escape');await p.waitForSelector('#addDialog',{state:'hidden'});
  assert.deepEqual(await titles(),['A','B']);
  await p.evaluate(()=>{
   const put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(record,...args){
    const req=put.call(this,record,...args);
    if(record.fileName==='C.mp4'){IDBObjectStore.prototype.put=put;this.transaction.abort()}
    return req;
   };
  });
  await add('C');
  await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('nicht gespeichert'));
  assert.deepEqual(await titles(),['A','B']);
  await add('C');await ready(3);await reload();
  assert.deepEqual(await titles(),['A','B','C']);
 }finally{await finish()}
});
