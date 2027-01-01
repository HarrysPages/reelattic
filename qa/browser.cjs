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
both('read abort after success → no partial restore · RA-061 · library choice, PIN, same names, removal and reset',async({p,reload})=>{
 await p.evaluate(async()=>{await lab.addFiles([movie('A/a.mp4')]);lab.selectRoot('A');localStorage.abortRead='1'});
 await reload();
 assert.deepEqual(await p.evaluate(()=>[lab.state.items.length,lab.persistence.readFailed]),[0,true]);
 await p.evaluate(()=>delete localStorage.abortRead);await reload();
 assert.equal(await p.evaluate(()=>lab.state.items.length),1);
 assert.equal(await p.textContent('#libraryLabel'),'A');
 await checkLibraryRemoval(p,reload);
 await checkLibraryChoice(p,reload);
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

both('RA-031 · frame, focus, clear, filter, Enter and touch',async({p})=>{
 await p.evaluate(async()=>{
  await lab.addFiles([movie('A/Ort/1.mp4'),movie('A/Ort/2.mp4'),movie('B/3.mp4')]);
  lab.openFolder('A/Ort');lab.setSort('reverse');
 });
 const input=p.locator('#searchInput'),clear=p.locator('#clearSearch');
 const inspect=async(state,show,focused)=>{
  const result=await p.evaluate(()=>{
   const box=sel=>document.querySelector(sel).getBoundingClientRect();
   const a=box('#searchShell'),b=box('.action-group'),x=box('#clearSearch');
   return [innerWidth,a.height,b.height,a.top,b.top,x.width,x.height,document.activeElement.id,a.width,document.body.scrollWidth]
  });
  const [w,a,b,y,z,width,height,id,size,scroll]=result;
  const msg=state+' '+result;
  assert.equal(a,b,msg);assert.ok(a>=46 && scroll<=w,msg);
  if(w>600 || state==='closed')assert.equal(y,z,msg);
  if(state==='closed')assert.equal(size,a,msg);else assert.ok(size>a,msg);
  assert.equal(width,show?44:0,msg);assert.equal(height,show?44:0,msg);
  assert.equal(id==='searchInput',focused,msg);
 };
 for(const width of [320,375,390,430,600,601,740,741,820,1180]){
  await p.setViewportSize({width,height:width>900?820:970});
  await inspect('closed',false,false);await input.tap();await inspect('empty',false,true);
  await input.fill('Suchtext'.repeat(30));await inspect('typed',true,true);
  assert.equal(await clear.getAttribute('aria-label'),'Suchtext löschen');
  await clear.tap();await inspect('clear',false,true);
  await input.fill('1');await input.press('Enter');await inspect('return',true,false);
  await clear.tap();await inspect('clear after return',false,false);
  assert.deepEqual(await p.evaluate(()=>[lab.state.query,lab.state.folder,lab.state.sort,lab.state.cards.size]),['','A/Ort','reverse',2]);
  await input.tap();await input.press('Enter');
 }
});
async function openSettings(p){
 await p.click('#settingsButton');await p.waitForSelector('#backupExport');
}
async function preview(p,body){
 await p.setInputFiles('#backupFile',{name:'data.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(body))});
 await p.waitForSelector('#backupDialog[open]');
}
async function exportData(p){
 await p.click('#backupExport');
 const [file]=await Promise.all([p.waitForEvent('download'),p.click('#backupMain')]);
 assert.match(file.suggestedFilename(),/^ReelAttic_Favoriten_\d{4}-\d\d-\d\d.json$/);
 return JSON.parse(require('node:fs').readFileSync(await file.path(),'utf8'));
}
const flags=p=>p.evaluate(()=>[...lab.state.items].sort((a,b)=>a.folder.localeCompare(b.folder)).map(i=>!!i.favorite));
const closeSettings=p=>p.click('[data-close="settingsDialog"]');
const submit=async p=>{await p.click('#backupMain');await p.waitForSelector('#backupDialog',{state:'hidden'})};
both('RA-030 · offline backup, merge, duplicate, replace, failure and retry',async({p,reload})=>{
 await p.evaluate(async()=>{
  await lab.addFiles([movie('A/Ort/Film.mp4'),movie('B/Ort/Film.mp4'),movie('C/C.mp4')]);
  for(const item of lab.state.items.slice(0,2))await lab.toggleFavorite(item);
 });
 await openSettings(p);
 const data=await exportData(p);
 assert.equal(data.version,1);assert.equal(data.favorites.length,2);
 for(const ref of data.favorites)assert.deepEqual(Object.keys(ref).sort(),['folder','modified','path','size','source']);
 await closeSettings(p);
 await p.evaluate(async()=>{
  const [a,b,c]=lab.state.items;await lab.toggleFavorite(b);await lab.toggleFavorite(c);
  a.position=17;await lab.persistence.save(a);
 });
 await openSettings(p);
 data.favorites.push(data.favorites[0]);
 await preview(p,data);
 assert.equal(await p.textContent('#backupSummary'),'Neue Favoriten: 1\nBereits vorhanden: 1\nNoch nicht zugeordnet: 0');
 await p.click('#backupReplace');await p.click('#backupCancel');
 assert.deepEqual(await flags(p),[true,false,true]);
 for(const replace of [false,true]){
  await openSettings(p);
  await preview(p,data);
  if(replace)await p.click('#backupReplace');
  const before=await flags(p);
  await p.evaluate(()=>{
   const put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(record,...args){
    const req=put.call(this,record,...args);
    if(record.fileName==='Film.mp4'&&record.folder==='B/Ort'&&record.favorite===true||record.fileName==='C.mp4'&&record.favorite===false){IDBObjectStore.prototype.put=put;this.transaction.abort()}
    return req;
   };
  });
  await p.click('#backupMain');await p.waitForSelector('#backupFeedback:not(:empty)');
  assert.equal(await p.isVisible('#settingsDialog'),false);
  assert.equal(await p.evaluate(()=>document.activeElement.id),'backupTitle');
  assert.deepEqual(await flags(p),before);
  assert.deepEqual(await p.evaluate(async()=> (await lab.records()).filter(x=>x.fileName).map(r=>r.favorite).sort()),[...before].sort());
  await submit(p);assert.deepEqual(await flags(p),[true,true,!replace]);
 }
 assert.equal(await p.evaluate(()=>document.activeElement.id),'main');
 assert.equal(await p.locator('.favorite-shelf .video-card').count(),2);
 await reload();assert.deepEqual(await flags(p),[true,true,false]);
 assert.equal(await p.evaluate(()=>lab.state.items.find(x=>x.folder==='A/Ort').position),17);
});
both('RA-030 · invalid, ambiguous, missing, reconnect and restart',async({p,reload})=>{
 await openSettings(p);await p.click('#backupExport');await p.waitForSelector('#backupStatus:not(:empty)');
 await p.evaluate(async()=>{await lab.addFiles([movie('A/F.mp4')]);await lab.toggleFavorite(lab.state.items[0]);});
 const data=await exportData(p),ref=data.favorites[0];
 for(const invalid of [{...data,version:9},{...data,favorites:[]},{...data,favorites:[ref,{...ref,path:'../F.mp4'}]},{...data,favorites:[{...ref,pin:'0000'}]}]){
  await p.click('#backupImport');
  await p.setInputFiles('#backupFile',{name:'data.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(invalid))});
  await p.waitForFunction(()=>document.querySelector('#backupStatus').textContent.includes('kompatibel'));
  assert.equal(await p.isVisible('#backupDialog'),false);
 }
 await closeSettings(p);await p.evaluate(()=>lab.toggleFavorite(lab.state.items[0]));
 await reload();await openSettings(p);
 const missing={...ref,source:'unbound',folder:'B'};
 const conflict={...ref,source:'ambiguous',folder:'C'};
 const pack={...data,favorites:[ref,missing,conflict,{...conflict,source:'other'}]};
 await preview(p,pack);assert.ok(await p.isDisabled('#backupReplace'));
 await submit(p);assert.deepEqual(await flags(p),[false]);
 await reload();
 await p.evaluate(async()=>{
  await lab.addFiles([movie('A/F.mp4')],'',true,'A',null,lab.state.items[0].sourceId);
  for(const dir of ['B','C'])await lab.addFiles([movie(dir+'/F.mp4')]);
 });
 assert.deepEqual(await flags(p),[true,true,false]);
 await reload();assert.deepEqual(await flags(p),[true,true,false]);
 assert.equal(await p.evaluate(async()=> (await lab.records()).find(r=>r.refs).refs.length),2);
});
both('RA-030 · separate edition, offline, storage rollback, reset and lock',async({p,reload})=>{
 // Produce a real download in the opposite edition in a different profile.
 const other=await start(process.cwd(),!p.url().startsWith('file:'));
 let data;
 try{
  await other.p.evaluate(async()=>{
   await lab.addFiles([movie('A/a.mp4'),movie('B/b.mp4')]);
   for(const i of lab.state.items)await lab.toggleFavorite(i);
  });
  await openSettings(other.p);data=await exportData(other.p);
 }finally{await other.finish()}
 await p.evaluate(()=>lab.addFiles([movie('A/a.mp4')]));
 await p.context().setOffline(true);
 await openSettings(p);await preview(p,data);
 assert.match(await p.textContent('#backupSummary'),/Neue Favoriten: 1.*\n.*\nNoch nicht zugeordnet: 1/);
 await submit(p);assert.deepEqual(await flags(p),[true]);
 await p.context().setOffline(false);await reload();
 const saved=async()=>p.evaluate(async()=>(await lab.records()).filter(x=>x.refs).map(x=>x.refs));
 const prev=await saved();assert.equal(prev[0].length,1);
 await p.evaluate(()=>lab.addFiles([movie('C/c.mp4')]));
 await openSettings(p);
 const item={...data.favorites[0],folder:'C',path:'c.mp4'};
 for(const replace of [false,true]){
  const refs=replace?[item]:[item,{...item,folder:'D'}];
  await preview(p,{...data,favorites:refs});
  if(replace)await p.click('#backupReplace');
  await p.evaluate(()=>{
   const put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(r,...args){
    const req=put.call(this,r,...args);
    if(r.fileName==='c.mp4'&&r.favorite===true){IDBObjectStore.prototype.put=put;this.transaction.abort()}
    return req;
   };
  });
  await p.click('#backupMain');await p.waitForSelector('#backupFeedback:not(:empty)');
  assert.deepEqual(await saved(),prev);
  await reload();assert.deepEqual(await flags(p),[true,false]);assert.deepEqual(await saved(),prev);
  await openSettings(p);
  if(!replace){
   await p.evaluate(()=>lab.addFiles([movie('C/c.mp4')],'',true,'C',null,lab.state.items.find(x=>x.root==='C').sourceId));
  }
 }
 await p.click('#resetOpen');await p.click('#resetConfirm');await p.waitForSelector('#resetRestart');
 await reload();assert.deepEqual(await saved(),[]);assert.deepEqual(await flags(p),[]);
 await openSettings(p);await preview(p,data);
 await p.evaluate(()=>{
  localStorage['mediathek.pin']=JSON.stringify({version:1,digits:4,salt:[],hash:[]});
  Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
  document.dispatchEvent(new Event('visibilitychange'));
 });
 assert.ok(await p.isVisible('#lockDialog'));assert.equal(await p.isVisible('#backupDialog'),false);
 assert.deepEqual(await saved(),[]);
});
both('RA-030 · AK7 · merge returns focus to library after storage',async({p})=>{
 await startFocusTest(p);
 await p.tap('#backupMain');
 await p.waitForSelector('#backupDialog',{state:'hidden'});
 await expectLibrary(p);
 assert.deepEqual(await flags(p),[true]);
 assert.equal(await p.innerText('#toast'),'Favoriten gespeichert.');
 assert.ok((await p.evaluate(()=>focusTest.writeChecks.length))>0);
});
both('RA-030 · AK7 · replacement confirmation and cancellation',async({p})=>{
 await startFocusTest(p);
 await p.focus('#backupReplace');await p.keyboard.press('Enter');
 await p.waitForTimeout(100);
 assert.equal(await p.isVisible('#settingsDialog'),false);
 assert.equal(await p.isVisible('#backupDialog'),true);
 assert.equal(await p.evaluate(()=>document.activeElement.id),'backupTitle');
 assert.deepEqual(await flags(p),[false]);
 await p.tap('#backupCancel');await expectLibrary(p);
 assert.deepEqual(await flags(p),[false]);
});
async function startFocusTest(p){
 await p.evaluate(()=>lab.addFiles([movie('A/a.mp4')]));
 const data=await p.evaluate(()=>{
  const a=lab.state.items[0];
  return {format:'ReelAttic.favorites',version:1,favorites:[
   {source:a.sourceId,folder:'A',path:'a.mp4',size:a.size,modified:a.lastModified}]};
 });
 await openSettings(p);await preview(p,data);
 await p.evaluate(()=>{
  const settings=document.getElementById('settingsDialog');
  window.focusTest={badFocus:[],writeChecks:[]};
  document.addEventListener('focusin',e=>{
   if(settings.contains(e.target)||e.target.id==='settingsButton')focusTest.badFocus.push(e.target.id);
  },true);
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(row,...args){
   if(row.fileName==='a.mp4'&&row.favorite)focusTest.writeChecks.push(settings.open);
   return put.call(this,row,...args);
  };
 });
}
async function expectLibrary(p){
 await p.waitForTimeout(100);
 const result=await p.evaluate(()=>[document.getElementById('settingsDialog').open,
  document.getElementById('backupDialog').open,document.activeElement.id,focusTest.badFocus,focusTest.writeChecks.includes(true)]);
 assert.deepEqual(result,[false,false,'main',[],false]);
}
async function chooseLibrary(p,name){
 await p.click('#libraryButton');
 await p.getByRole('menuitemradio',{name,exact:true}).click();
}
async function checkLibraryChoice(p,reload){
 await p.evaluate(()=>lab.addFiles([movie('A/a.mp4'),movie('B/b.mp4')]));
 for(const label of ['A','B','Alle Mediatheken']){
  await chooseLibrary(p,label);
  await reload();
  assert.equal(await p.textContent('#libraryLabel'),label);
  assert.equal(await p.locator('.video-card').count(),label==='Alle Mediatheken'?2:1);
  assert.ok(await p.isVisible('#reconnectBar'));
  if(label!=='Alle Mediatheken')assert.equal(await p.textContent('#reconnectMessage'),label);
 }
 await chooseLibrary(p,'B');
 await openSettings(p);
 const pin=String(1000+Math.floor(Math.random()*9000));
 for(const field of await p.locator('#pinState input').all())await field.fill(pin);
 await p.waitForFunction(()=>!!localStorage['mediathek.pin']);
 await reload();
 assert.ok(await p.isVisible('#lockDialog'));
 assert.ok(!await p.isVisible('#reconnectBar'));
 await p.fill('#unlockPin',pin);
 await p.waitForSelector('#lockDialog',{state:'hidden'});
 assert.equal(await p.textContent('#libraryLabel'),'B');
 assert.equal(await p.textContent('#reconnectMessage'),'B');
}
async function checkLibraryRemoval(p,reload){
 await p.evaluate(()=>lab.addFiles([movie('X/a.mp4')]));
 await p.evaluate(()=>lab.addFiles([movie('X/b.mp4')]));
 await p.locator('#sourceOptions button').first().click();
 await p.waitForFunction(()=>lab.state.items.length===3);
 await chooseLibrary(p,'X (2)');
 const id=await p.evaluate(()=>lab.state.items.find(i=>i.fileName==='b.mp4').sourceId);
 const saved=()=>p.evaluate(()=>localStorage.getItem('mediathek.lastSource'));
 assert.equal(await saved(),id);
 await reload();
 assert.equal(await p.textContent('#libraryLabel'),'X (2)');
 await p.click('#libraryButton');await p.click('#libraryMenu .manage-option');
 await p.locator('#sourcesList .root-row').filter({hasText:'X (2)'}).locator('button').click();
 await p.click('#removeSource');
 await p.waitForFunction(()=>lab.state.items.length===2);
 assert.equal(await saved(),null);
 assert.equal(await p.textContent('#libraryLabel'),'Alle Mediatheken');
 await p.evaluate(id=>localStorage.setItem('mediathek.lastSource',id),id);
 await reload();
 assert.equal(await p.textContent('#libraryLabel'),'Alle Mediatheken');
 assert.equal(await saved(),null);
 await chooseLibrary(p,'X');
 assert.ok(await saved());
 await openSettings(p);await p.click('#resetOpen');await p.click('#resetConfirm');
 await p.waitForSelector('#resetRestart');
 assert.equal(await saved(),null);
 await reload();
 assert.ok(await p.isVisible('#emptyState'));
}
