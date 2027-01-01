import {createReelPlayer} from './reel-player.js';
import {isVideo, pathParts, stamp, collectFolders, matchItems, searchText, formatTime, makePreviewSegments, catalogKey, catalogRecord, restoreRecord, compareCatalogVideos} from './catalog-model.js';

const $ = id => document.getElementById(id);
const state = {demo:null,favorites:false,items:[],root:null,folder:null,query:'',history:[],view:'grid',size:'medium',theme:'system',batches:0,serial:0,posterQueue:[],posterRunning:0,cards:new Map(),currentVideo:null,toastTimer:null,locked:false,storageAvailable:null,restoring:true};
const store = {
  get(key,fallback='') { try { return localStorage.getItem('mediathek.'+key) ?? fallback; } catch { return fallback; } },
  set(key,value) { if(window.reelErasing)return false;try { localStorage.setItem('mediathek.'+key,value);return true; } catch { return false; } },
  del(key) { if(window.reelErasing)return;try { localStorage.removeItem('mediathek.'+key); } catch {} }
};
// Catalogue data, thumbnails and optional directory references only. Never store File or video bytes.
const persistence = (() => {
  let opening,readFailed=false;
  let writes = Promise.resolve();
  function open() {
    if(window.reelErasing)return Promise.resolve(null);
    if (opening) return opening;
    opening = new Promise(resolve => {
      if (!('indexedDB' in window)) { resolve(null); return; }
      let request; let finished=false;
      const timeout=setTimeout(()=>finish(null),3000);
      function finish(db){
        if(finished){if(db)db.close();return;}
        finished=true;clearTimeout(timeout);resolve(db);
      }
      try { request = indexedDB.open('mediathek-lokal-katalog-v1', 1); }
      catch { finish(null); return; }
      request.onupgradeneeded = () => { const db=request.result; if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos',{keyPath:'key'}); };
      request.onsuccess = () => {
        const db=request.result;
        db.onversionchange=()=>{db.close();otherWindowReset();};
        finish(db);
      };
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    });
    return opening;
  }
  async function load() {
    const db=await open();state.storageAvailable=!!db;
    readFailed=!db && 'indexedDB' in window;
    if(!db)return [];
    return new Promise(resolve => {
      let finished=false;
      const timeout=setTimeout(()=>finish([],false),8000);
      function finish(records,ok){if(finished)return;finished=true;clearTimeout(timeout);readFailed=!ok;state.storageAvailable=ok;resolve(records);}
      try { const tx=db.transaction('videos','readonly'); const request=tx.objectStore('videos').getAll();
        tx.onabort=tx.onerror=()=>finish([],false);
        request.onsuccess=()=>{tx.oncomplete=()=>finish(Array.isArray(request.result)?request.result:[],true);};
        request.onerror=()=>finish([],false);
      } catch { finish([],false); }
    });
  }
  function publishFavorites(change){
    if(!change)return;
    if(change.values){
      for(const [item,value] of change.values)item.favorite=value;
      waitingFavorites=change.waiting;
    }else change.item.favorite=change.value;
  }
  // Patch only favorite bits, preserving the latest poster and playback position.
  function patchFavorites(target,change,tx){
    backupTransaction=tx;
    for(const [item,value] of change.values){
      const read=target.get(item.key);
      read.onsuccess=()=>{
        if(!change.valid() || !read.result || stamp(read.result)!==stamp(item))return tx.abort();
        try{target.put({...read.result,favorite:value});}catch{tx.abort();}
      };
    }
  }
  function writeBatch(db,records,removed,favoriteChange){
    return new Promise(resolve=>{
      let tx;
      const fail=()=>resolve(false);
      try{
        tx=db.transaction('videos','readwrite');
        tx.onabort=tx.onerror=fail;
        tx.oncomplete=()=>{
          publishFavorites(favoriteChange);
          resolve(true);
        };
        const target=tx.objectStore('videos');
        if(favoriteChange?.values)patchFavorites(target,favoriteChange,tx);
        for(const key of removed)target.delete(key);
        for(const record of records)target.put(record);
      }catch{
        // Synchronous exceptions (e.g. DataCloneError) do not roll back earlier puts.
        try{tx?.abort();}catch{}
        fail();
      }
    });
  }
  function saveMany(items,removed=[],markers=[],favoriteChange=null) {
    items=items.filter(i=>!i.detached && !i.demo);
    const records=items.map(catalogRecord).concat(markers);
    writes=writes.then(async()=>{
      if(readFailed || window.reelErasing || (favoriteChange?.values && !favoriteChange.valid()))return false;
      const db=await open();if(!db)return false;
      for(let i=0;i<items.length;i++){
        records[i].favorite=favoriteChange ? favoriteChange.value : !!items[i].favorite;
      }
      return writeBatch(db,records,removed,favoriteChange);
    }).catch(()=>false);
    return writes;
  }
  function save(item) { return saveMany([item]); }
  function clear() {
    writes=writes.then(async()=>{
      const db=await open();if(!db)return false;
      return new Promise(resolve=>{try{const tx=db.transaction('videos','readwrite');tx.objectStore('videos').clear();tx.oncomplete=()=>resolve(true);tx.onerror=()=>resolve(false);tx.onabort=()=>resolve(false);}catch{resolve(false);}});
    });
    return writes;
  }
  // Some engines cannot clone directory handles. Keep them out of catalogue transactions.
  function directory(id,handle){
    writes=writes.then(async()=>{
      const db=await open();if(!db)return false;
      return new Promise(resolve=>{
        try{
          const tx=db.transaction('videos','readwrite');
          tx.objectStore('videos').put({key:'directory:'+id,sourceId:id,handle});
          tx.oncomplete=()=>resolve(true);tx.onerror=tx.onabort=()=>resolve(false);
        }catch{resolve(false);}
      });
    });
    return writes;
  }
  async function destroy(){
    await writes;
    const db=await opening;
    db?.close?.();
    opening=null;
    if(!('indexedDB' in window))return;
    return new Promise((resolve,reject)=>{
      const req=indexedDB.deleteDatabase('mediathek-lokal-katalog-v1');
      req.onerror=req.onblocked=()=>reject(Error('Catalogue busy'));
      req.onsuccess=()=>resolve();
    });
  }
  return {load,save,saveMany,clear,directory,destroy,get readFailed(){return readFailed;}};
})();
const el = (tag,className,text) => {const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
const icon = (id,cls='') => {const e=document.createElementNS('http://www.w3.org/2000/svg','svg');if(cls)e.setAttribute('class',cls);e.setAttribute('aria-hidden','true');const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#'+id);e.append(use);return e;};
const toast = msg => {const t=$('toast');t.textContent=msg;t.hidden=false;clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>t.hidden=true,4500);};
let keyboardNavigation=false;
document.addEventListener('keydown',e=>{
  if(e.key==='Tab')document.documentElement.dataset.keyboardSearch='1';
  if(['Tab','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Escape','Enter',' '].includes(e.key))keyboardNavigation=true;
},true);
function blurTap(){
  const active=document.activeElement;
  if(!keyboardNavigation && active?.tagName==='BUTTON')active.blur();
}
const showDialog = d => {
  if(d.open)return;
  blurTap();
  d.showModal();
  // Avoid the browser's default first-button focus, including on repeated opens.
  const neutral=d.querySelector('[autofocus]');
  if(neutral && !neutral.disabled && !neutral.hidden && document.activeElement!==neutral)
    neutral.focus({preventScroll:true});
  if(d.id==='lockDialog' || d.id==='deviceDialog' || d.id==='settingsDialog')schedulePinViewport();
};
const closeDialog = d => {if (d.open){d.close();blurTap();}};
function installSettings() {
  const value=store.get('sort');state.sort=Object.hasOwn(sortModes,value)?value:'name';
  closeSort();syncSort();
  state.theme=['system','light','dark'].includes(store.get('theme','system'))?store.get('theme','system'):'system';
  state.view=['grid','list'].includes(store.get('view','grid'))?store.get('view','grid'):'grid';
  state.size=['small','medium','large'].includes(store.get('size','medium'))?store.get('size','medium'):'medium';
  applySettings();
}
function applySettings() {
  document.documentElement.dataset.theme=state.theme;
  const dark=state.theme==='dark'||(state.theme==='system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.querySelector?.('meta[name=theme-color]')?.setAttribute('content',state.currentVideo || dark?'#000000':'#f4f4f5');
  document.documentElement.dataset.size=state.size;
  document.querySelectorAll('[data-theme]').forEach(x=>{if(x.tagName==='BUTTON') x.setAttribute('aria-pressed',String(x.dataset.theme===state.theme));});
  document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.view===state.view)));
  document.querySelectorAll('[data-size]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.size===state.size)));
  $('viewButton').setAttribute('aria-label',state.view==='grid'?tr('listView'):tr('gridView'));
  $('viewButton').replaceChildren(icon(state.view==='grid'?'list':'grid'));
}
function setView(value) {state.view=value;if(!state.demo)store.set('view',value);applySettings();render();}
function presentAdd(){
  if(state.demo)return demoNotice();
  if(selectionBusy())return;
  showDialog($('addDialog'));
}
// Display roots are unique local labels. Only the source ID and the path within
// that source identify a movie. Never infer the parent path from a folder name.
let sourceSerial=0,pendingImport=null;
function allocateSource(name,labels){
  let root=name,n=2;
  while(labels.has(root))root=name+' ('+(n++)+')';
  labels.add(root);
  const sourceId=window.crypto?.randomUUID?.() || ('src:'+Date.now()+':'+(++sourceSerial)+':'+Math.random().toString(36).slice(2));
  return {root,sourceId,sourceName:name};
}
function pathInSource(item){
  return item.folder===item.root?item.fileName:item.folder.slice(item.root.length+1)+'/'+item.fileName;
}
function describeOriginal(f){
  const n=f.size;
  if(!Number.isFinite(n))return f.fileName??f.name;
  const bytes=new Intl.NumberFormat(locale,{style:'unit',unit:'byte'}).format(n);
  return (f.fileName??f.name)+' · '+bytes;
}
function indexSource(item,folders,sources){
  const {sourceId,sourceName,root}=item;
  if(!folders.has(sourceName))return;
  if(!sources.has(sourceId))sources.set(sourceId,{sourceId,sourceName,root,files:new Map()});
  const known=sources.get(sourceId).files;
  if(!item.archived || !known.has(pathInSource(item)))known.set(pathInSource(item),item);
}
function sourceInventory(folders,loose){
  const sources=new Map(),singles=new Map(),unbound=new Map(),labels=new Set();
  // Index only the requested names and metadata. No file data is read.
  for(const file of loose)singles.set(stamp(file),[]);
  for(const item of state.items){
    labels.add(item.root);
    if(singles.size && !item.archived)singles.get(stamp(item))?.push(item);
    if(!hasFolder(item)){
      if(folders.size){
        const key=stamp(item);
        if(!unbound.has(key))unbound.set(key,[]);
        unbound.get(key).push(item);
      }
      continue;
    }
    indexSource(item,folders,sources);
  }
  const ordered=[...sources.values()].sort((a,b)=>folderSort.compare(a.root,b.root));
  return {sources:ordered,singles,unbound,labels};
}
function fileQuestion(file,possible,destination=''){
  const rows=possible.slice().sort((a,b)=>folderSort.compare(a.folder,b.folder)).map(i=>({
    title:tr(destination?'adoptFile':'sameFile',hasFolder(i)?i.folder:displayFolder(i.root)),value:i,
    detail:i.position>0?tr('savedAt',formatTime(i.position)):describeOriginal(i)
  }));
  return {title:'fileClash',name:file.name,explanation:destination?'adoptExplain':'fileExplain',
    incoming:destination||describeOriginal(file),extra:'extraFile',rows};
}
function cancelImport(){
  pendingImport=null;
  closeDialog($('sourceDialog'));$('sourceOptions').replaceChildren();
  $('sourceIncoming').textContent='';$('sourceExplanation').textContent='';
}
$('sourceCancel').onclick=cancelImport;
$('sourceDialog').addEventListener('cancel',e=>{e.preventDefault();cancelImport();});
$('sourceDialog').addEventListener('close',()=>{
  if(!$('sourceDialog').open){pendingImport=null;void autoConnect();}
});
function presentConflict(question){
  const panel=$('sourceOptions'),dialog=$('sourceDialog');
  panel.replaceChildren();
  $('sourceTitle').textContent=tr(question.title);
  $('sourceExplanation').textContent=tr(question.explanation,question.name);
  $('sourceIncoming').textContent=question.incoming;
  function option(label,detail,choice){
    const button=el('button','option-button');
    button.type='button';
    const copy=el('span');copy.append(el('strong','',label));
    if(detail)copy.append(el('small','',detail));
    button.append(copy);
    button.onclick=()=>{
      if(!pendingImport || pendingImport.question!==question || state.locked)return;
      const plan=pendingImport.plan;
      pendingImport=null;
      continueImport(plan,choice);
    };
    panel.append(button);
  }
  if(question.extra==='extraFolder')option(tr(question.extra),'',null);
  for(const row of question.rows)option(row.title,row.detail,row.value);
  if(question.extra==='extraFile')option(tr(question.extra),'',null);
  showDialog(dialog);dialog.scrollTop=0;$('sourceTitle').focus({preventScroll:true});
}
function continueImport(plan,answer){
  if(state.locked || state.currentVideo){cancelImport();return;}
  let step=plan.next(answer);
  while(!step.done && step.value.confirmation){
    if(!confirm(step.value.confirmation))return cancelImport();
    step=plan.next(true);
  }
  if(!step.done){
    pendingImport={plan,question:step.value};
    presentConflict(step.value);return;
  }
  cancelImport();
  if(step.value?.error)return toast(step.value.error);
  if(step.value)return commitImport(step.value);
}
function sourceRow(source,files,refresh,relink){
  let same=0,changed=0,sample=null;
  for(const [path,file] of files){
    const saved=source.files.get(path);
    if(!saved)continue;
    if(stamp(saved)===stamp(file))same++;else changed++;
    if(!sample || saved.position>0)sample=saved;
  }
  sample??=source.files.values().next().value;
  const details=[tr('matches',same,source.files.size),describeOriginal(sample)];
  if(sample.position>0)details.push(tr('savedAt',formatTime(sample.position)));
  if(changed && !relink)details.push(tr('resetCount',changed));
  return {title:tr(refresh?'refreshSource':'linkSource',source.root),detail:details.join(' · '),value:source};
}
// Resolve the complete selection before any mutation. A cancelled question also
// discards earlier answers, proposed removals and any uncommitted file references.
function validRelative(name,parts,file){
  return !!name && !parts.some(p=>!p || p==='.' || p==='..') && parts.at(-1)===file.name;
}
function collectEntry(folders,loose,entry){
  const file=entry.file||entry;
  if(!isVideo(file))return true;
  const relative=entry.relative || file.webkitRelativePath || '';
  if(!relative.includes('/')){loose.add(file);return true;}
  const parts=relative.split('/'),name=parts.shift();
  if(!validRelative(name,parts,file))return false;
  if(!folders.has(name))folders.set(name,new Map());
  const files=folders.get(name),path=parts.join('/');
  if(files.has(path) && files.get(path)!==file)return false;
  files.set(path,file);
  return true;
}
function exactFiles(source,files){
  if(!files.size)return false;
  for(const [path,file] of files)if(source.files.get(path)?.file!==file)return false;
  return true;
}
function unchangedSource(source,files,relink){
  if(!relink?.sourceId || source.sourceId!==relink.sourceId || !files.size || files.size!==source.files.size)return false;
  for(const [path,file] of files){
    const item=source.files.get(path);
    if(!item || item.archived || stamp(item)!==stamp(file))return false;
  }
  return true;
}
function folderQuestion(name,files,candidates,{refreshing,relink}){
  const first=files.values().next().value;
  return {title:relink?'linkWhich':refreshing?'refreshWhich':'folderClash',name,
    explanation:refreshing?'refreshExplain':'folderExplain',
    incoming:first?describeOriginal(first):tr('none'),extra:refreshing?null:'extraFolder',
    rows:candidates.map(s=>sourceRow(s,files,refreshing && !relink,relink))};
}
function* chooseSource(name,files,candidates,ctx){
  if(ctx.knownId)return candidates[0];
  const exact=candidates.find(s=>exactFiles(s,files));
  if(exact || !candidates.length)return exact;
  if(candidates.length===1){
    if(ctx.refreshing && !files.size)return candidates[0];
    if(!ctx.handle && unchangedSource(candidates[0],files,ctx.relink))return candidates[0];
  }
  return yield folderQuestion(name,files,candidates,ctx);
}
function* proposeAdoption(file,path,{unbound,claimed,inFolders}){
  const matches=unbound.get(stamp(file))||[];
  const possible=matches.filter(i=>!claimed.has(i) && (i.file===file || !inFolders.has(i.file)));
  const exact=possible.filter(i=>i.file===file);
  if(exact.length===1)return exact[0];
  if(possible.length)return yield fileQuestion(file,possible,path);
}
function skipEntry(ctx,existing,file){
  if(ctx.relink && (!existing || existing.file || stamp(existing)!==stamp(file)))return true;
  return existing?.file===file && !existing.failures && !ctx.refreshing;
}
function* planFolder(ctx,name,files){
  const active=state.folder?.split('/')[0] || state.root;
  const candidates=ctx.sources.filter(s=>s.sourceName===name && (!ctx.knownId || s.sourceId===ctx.knownId));
  if(ctx.refreshing && (!candidates.length || (active && !candidates.some(s=>s.root===active))))return false;
  const selected=yield* chooseSource(name,files,candidates,ctx);
  const source=selected||allocateSource(name,ctx.labels);
  if(ctx.refreshing && !ctx.relink)yield* planMissing(ctx,source,files);
  yield* planFolderFiles(ctx,source,files);
  return true;
}
function* planMissing(ctx,source,files){
  ctx.refreshRoot=source.root;
  for(const [path,item] of source.files)if(!files.has(path) && !item.unavailable)ctx.removed.push(item);
  if(ctx.removed.length)yield {confirmation:tr('missing',source.root,ctx.removed.length)+
      (ctx.removed.some(i=>i.favorite)?' '+tr('keepFavorites'):'')};
}
function* planFolderFiles(ctx,source,files){
  for(const [path,file] of files){
    if(isExcluded(source.sourceId,path))continue;
    let existing=source.files?.get(path);
    if(existing?.archived)existing=undefined;
    if(skipEntry(ctx,existing,file))continue;
    if(!existing && ctx.unbound.size)existing=yield* proposeAdoption(file,source.root+'/'+path,ctx);
    if(existing)ctx.claimed.add(existing);
    ctx.changes.push({file,source,path,existing,fromFolder:true});
  }
}
function nextBatch(ctx,name){
  if(!name || ctx.labels.has(name)){
    do{name='Dateiauswahl '+(++ctx.batches);}while(ctx.labels.has(name));
  }
  const m=/^Dateiauswahl (\d+)$/.exec(name);
  if(m)ctx.batches=Math.max(ctx.batches,Number(m[1]));
  return allocateSource(name,ctx.labels);
}
function* looseChoice(file,ctx){
  if(ctx.inFolders.has(file))return false;
  const matches=ctx.singles.get(stamp(file))||[];
  if(matches.some(i=>i.file===file && !i.failures))return false;
  const possible=matches.filter(i=>!ctx.claimed.has(i) && (!ctx.relink || (!i.file && !hasFolder(i))));
  if(ctx.relink && !possible.length)return false;
  const question=fileQuestion(file,possible);
  if(ctx.relink)question.extra=null;
  return possible.length ? yield question : null;
}
function* planLoose(ctx,loose,fallbackRoot){
  let batch=null;
  const names=new Set();
  for(const file of loose){
    const existing=yield* looseChoice(file,ctx);
    if(existing===false)continue;
    if(existing){
      ctx.claimed.add(existing);ctx.changes.push({file,existing,fromFolder:false});
    }else{
      if(!batch || names.has(file.name)){
        batch=nextBatch(ctx,batch?'':fallbackRoot);names.clear();
      }
      names.add(file.name);ctx.changes.push({file,source:batch,path:file.name,fromFolder:false});
    }
  }
}
function folderReferences(folders){
  const refs=new WeakSet();
  for(const files of folders.values())for(const file of files.values())refs.add(file);
  return refs;
}
function* planImport(entries,fallbackRoot,fromDirectory,refreshName,handle,knownId,relink){
  const refreshing=refreshName!==null,folders=new Map(),loose=new Set();
  if(refreshing)folders.set(refreshName,new Map());
  for(const entry of entries)if(!collectEntry(folders,loose,entry))return {error:tr('badPath')};
  if(refreshing && (folders.size!==1 || loose.size))return {error:tr('badPath')};
  const ctx={...sourceInventory(folders,loose),changes:[],removed:[],claimed:new Set(),inFolders:folderReferences(folders),
    refreshing,knownId,refreshRoot:null,batches:state.batches,handle,relink};
  for(const [name,files] of folders){
    if(!(yield* planFolder(ctx,name,files)))return {error:tr('wrongRoot',name)};
  }
  yield* planLoose(ctx,loose,fallbackRoot);
  return {changes:ctx.changes,removed:ctx.removed,refreshRoot:ctx.refreshRoot,batches:ctx.batches,
    handle,relink,noPaths:fromDirectory && loose.size>0,selected:loose.size+folders.size>0};
}
let importJob=null,readingSelection=false;
// Guard before opening a picker. Never accept a selection and silently drop
// it just because an earlier IndexedDB transaction has not completed.
function selectionBusy(){
  if(backupBusy || importJob || readingSelection || state.scanning){toast(tr('importBusy'));return true;}
  if(state.restoring || favoriteWrites.size){toast(tr('loading'));return true;}
  return false;
}
function addFiles(entries,fallbackRoot='',fromDirectory=false,refreshName=null,handle=null,knownId=null,relink=null){
  if(window.reelErasing || state.demo)return;
  if(backupBusy || importJob)return toast(tr('importBusy'));
  if(favoriteWrites.size)return toast(tr('loading'));
  if(state.locked || pendingImport || state.currentVideo || state.restoring)return;
  return continueImport(planImport(entries,fallbackRoot,fromDirectory,refreshName,handle,knownId,relink));
}
const archiveKey=(item,file)=>JSON.stringify(['missing',item.sourceId,pathInSource(item),stamp(file)]);
function restoreArchive(d,item,file){
  const original=d.archives.get(archiveKey(item,file));
  item.addedAt=original?original.addedAt:d.time;
  if(original){
    item.favorite=true;item.watchedAt=original.watchedAt;
    d.drop.add(original);d.keys.push(original.key);
  }
  return original;
}
function stageNew(d,{source,path,file,fromFolder}){
  const {root,sourceId,sourceName}=source;
  const {folder,folderName}=pathParts(fromFolder?root+'/'+path:'',root);
  const key=catalogKey(root,folder,file.name,sourceId);
  const item={id:'video-'+(++d.serial),file,url:null,sourceId,sourceName,root,folder,folderName,
    fromFolder,name:file.name.replace(/\.[^.]+$/,''),fileName:file.name,size:file.size,
    lastModified:file.lastModified,duration:NaN,poster:'',position:0,key,previewRequested:false};
  restoreArchive(d,item,file);
  d.extra.push(item);d.writes.push(item);d.added++;
}
function promoteItem(d,item,{source,path,file}){
  const {root,sourceId,sourceName}=source;
  const {folder,folderName}=pathParts(root+'/'+path,root);
  d.keys.push(item.key);
  d.promoted.push({oldRoot:item.root,root,folder});
  Object.assign(item,{root,sourceId,sourceName,folder,folderName,fromFolder:true,
    key:catalogKey(root,folder,file.name,sourceId)});
  item.searchText=searchText(item);
}
function changeOriginal(d,item,file){
  if(item.favorite){
    const saved={...item,key:archiveKey(item,item),id:'video-'+(++d.serial),
      file:null,url:null,archived:true,unavailable:true};
    d.extra.push(saved);d.writes.push(saved);
  }
  const original=restoreArchive(d,item,file);
  item.favorite=!!original;item.watchedAt=original?.watchedAt??null;
  Object.assign(item,{size:file.size,lastModified:file.lastModified,position:0,width:null,height:null,
    verified:false,poster:'',duration:NaN});
}
function stageExisting(d,change){
  const {existing,file,fromFolder}=change,item={...existing};
  const changed=stamp(existing)!==stamp(file),adopt=fromFolder && !hasFolder(existing);
  if(adopt)promoteItem(d,item,change);
  Object.assign(item,{unavailable:false,file,url:null,failures:0,previewRequested:false});
  if(changed)changeOriginal(d,item,file);
  if(changed || adopt || existing.unavailable)d.writes.push(item);
  d.edits.set(existing,item);d.relinked++;
}
function stageMissing(d,removed){
  for(const item of removed){
    if(item.favorite){
      const copy={...item,file:null,url:null,unavailable:true};
      d.writes.push(copy);d.edits.set(item,copy);
    }else{d.drop.add(item);d.keys.push(item.key);d.removed++;}
  }
}
function restoreVacancies(d){
  const occupied=new Set();
  for(const item of [...state.items,...d.extra]){
    if(!item.archived && !d.drop.has(item))occupied.add((d.edits.get(item)||item).key);
  }
  for(const item of d.archives.values()){
    const key=catalogKey(item.root,item.folder,item.fileName,item.sourceId);
    if(d.drop.has(item)||occupied.has(key))continue;
    const copy={...item,archived:false,key};
    d.keys.push(item.key);d.edits.set(item,copy);d.writes.push(copy);occupied.add(key);
  }
}
function unlinkFolders(d,changes,refreshRoot){
  for(const {source,fromFolder} of changes){
    if(fromFolder && source && (storedFolders.has(source.sourceId)||sessionFolders.has(source.sourceId)||refreshRoot))
      d.unlink.add(source.sourceId);
  }
}
function stageDirectories(d,{changes,removed,handle,refreshRoot}){
  if(!handle)unlinkFolders(d,changes,refreshRoot);
  if(d.removed && !changes.length){
    const id=removed[0].sourceId;
    if(!state.items.some(i=>!d.drop.has(i)&&i.sourceId===id))d.unlink.add(id);
  }
  for(const id of d.unlink)d.keys.push(directoryKey(id));
  if(handle && d.id)d.keys.push(directoryKey(d.id));
}
function stageImport(plan){
  const d={edits:new Map(),drop:new Set(),extra:[],keys:[],writes:[],promoted:[],unlink:new Set(),
    id:plan.changes[0]?.source?.sourceId,time:Date.now(),serial:state.serial,added:0,relinked:0,removed:0,
    archives:new Map(state.items.filter(i=>i.archived).map(i=>[i.key,i]))};
  stageMissing(d,plan.removed);
  for(const change of plan.changes){
    if(change.existing)stageExisting(d,change);else stageNew(d,change);
  }
  if(d.archives.size)restoreVacancies(d);
  stageDirectories(d,plan);
  return d;
}
function restorePromotion(promoted){
  const moved=promoted.filter(p=>p.oldRoot===(state.folder || state.root)),target=moved[0];
  if(!target || !moved.every(p=>p.root===target.root))return;
  state.root=target.root;
  state.folder=state.folder && moved.every(p=>p.folder===target.folder)?target.folder:null;
}
function repairNavigation(promoted){
  const {roots,paths}=libraryIndex();
  const valid=snap=>(!snap.root || roots.includes(snap.root)) && (!snap.folder || paths.has(snap.folder));
  state.history=state.history.filter(valid);
  if(!valid(state))restorePromotion(promoted);
  if(valid(state))return;
  const prev=state.history.pop();
  state.favorites=!!prev?.favorites;state.root=prev?.root || null;state.folder=prev?.folder || null;
  state.query=prev?.query || '';$('searchInput').value=state.query;
}
function publishItems(d){
  for(const item of d.drop){
    item.detached=true;
    if(item.url)URL.revokeObjectURL(item.url);
  }
  for(const [item,copy] of d.edits){
    if(item.url)URL.revokeObjectURL(item.url);
    Object.assign(item,copy);
  }
  for(const item of d.extra)item.searchText=searchText(item);
  state.serial=d.serial;
  state.items=state.items.filter(i=>!d.drop.has(i)).concat(d.extra);
  catalogIndex=null;
}
function publishImport(plan,d){
  if(window.reelErasing)return;
  const {relink,handle,batches,refreshRoot,noPaths}=plan;
  const pos=relink?capturePosition(relink.target):null;
  stopInlinePreview();
  state.batches=batches;publishItems(d);
  for(const id of d.unlink){storedFolders.delete(id);sessionFolders.delete(id);}
  if(handle && d.id){sessionFolders.set(d.id,handle);rememberDirectory(d.id,handle);}
  if(refreshRoot || d.promoted.length)repairNavigation(d.promoted);
  render(relink?.target);
  if(pos)restorePosition(pos);
  importMessage(plan,d);
}
function importMessage({relink,refreshRoot,noPaths},d){
  if(relink)toast(tr('linkedCount',d.relinked));
  else if(refreshRoot)toast(tr('updated',refreshRoot,d.added,d.removed));
  else if(noPaths)toast(tr('noPaths'));
  else if(state.storageAvailable===false)toast(tr('storageFail'));
  else toast(tr('counts',d.added,d.relinked));
}
function commitImport(plan){
  if(plan.relink && !plan.changes.length)return toast(tr('noMatch'));
  if(!plan.changes.length && !plan.removed.length)return toast(tr(plan.selected?'alreadyAdded':'none'));
  if(persistence.readFailed)return toast(tr('storageFail'));
  const d=stageImport(plan);
  if(!state.storageAvailable || !(d.writes.length || d.keys.length)){
    publishImport(plan,d);return resolveWaiting();
  }
  importJob=persistence.saveMany(d.writes,d.keys).then(ok=>{
    if(ok)publishImport(plan,d);
    else toast(tr('saveFail'));
  }).finally(()=>{importJob=null;return resolveWaiting();});
  return importJob;
}

async function readFolderHandle(handle, prefix=handle.name, output=[]) {
  for await (const entry of handle.values()) {
    if(entry.kind==='directory') await readFolderHandle(entry,`${prefix}/${entry.name}`,output);
    else if(entry.kind==='file') {const file=await entry.getFile();output.push({file,relative:`${prefix}/${entry.name}`});}
  }
  return output;
}
async function chooseFolder(){if(state.demo)return demoNotice();
  closeDialog($('addDialog'));
  if(selectionBusy())return;
  if(typeof window.showDirectoryPicker==='function') {
    readingSelection=true;
    try{
      const handle=await window.showDirectoryPicker({mode:'read'});
      const entries=await readFolderHandle(handle);
      return addFiles(entries,handle.name,true,null,handle);
    }
    catch(e){if(e.name!=='AbortError')toast(tr('readFail'));}
    finally{readingSelection=false;}
  } else {
    $('folderInput').value='';$('folderInput').click();
  }
}
let folderSort=new Intl.Collator(locale,{numeric:true,sensitivity:'base'});
// Only rebuild on catalogue mutations or a locale change. Keep metadata out of the index.
let catalogIndex=null,renderedIndex=null,renderedRoot,renderedFolder;
const sortModes={name:'sortName',reverse:'sortReverse',date:'sortDate',old:'sortOld',
  recent:'sortRecent',added:'sortAdded',short:'sortShort',long:'sortLong'};
function compareVideos(a,b){
  return compareCatalogVideos(a,b,state.sort,folderSort);
}
function played(item){
  if(item.detached || state.currentVideo!==item)return;
  item.watchedAt=Date.now();
  saveArtwork(item);
  if(state.sort==='recent' && catalogIndex)catalogIndex.order=null;
}
function syncSort(){
  for(const [key,id] of Object.entries(sortModes))$(id).setAttribute('aria-checked',String(state.sort===key));
}
function closeSort(refocus=false){
  $('sortMenu').hidden=true;
  $('sortButton').setAttribute('aria-expanded','false');
  if(refocus)$('sortButton').focus({preventScroll:true});
}
// The keyboard can shrink and pan the visual viewport without resizing the page.
function fitSort(){
  const menu=$('sortMenu');
  if(menu.hidden || !menu.style?.setProperty)return;
  const viewport=window.visualViewport;
  const height=viewport?.height || window.innerHeight;
  const anchor=$('sortButton').getBoundingClientRect();
  const group=menu.offsetParent?.getBoundingClientRect() || anchor;
  const origin=group.top;
  const edge=(viewport?.offsetLeft || 0)+8;
  const left=Math.max(edge,group.right-menu.offsetWidth-4);
  menu.style.setProperty('left',Math.ceil(left-group.left)+'px');
  menu.style.setProperty('right','auto');
  const first=(viewport?.offsetTop || 0)+6;
  const bottom=first+height-14;
  // Keep the anchor when possible. Reserve room for even the tallest wrapped row.
  const y=Math.max(first,Math.min(anchor.bottom+10,bottom-110));
  menu.style.setProperty('top',Math.floor(y-origin)+'px');
  menu.style.setProperty('max-height','min(540px, calc('+Math.floor(bottom-y)+'px - env(safe-area-inset-bottom)))');
}
function openSort(){
  toggleLibraryMenu(false);
  syncSort();
  $('sortMenu').hidden=false;
  fitSort();
  $('sortButton').setAttribute('aria-expanded','true');
  $('sortMenu').focus({preventScroll:true});
}
function setSort(order){
  closeSort(keyboardNavigation);
  if(order===state.sort)return;
  state.sort=order;
  if(!state.demo && !store.set('sort',order))toast(tr('sortTemporary'));
  syncSort();
  // Only rebuild the sorted copies. Keep the original import order and all filter nodes.
  if(catalogIndex)catalogIndex.order=null;
  render();
}
$('sortButton').onclick=()=>$('sortMenu').hidden?openSort():closeSort(keyboardNavigation);
for(const [key,id] of Object.entries(sortModes))$(id).onclick=()=>setSort(key);
$('sortButton').addEventListener('keydown',e=>{
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();openSort();}
});
$('sortMenu').addEventListener('keydown',e=>{
  if(e.key==='Tab'){closeSort(true);return;}
  if(e.key==='Escape'){e.preventDefault();closeSort(true);return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  e.preventDefault();
  const rows=Object.values(sortModes).map($),n=rows.length;
  const index=rows.indexOf(e.target);
  const next=index<0?(e.key==='ArrowDown'?0:n-1):(index+(e.key==='ArrowDown'?1:-1)+n)%n;
  rows[e.key==='Home'?0:e.key==='End'?n-1:next].focus();
});
function outsideSort(e){
  if(!$('sortMenu').hidden && !e.target.closest?.('#sortButton,#sortMenu'))closeSort();
}
document.addEventListener('pointerdown',e=>{keyboardNavigation=false;delete document.documentElement.dataset.keyboardSearch;outsideSort(e);},true);
// Follow the visible portion of the page, including iPadOS keyboard panning.
function fitPinViewport(){
  const vp=window.visualViewport;
  const height=Math.round(vp?.height || window.innerHeight);
  const width=Math.round(vp?.width || window.innerWidth);
  const top=Math.round(vp?.offsetTop || 0),left=Math.round(vp?.offsetLeft || 0);
  const root=document.documentElement;
  for(const [key,value] of Object.entries({height,width,top,left})){
    root.style?.setProperty?.('--pin-'+key,value+'px');
  }
  root.dataset.pinLayout=height<310?'small':height<515?'compact':'full';
  const field=document.activeElement;
  if(!field?.matches?.('.pin-input'))return;
  const panel=field.closest('#settingsContent,dialog[open]');
  if(!panel)return;
  const box=panel.getBoundingClientRect();
  const bounds=field.getBoundingClientRect();
  const low=Math.max(top,box.top)+12,high=Math.min(top+height,box.bottom)-12;
  if(bounds.bottom>high)panel.scrollTop+=bounds.bottom-high;
  else if(bounds.top<low)panel.scrollTop-=low-bounds.top;
}
function schedulePinViewport(){
  if(window.requestAnimationFrame)window.requestAnimationFrame(fitPinViewport);
  else fitPinViewport();
}
for(const type of ['resize','scroll'])window.visualViewport?.addEventListener(type,schedulePinViewport);
window.addEventListener?.('resize',schedulePinViewport);
document.addEventListener('focusin',event=>{
  outsideSort(event);
  if(event.target.matches?.('.pin-input'))schedulePinViewport();
});
fitPinViewport();


function orderIndex(data){
  if(data.order!==state.sort){
    for(const videos of data.grouped.values())videos.sort(compareVideos);
    data.searchOrder=null;
    data.order=state.sort;
  }
  return data;
}
function libraryIndex(){
  if(catalogIndex)return orderIndex(catalogIndex);
  const grouped=new Map(),roots=new Set(),generated=new Set();
  let offline=false,lacksPaths=false;
  for(const item of state.items){
    roots.add(item.root);
    if(item.archived)continue;
    if(!item.file)offline=true;
    if(!hasFolder(item)){lacksPaths=true;generated.add(item.root);}
    if(!grouped.has(item.folder))grouped.set(item.folder,[]);
    grouped.get(item.folder).push(item);
  }
  const folders=collectFolders(state.items);
  const paths=new Set(folders.map(f=>f.path));
  const sections=[...grouped.keys()].sort(folderSort.compare);
  catalogIndex={grouped,generated,roots:[...roots].sort(folderSort.compare),folders,sections,paths,offline,lacksPaths};
  return orderIndex(catalogIndex);
}
function refreshFolder(entries,handleName='',handle=null,knownId=null,relink=null){
  if(!entries.length && !handleName){toast(tr('none'));return;}
  const paths=entries.map(e=>e.relative || e.webkitRelativePath || '');
  const root=handleName || paths[0].split('/')[0];
  if(!root || paths.some(p=>!p.startsWith(root+'/'))){
    toast(tr('badPath'));return;
  }
  showConnection();
  return addFiles(entries,'',true,root,handle,knownId,relink);
}
const storedFolders=new Map();
const needsPermission=new WeakSet(),askedPermission=new WeakSet();
let reconnectDirty=false,repeatConnect=false;
const directoryKey=id=>'directory:'+id;
let autoReconnect=store.get('autoReconnect','on')!=='off',connecting=false;
function syncReconnect(){
  $('autoReconnect').setAttribute('aria-checked',String(autoReconnect));
  $('autoHint').textContent=tr(typeof window.showDirectoryPicker==='function'?'autoGranted':'autoManual');
}
function rememberDirectory(id,handle){
  storedFolders.delete(id);
  if(!autoReconnect || handle?.kind!=='directory' || typeof handle.queryPermission!=='function')return;
  storedFolders.set(id,handle);
  persistence.directory(id,handle).then(ok=>{if(!ok)toast(tr('saveFail'));});
}
$('autoReconnect').onclick=()=>{
  if(state.locked)return;
  if(!store.set('autoReconnect',autoReconnect?'off':'on')){toast(tr('saveFail'));return;}
  autoReconnect=!autoReconnect;
  syncReconnect();
  if(!autoReconnect){
    storedFolders.clear();
    const keys=[...new Set(state.items.map(i=>directoryKey(i.sourceId)))];
    persistence.saveMany([],keys).then(ok=>{if(!ok)toast(tr('saveFail'));});
  }else{
    for(const [id,handle] of sessionFolders)rememberDirectory(id,handle);
    void autoConnect();
  }
};
syncReconnect();
function connectionItems(){
  const {root,folder:current,query}=state;
  if(state.favorites)return favoriteItems();
  if(query)return matchItems(state.items,root,current,query);
  return current?(libraryIndex().grouped.get(current)||[]):root?state.items.filter(i=>i.root===root):state.items;
}
function connectionTitle(items,missing,folders,files){
  const partial=missing.length<items.length;
  const available=new Set(items.filter(i=>i.file).map(i=>i.sourceId));
  const partialSource=folders && missing.some(i=>available.has(i.sourceId));
  return connecting?'autoBusy':!partial?'disconnected':
    folders && !files && !partialSource?'partialFolders':'partialVideos';
}
function connectionMessage(missing){
  const names=new Set(missing.map(i=>i.root));
  return !connecting && names.size===1 ? folderLabel(missing[0].root) : '';
}
function showConnection(){
  const items=connectionItems();
  const missing=items.filter(i=>!i.file && !i.archived);
  const folders=missing.some(hasFolder),files=missing.some(i=>!hasFolder(i));

  const bar=$('reconnectBar'),button=$('reconnectFolder');
  bar.hidden=state.locked || !missing.length;
  if(bar.hidden)return;
  const title=connectionTitle(items,missing,folders,files);
  $('reconnectTitle').textContent=tr(title);
  $('reconnectMessage').textContent=connectionMessage(missing);
  button.title=tr(folders && files?'relinkMixed':folders?'relinkFolder':'relinkFiles');
  button.hidden=connecting;
  button.textContent=tr(folders?'linkLibrary':'linkFiles');
  button.onclick=()=>{
    if(state.locked || connecting || state.currentVideo || pendingImport)return;
    if(folders){
      const ids=new Set(missing.filter(hasFolder).map(i=>i.sourceId));
      return requestRefresh(true,true,null,ids.size===1?[...ids][0]:null);
    }
    pickOriginals();
  };
  const secondary=$('reconnectFiles');
  secondary.hidden=connecting || !folders || !files;
  secondary.onclick=()=>pickOriginals();
}
function pickOriginals(target=null){if(state.demo)return demoNotice();
  if(state.locked || connecting || state.currentVideo || pendingImport)return;
  if(selectionBusy())return;
  const input=$('filesInput');input.relink={target};input.value='';input.click();
}
// Reopen only known catalogue paths. No permissions prompt, source guessing or deletion.
let sourceVisit=0;
function connectionScope(){
  const visit=lockVisit,source=sourceVisit;
  return ()=>visit===lockVisit && source===sourceVisit && !state.locked && !state.demo && !window.reelErasing;
}
function disconnectedSources(){
  const groups=new Map();
  for(const item of state.items){
    if(item.archived || item.file || !hasFolder(item) || !storedFolders.has(item.sourceId))continue;
    if(!groups.has(item.sourceId))groups.set(item.sourceId,[]);
    groups.get(item.sourceId).push(item);
  }
  return groups;
}
async function knownFile(handle,item,cache,current){
  const parts=pathInSource(item).split('/'),name=parts.pop();
  let dir=handle,path='';
  for(const part of parts){
    path+='/'+part;
    if(!cache.has(path))cache.set(path,dir.getDirectoryHandle(part));
    dir=await cache.get(path);
    if(!current())return null;
  }
  const ref=await dir.getFileHandle(name);
  return current()?ref.getFile():null;
}
async function linkKnown(item,ctx){
  if(item.file || item.detached)return;
  try{
    const file=await knownFile(ctx.handle,item,ctx.cache,ctx.current);
    if(!file || !ctx.current() || item.file || item.detached || stamp(file)!==stamp(item))return;
    item.file=file;item.failures=0;
    if(item.unavailable){item.unavailable=false;saveArtwork(item);}
    ctx.run.changed=true;catalogIndex=null;
  }catch{/* Leave absent originals disconnected. */}
}
async function connectSource(id,items,run){
  const handle=storedFolders.get(id);
  const current=()=>run.valid() && !!handle && storedFolders.get(id)===handle;
  if(!current())return;
  try{
    const permission=await handle.queryPermission({mode:'read'});
    if(!current())return;
    if(permission==='prompt')needsPermission.add(handle);else needsPermission.delete(handle);
    if(permission!=='granted'){sessionFolders.delete(id);return;}
    const ctx={handle,current,cache:new Map(),run};
    let cursor=0;
    async function worker(){
      while(current() && cursor<items.length)await linkKnown(items[cursor++],ctx);
    }
    await Promise.all(Array.from({length:Math.min(4/run.lanes,items.length)},worker));
    if(current())sessionFolders.set(id,handle);
  }catch{if(current())sessionFolders.delete(id);}
}
function finishReconnect(changed,visit){
  connecting=false;
  if(changed && state.currentVideo)reconnectDirty=true;
  if(changed && !state.currentVideo && !state.demo)render();else showConnection();
  if(changed)void resolveWaiting();
  const retry=repeatConnect || visit!==lockVisit;
  repeatConnect=false;
  if(retry && !state.locked)void autoConnect();
}
async function autoConnect(){
  const scope=connectionScope(),visit=lockVisit;
  const valid=()=>scope() && document.visibilityState!=='hidden' && autoReconnect &&
    !pendingImport && !state.scanning && !backupBusy && !importJob;
  if(!valid() || !storedFolders.size)return;
  if(connecting){repeatConnect=true;return;}
  const groups=disconnectedSources();
  if(!groups.size)return;
  const queue=groups.entries(),run={lanes:Math.min(2,groups.size),valid,changed:false};
  connecting=true;showConnection();
  async function nextSource(){
    for(const [id,items] of queue){
      if(!valid())return;
      await connectSource(id,items,run);
    }
  }
  try{await Promise.all(Array.from({length:run.lanes},nextSource));}
  finally{finishReconnect(run.changed,visit);}
}
function activeSources(){
  const root=state.folder?.split('/')[0] || state.root;
  return new Set(state.items.filter(i=>hasFolder(i) && (!root || root===i.root)).map(i=>i.sourceId));
}
function setScanning(on){
  state.scanning=on;if(!on)void resolveWaiting();$('refreshButton').disabled=on || state.restoring;
  if(!on)$('pullHint').hidden=true;
}
function canRefresh(){
  return !state.restoring && !state.scanning && !state.locked && !pendingImport && !importJob &&
    !state.currentVideo && !document.querySelector?.('dialog[open]') && !window.reelErasing;
}
function promptHandle(relink,sources){
  if(!relink || !sources.has(relink.sourceId))return null;
  const saved=storedFolders.get(relink.sourceId);
  if(!saved || !needsPermission.has(saved) || askedPermission.has(saved))return null;
  return typeof saved.requestPermission==='function'?saved:null;
}
async function askForSource(saved,id,valid){
  askedPermission.add(saved);
  let permission;
  try{permission=await saved.requestPermission({mode:'read'});}catch{}
  if(!valid() || storedFolders.get(id)!==saved)return false;
  if(permission==='granted')return true;
  toast(tr('reselectRoot'));return false;
}
function showUnreadable(sources,valid){
  if(valid() && [...sources].some(id=>!sessionFolders.has(id))){
    showConnection();$('refreshChoice').hidden=!$('reconnectBar').hidden;
  }
}
async function scanSources(readable,sources,valid){
  $('pullHint').textContent=tr('refreshBusy');$('pullHint').hidden=false;
  for(const id of readable){
    if(!valid())return;
    const folder=sessionFolders.get(id);
    let entries;
    try{entries=await readFolderHandle(folder);}
    catch{if(valid() && sessionFolders.get(id)===folder)sessionFolders.delete(id);continue;}
    if(!valid() || folder!==sessionFolders.get(id))return;
    if(state.items.some(i=>i.sourceId===id))await refreshFolder(entries,folder.name,folder,id);
  }
  showUnreadable(sources,valid);
}
function refreshInput(relink,valid){
  const picker=$('refreshInput');
  if(!('webkitdirectory' in picker))return presentAdd();
  picker.relink=relink;picker.value='';picker.validSelection=valid;
  if(!relink && $('reconnectBar').hidden)$('refreshChoice').hidden=false;
  try{if(picker.showPicker)picker.showPicker();else picker.click();}
  catch{toast(tr('reselectRoot'));}
}
async function pickRefresh(relink,valid){
  showConnection();
  try{
    const handle=await window.showDirectoryPicker({mode:'read'});
    if(!valid())return;
    const entries=await readFolderHandle(handle);
    if(valid())await refreshFolder(entries,handle.name,handle,null,relink);
  }catch(error){
    if(!valid() || error.name==='AbortError')return;
    const denied=error.name==='SecurityError';
    if(denied && !relink && $('reconnectBar').hidden)$('refreshChoice').hidden=false;
    toast(tr(denied?'reselectRoot':'readFail'));
  }
}
async function requestRefresh(pickOnly=false,connectOnly=false,target=null,sourceId=target?.sourceId){
  if(state.demo)return demoNotice();
  if(backupBusy || importJob || readingSelection)return toast(tr('importBusy'));
  if(!canRefresh())return;
  if(connecting)return toast(tr('autoBusy'));
  $('refreshChoice').hidden=true;
  const sources=activeSources();
  if(!sources.size)return presentAdd();
  const relink=connectOnly?{target,sourceId}:null;
  return runRefresh(sources,relink,sourceId,pickOnly);
}
function refreshScope(){
  const scope=connectionScope();
  return ()=>scope() && !state.currentVideo && !pendingImport && !document.querySelector?.('dialog[open]');
}
async function runRefresh(sources,relink,sourceId,pickOnly){
  const valid=refreshScope();
  const saved=promptHandle(relink,sources);
  const readable=[...sources].filter(id=>sessionFolders.has(id));
  // Preserve user activation for the picker. Never prompt in autoConnect.
  if(!saved && (pickOnly || !readable.length) && typeof window.showDirectoryPicker!=='function'){
    showConnection();return refreshInput(relink,valid);
  }
  setScanning(true);
  let reconnect=false;
  try{
    if(saved)reconnect=await askForSource(saved,sourceId,valid);
    else if(!pickOnly && readable.length)await scanSources(readable,sources,valid);
    else await pickRefresh(relink,valid);
  }catch{toast(tr('readFail'));}
  finally{setScanning(false);}
  if(reconnect)return autoConnect();
}
function remember(){
  sourceVisit++;
  state.history.push({favorites:state.favorites,root:state.root,folder:state.folder,query:state.query,y:window.scrollY||0,
    chips:$('chips').scrollLeft||0,rows:rowPositions()});
}
// The menu uses unique display labels. Persist only the catalogue identity.
function saveLibraryChoice(){
  if(state.demo || state.restoring || !state.storageAvailable)return;
  const id=state.root && state.items.find(item=>item.root===state.root)?.sourceId;
  if(id)store.set('lastSource',id);
  else store.del('lastSource');
}
function restoreLibraryChoice(){
  if(state.demo || !state.storageAvailable)return;
  const id=store.get('lastSource');
  if(!id)return;
  state.root=state.items.find(item=>item.sourceId===id)?.root ?? null;
  if(!state.root)store.del('lastSource');
}
function selectRoot(root){
  if(state.root===root && !state.favorites && !state.folder && !state.query)return;
  remember();state.favorites=false;state.root=root;state.folder=null;state.query='';$('searchInput').value='';
  render();$('chips').scrollLeft=0;window.scrollTo({top:0,behavior:'auto'});
}
function showFavorites(){
  if(state.favorites && !state.query)return;
  remember();state.folder=null;state.favorites=true;state.query='';$('searchInput').value='';
  render();window.scrollTo({top:0,behavior:'auto'});
}
$('discover').onclick=()=>selectRoot(state.root);
function openFolder(folder){
  if(state.folder===folder && !state.query)return;
  remember();state.favorites=false;state.folder=folder;state.query='';$('searchInput').value='';
  render();window.scrollTo({top:0,behavior:'auto'});
}
function goBack(){
  sourceVisit++;
  const prev=state.history.pop();
  if(prev){state.favorites=!!prev.favorites;state.root=prev.root;state.folder=prev.folder;state.query=prev.query;}
  else if(state.favorites){state.favorites=false;state.query='';}
  else if(state.folder){state.folder=null;state.query='';}
  else if(state.root){state.root=null;state.query='';}
  else if(state.query){state.query='';}
  else return;
  $('searchInput').value=state.query;render();
  $('chips').scrollLeft=prev?.chips || 0;
  restoreRows(prev?.rows);
  window.scrollTo({top:prev?.y || 0,behavior:'auto'});
}
function folderLabel(path,full=false){
  if(libraryIndex().generated.has(path))return displayFolder(path);
  return full?path:path.split('/').pop();
}
let activeChip=null;
const chipByPath=new Map();
function buildChips(){
  const target=$('chips');
  const previous=renderedRoot===state.root ? target.scrollLeft : 0;
  target.replaceChildren();chipByPath.clear();activeChip=null;
  const all=el('button','chip',tr('allFolders'));
  all.type='button';all.onclick=()=>selectRoot(state.root);
  chipByPath.set(null,all);target.append(all);
  const favorite=el('button','chip',tr('favorites'));
  favorite.type='button';favorite.onclick=showFavorites;
  chipByPath.set(true,favorite);target.append(favorite);
  for(const f of libraryIndex().folders){
    if(state.root && f.root!==state.root)continue;
    const button=el('button','chip',folderLabel(f.path));
    button.type='button';button.title=folderLabel(f.path,true);
    button.setAttribute('aria-label',tr('openFolder',button.title));
    button.onclick=()=>openFolder(f.path);
    chipByPath.set(f.path,button);target.append(button);
  }
  target.parentElement.hidden=false;
  target.scrollLeft=previous||0;
  syncOverviewChip();
}
function syncOverviewChip(){
  const next=chipByPath.get(state.favorites || state.folder);
  if(activeChip===next)return;
  if(activeChip){
    activeChip.className='chip';
    activeChip.setAttribute('aria-current','false');
  }
  activeChip=next;
  if(!next)return;
  next.className='chip active';
  next.setAttribute('aria-current','location');
  const line=$('chips'),outer=line.getBoundingClientRect(),box=next.getBoundingClientRect();
  if(box.left<outer.left)line.scrollLeft+=box.left-outer.left;
  else if(box.right>outer.right)line.scrollLeft+=box.right-outer.right;
}
const excluded=new Map(),sessionFolders=new Map();
const exclusionKey=id=>'excluded:'+id;
function isExcluded(sourceId,path){
  return excluded.get(sourceId)?.some(prefix=>path.startsWith(prefix+'/'));
}
async function includeAgain(id,path){
  if(state.locked || state.scanning || !$('manageDialog').open || assignmentBusy())return;
  const keep=(excluded.get(id)||[]).filter(p=>p!==path);
  const key=exclusionKey(id),markers=keep.length?[{key,sourceId:id,excludedPaths:keep}]:[];
  return persistAssignment(()=>persistence.saveMany([],[key],markers),()=>{
    excluded.set(id,keep);
    if(!$('manageDialog').open)return;
    renderSourceLists();
    $('excludedList').prepend(el('p','muted',tr('refreshToInclude')));
  });
}
function listExcluded(excludedList){
  const visited=new Set();
  for(const item of state.items){
    const id=item.sourceId;
    if(visited.has(id))continue;
    visited.add(id);
    for(const path of excluded.get(id)||[]){
      if(!excludedList.children.length)excludedList.append(el('h3','',tr('excludedHeading')));
      const row=el('div','source-row');
      const undo=el('button','text-button',tr('includeAgain'));
      undo.onclick=()=>includeAgain(id,path);
      row.append(el('span','',item.root+' / '+path.split('/').join(' / ')),undo);excludedList.append(row);
    }
  }
}
function listAssignments(list){
  for(const entry of libraryIndex().folders){
    const root=entry.root===entry.path;
    const row=el('div',root?'source-row root-row':'source-row');
    row.style.paddingInlineStart=Math.min(4,entry.path.split('/').length-1)*16+'px';
    const label=el('div','',folderLabel(entry.path));
    if(!root)label.append(el('small','',entry.path.slice(0,entry.path.lastIndexOf('/'))));
    const button=el('button','remove-button');
    button.setAttribute('aria-label',tr('removeLabel',folderLabel(entry.path,true)));
    button.onclick=()=>{
      if(state.locked || state.scanning || !$('manageDialog').open)return;
      $('removeTitle').textContent=tr('askSource',folderLabel(entry.path,true));
      $('removeSource').onclick=()=>removeAssignment(entry);
      showDialog($('removeDialog'));
    };
    row.append(label,button);list.append(row);
  }
}
function showSources(){if(state.demo)return demoNotice();
  if(state.restoring || state.locked || state.scanning || pendingImport || importJob)return;
  toggleLibraryMenu(false);
  renderSourceLists();
  if(!$('manageDialog').open)showDialog($('manageDialog'));
}
function renderSourceLists(){
  const list=$('sourcesList');list.replaceChildren();
  $('clearLibrary').hidden=!state.items.length;
  const excludedList=$('excludedList');excludedList.replaceChildren();
  listExcluded(excludedList);
  listAssignments(list);
}
$('keepSource').onclick=()=>closeDialog($('removeDialog'));
$('manageSettings').onclick=()=>{
  if(state.scanning || state.restoring || state.locked)return;
  closeDialog($('settingsDialog'));showSources();
};
$('manageAdd').onclick=()=>{closeDialog($('manageDialog'));presentAdd();};
function planRemoval({root,path}){
  const removed=state.items.filter(i=>i.root===root && (i.folder===path || i.folder?.startsWith(path+'/')));
  if(!removed.length)return null;
  const sourceId=removed[0].sourceId,keys=removed.map(i=>i.key),markers=[];
  const selected=new Set(removed);
  const remaining=state.items.filter(i=>!selected.has(i));
  if(remaining.some(i=>i.sourceId===sourceId)){
    const relative=path.slice(root.length+1);
    const paths=(excluded.get(sourceId)||[]).filter(p=>!p.startsWith(relative+'/'));
    paths.push(relative);
    markers.push({key:exclusionKey(sourceId),sourceId,excludedPaths:paths});
  }else keys.push(exclusionKey(sourceId),directoryKey(sourceId));
  return {sourceId,keys,markers,remaining,removed,root};
}
function assignmentBusy(){
  if(!backupBusy && !importJob && !readingSelection && !favoriteWrites.size)return false;
  toast(tr('importBusy'));return true;
}
// Use the same exclusive write window as imports. A late poster or favorite
// write must never put a just-removed record back into the catalogue.
function persistAssignment(write,commit,failure='saveFail'){
  // Keep the lock across both the durable write and the synchronous UI commit.
  // Only a session started without any IndexedDB API is purely in memory.
  const volatile=state.storageAvailable===false && !('indexedDB' in window) && !persistence.readFailed;
  importJob=Promise.resolve().then(()=>volatile || write()).catch(()=>false).then(ok=>{
    if(window.reelErasing)return;
    if(!ok)return toast(tr(failure));
    commit();
  }).finally(()=>{importJob=null;});
  return importJob;
}
function canRemoveAssignment(){
  return !state.demo && !state.locked && !state.currentVideo && !state.scanning &&
    !pendingImport && $('removeDialog').open && !window.reelErasing;
}
async function removeAssignment(entry){
  if(assignmentBusy() || !canRemoveAssignment())return;
  closeDialog($('removeDialog'));closeDialog($('manageDialog'));
  const plan=planRemoval(entry);
  if(!plan)return;
  sourceVisit++;
  return persistAssignment(()=>persistence.saveMany([],plan.keys,plan.markers),()=>{
    commitRemoval(plan);
    updateRemovalView(plan.root);
  });
}
function commitRemoval({sourceId,remaining,removed,markers}){
  pausePosters();stopInlinePreview();
  state.items=remaining;
  for(const item of removed){item.detached=true;if(item.url)URL.revokeObjectURL(item.url);}
  if(markers.length)excluded.set(sourceId,markers[0].excludedPaths);
  else{
    sessionFolders.delete(sourceId);storedFolders.delete(sourceId);excluded.delete(sourceId);
  }
  catalogIndex=null;
}
function updateRemovalView(root){
  const {paths,roots}=libraryIndex();
  state.history=state.history.filter(s=>(!s.root || roots.includes(s.root)) && (!s.folder || paths.has(s.folder)));
  if(!state.items.length){
    state.favorites=false;state.history=[];state.query='';$('searchInput').value='';
  }
  if(state.root && !roots.includes(state.root))state.root=null;
  if(state.folder && !paths.has(state.folder))selectRemainingParent(root,paths,roots);
  trimRemovalHistory();
  render();
}
function selectRemainingParent(root,paths,roots){
    let parent=state.folder;
    while(parent.includes('/') && !paths.has(parent))parent=parent.slice(0,parent.lastIndexOf('/'));
    state.folder=parent!==root && paths.has(parent)?parent:null;
    if(!state.folder && roots.includes(root))state.root=root;
}
function trimRemovalHistory(){
  while(state.history.length){
    const last=state.history.at(-1);
    if(!!last.favorites!==state.favorites || last.root!==state.root || last.folder!==state.folder || last.query!==state.query)break;
    state.history.pop();
  }
}
function buildMenu(){
  const label=$('libraryLabel'),button=$('libraryButton');
  const all=tr(state.demo?'demoLibrary':'all');
  const name=state.root?folderLabel(state.root):all;
  label.hidden=!state.items.length;
  label.textContent=label.hidden?'':name;
  button.title=label.hidden?tr('library'):name;
  button.setAttribute('aria-label',label.hidden?tr('library'):name+' · '+tr('library'));
  const menu=$('libraryMenu');menu.replaceChildren();
  const options=[{name:all,root:null},...libraryIndex().roots.map(name=>({name,root:name}))];
  for(const opt of options){const b=el('button',state.root===opt.root?'active':'',opt.root?folderLabel(opt.name):opt.name);b.type='button';b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(state.root===opt.root));b.addEventListener('click',()=>{selectRoot(opt.root);toggleLibraryMenu(false);});menu.append(b);}
  if(state.demo)return;
  const manage=el('button','manage-option',tr('manage'));
  manage.setAttribute('role','menuitem');manage.onclick=showSources;menu.append(manage);
}
function toggleLibraryMenu(open){$('libraryMenu').hidden=!open;if(open)$('libraryMenu').focus({preventScroll:true});$('libraryButton').setAttribute('aria-expanded',String(open));}
function favoriteItems(){
  return matchItems(state.items.filter(i=>i.favorite),state.root,null,state.query);
}
// projection-start
// Only derived arrays are ordered. No DOM access or mutation of inputs.
function projectView(data,selection,compare){
  const {items,root,folder,query,favorites}=selection;
  if(favorites)return {matching:matchItems(items.filter(i=>i.favorite),root,null,query).sort(compare)};
  if(query)return {matching:matchItems(data.searchOrder,root,folder,query)};
  if(folder)return {matching:data.grouped.get(folder)||[]};
  const sections=root?data.sections.filter(path=>data.grouped.get(path)[0].root===root):data.sections;
  const hearts=items.filter(i=>i.favorite && (!root || i.root===root)).sort(compare);
  return {matching:items,sections,hearts};
}
function prepareProjection(data){
  if(state.query && !state.favorites && !data.searchOrder)
    data.searchOrder=state.items.filter(i=>!i.archived).sort(compareVideos);
  return projectView(data,state,compareVideos);
}
function resetSurface(){
  $('refreshChoice').hidden=true;
  if(actions.open)dismissActions();
  actionRevision++;
  clearTimeout(searchTimer);pendingSearch=false;
  slotObserver?.disconnect();eagerCards=0;favoriteShelf=null;
  resetPosterQueue(true);
  stopInlinePreview();
  if(posterObserver)posterObserver.disconnect();
}
function updateToolbar(has){
  if(!has)state.favorites=false;
  $('emptyState').hidden=has;$('libraryContent').hidden=!has;$('back').hidden=state.history.length===0 && !state.favorites && !state.folder && !state.root && !state.query;
  $('refreshButton').disabled=state.restoring || !!state.scanning;
  $('storageWarning').hidden=state.storageAvailable!==false;
  $('searchInput').disabled=!has;syncSearch();
}
function updateFilters(data,has){
  if(renderedRoot!==state.root)saveLibraryChoice();
  const changed=renderedIndex!==data || renderedRoot!==state.root;
  if(changed)buildMenu();
  if(has && changed)buildChips();
  else if(has)syncOverviewChip();
  renderedIndex=data;renderedRoot=state.root;renderedFolder=state.folder;
}
function emptyResults(matching){
  $('favEmpty').hidden=!state.favorites || !!matching.length;
  if(!$('favEmpty').hidden){
    const searching=!!state.query && state.items.some(i=>i.favorite && (!state.root || i.root===state.root));
    $('favHeading').textContent=tr(searching?'favNone':'favEmpty');
    $('favDetails').textContent=tr(searching?'favSearch':'favGuide');
    $('discover').hidden=searching;
  }
  $('noResults').hidden=state.favorites || matching.length>0 || (!state.query && !state.folder);
}
function updateNotices(data){
  if(data.offline)showConnection();else $('reconnectBar').hidden=true;
  const lacksPaths=!data.offline && data.lacksPaths;
  $('selectionHint').hidden=!(lacksPaths || state.storageAvailable===false);
  $('selectionHint').textContent=state.storageAvailable===false?tr('storageFail'):lacksPaths?tr('noPaths'):'';
}
function drawResults(catalog,matching,targetItem){
  if(state.query){const h=el('h2','results-title',tr('results'));catalog.append(h);}
  const container=el('div',state.view==='list'?'video-list':'video-grid');
  catalog.append(container);
  layoutCards(container,matching,targetItem);
}
function drawFolder(catalog,folder,videos,targetItem){
  const section=el('section','catalog-section');
  const title=el('h2');const button=el('button','section-title');button.type='button';
  button.append(document.createTextNode(folderLabel(folder)));const chev=el('span',null,'›');chev.setAttribute('aria-hidden','true');button.append(chev);button.onclick=()=>openFolder(folder);title.append(button);section.append(title);
  const parts=folder.split('/');if(parts.length>1){section.append(el('p','section-path',parts.slice(0,-1).join(' / ')));}else{section.append(el('p','section-path',' '));}
  const container=el('div',state.view==='list'?'video-list':'carousel');
  container.dataset.folder=folder;
  layoutCards(container,videos,targetItem);
  section.append(container);catalog.append(section);
}
function render(targetItem=null){
  if(window.reelErasing)return;
  resetSurface();
  const has=state.items.length>0;
  updateToolbar(has);
  const data=libraryIndex();
  updateFilters(data,has);
  const catalog=$('catalog');catalog.replaceChildren();state.cards.clear();
  if(!has){
    $('reconnectBar').hidden=true;chipByPath.clear();activeChip=null;$('chips').replaceChildren();return;
  }
  const view=prepareProjection(data);
  scanDurations(view.matching);
  emptyResults(view.matching);
  updateNotices(data);
  if(!view.sections)return drawResults(catalog,view.matching,targetItem);
  if(view.hearts.length)layoutCards(createFavoriteShelf(catalog),view.hearts,targetItem,true);
  for(const path of view.sections)drawFolder(catalog,path,data.grouped.get(path),targetItem);
}
// The shelf is a second view of the same objects. No additional catalogue rows.
let favoriteShelf=null;
function createFavoriteShelf(catalog){
  const section=el('section','catalog-section favorite-shelf');
  const title=el('h2'),button=el('button','section-title',tr('favorites'));
  button.type='button';button.onclick=showFavorites;
  const arrow=el('span',null,'›');arrow.setAttribute('aria-hidden','true');
  button.append(arrow);title.append(button);
  const row=el('div','carousel');
  section.append(title,row);catalog.prepend(section);
  favoriteShelf={section,row,positions:new Map()};
  return row;
}
// Apply only committed changes to the current view. Other transactions may
// already have finished, or the user may have changed libraries meanwhile.
function syncFavoriteCard(item){
  if(state.root && item.root!==state.root)return;
  const row=favoriteShelf?.row;
  const existing=favoriteShelf?.positions.get(item);
  if(item.favorite){
    if(existing)return;
    const target=row || createFavoriteShelf($('catalog'));
    const cards=target.children;
    let low=0,high=cards.length;
    while(low<high){
      const mid=Math.floor((low+high)/2);
      if(compareVideos(item,slots.get(cards[mid]))<0)high=mid;
      else low=mid+1;
    }
    insertCard(target,item,false,true,cards[low]);
  }else if(existing){
    const focused=existing.contains?.(document.activeElement);
    const next=existing.nextElementSibling || existing.previousElementSibling;
    slotObserver?.unobserve(existing);
    releaseSlot(existing,true);
    favoriteShelf.positions.delete(item);slots.delete(existing);existing.remove();
    if(!row.children.length){
      favoriteShelf.section.remove();favoriteShelf=null;
    }
    if(focused && keyboardNavigation){
      const fallback=state.cards.get(item.id)?.[0]?.heart || chipByPath.get(true);
      (next?.querySelector('.movie-more') || next || fallback)?.focus({preventScroll:true});
    }
  }
}
// One lightweight, correctly sized position per title keeps the scrollbar,
// horizontal offsets, accessibility order and direct jumps stable. Only nearby
// positions own artwork, listeners and a poster request.
const slots=new WeakMap(),shelfSlots=new WeakSet();
function slotCard(slot,item){
  return state.cards.get(item.id)?.find(card=>card.slot===slot);
}
const eagerLimit=24;
let eagerCards=0;
function fillSlot(slot){
  const item=slots.get(slot);
  if(!item || slotCard(slot,item))return;
  slot.className='video-card';
  slot.removeAttribute('tabindex');slot.removeAttribute('aria-label');
  makeCard(item,slot);
}
function releaseSlot(slot,removing=false){
  const item=slots.get(slot);
  const card=item && slotCard(slot,item);
  if(!card)return;
  if(!removing && (slot.contains?.(document.activeElement) ||
     (actions.open && slot.contains?.(actionAnchor))))return;
  const {image}=card;
  if(inlinePreview?.image===image)stopInlinePreview();
  posterObserver?.unobserve(image);viewportObserver?.unobserve(image);
  posterTargets.delete(image);
  const cards=state.cards.get(item.id);
  cards.splice(cards.indexOf(card),1);
  if(!cards.length)state.cards.delete(item.id);
  updatePresence(image,item,false,false);
  if(!removing){slot.replaceChildren();placeholder(slot,item);}
}
function placeholder(slot,item){
  slot.className='video-card pending-card';
  slot.setAttribute('tabindex','0');slot.setAttribute('aria-label',item.name);
}
const slotObserver='IntersectionObserver' in window ? new IntersectionObserver(entries=>{
  for(const entry of entries){
    const slot=entry.target;
    if(!slot.isConnected || !slots.has(slot))continue;
    if(entry.isIntersecting)fillSlot(slot);else releaseSlot(slot);
  }
},{rootMargin:'650px 600px',scrollMargin:'0px 450px'}) : null;
function insertCard(container,item,priority,shelf,before){
  const slot=el('article','video-card');
  if(shelf){shelfSlots.add(slot);favoriteShelf.positions.set(item,slot);}
  slots.set(slot,item);
  if(before)container.insertBefore(slot,before);else container.append(slot);
  // A short list fits the existing eager budget, including its second
  // representation. Inserting a shelf must not unmount its last heart buttons.
  if(!slotObserver || state.items.length*2<=eagerLimit){makeCard(item,slot);return;}
  if(priority || eagerCards<eagerLimit){
    eagerCards++;fillSlot(slot);
  }else placeholder(slot,item);
  slotObserver.observe(slot);
}
function layoutCards(container,items,target,shelf=false){
  for(const item of items)insertCard(container,item,item===target,shelf);
}
$('catalog').addEventListener('focusin',event=>{
  const slot=event.target;
  const item=slots.get(slot);
  if(!item)return;
  fillSlot(slot);slotCard(slot,item)?.image.focus({preventScroll:true});
});
let inlinePreview=null;
const posterTargets=new WeakMap(),visible=new Set(),nearby=new Set(),probes=new Map();
// A film can be on screen twice. Only cancel its shared artwork work when
// the last visible or nearby instance has left its observer's range.
const nearImages=new WeakSet(),visibleImages=new WeakSet();
function updatePresence(image,item,near,inView){
  const cards=state.cards.get(item.id)||[];
  if(near!==undefined){
    if(near)nearImages.add(image);else nearImages.delete(image);
    if(cards.some(c=>nearImages.has(c.image)))nearby.add(item);
    else{nearby.delete(item);probes.get(item)?.abort();}
  }
  if(inView!==undefined){
    if(inView)visibleImages.add(image);else visibleImages.delete(image);
    if(cards.some(c=>visibleImages.has(c.image)))visible.add(item);else visible.delete(item);
  }
}
let posterTimer=null;
function schedulePosters(){
  // Local HTML: coalesce observer events before starting short-lived decoders.
  if(globalThis.location?.protocol!=='file:')return runPosterQueue();
  if(posterTimer!=null)return;
  posterTimer=setTimeout(()=>{posterTimer=null;runPosterQueue();},60);
}
const posterObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries=>{
  for(const entry of entries){
    const item=posterTargets.get(entry.target);
    if(!item || !entry.target.isConnected)continue;
    updatePresence(entry.target,item,entry.isIntersecting);
    if(entry.isIntersecting){
      if(!item.poster || item.verified)queuePoster(item);
      else verifyExisting(item);
    }
  }
  schedulePosters();
},{rootMargin:'160px 100px',scrollMargin:'0px 140px'}) : null;
const viewportObserver=posterObserver?new IntersectionObserver(entries=>{
  for(const entry of entries){
    const item=posterTargets.get(entry.target);
    if(!item || !entry.target.isConnected)continue;
    updatePresence(entry.target,item,undefined,entry.isIntersecting);
  }
  schedulePosters();
}):null;
function watchArtwork(image,item){
  if(posterObserver){
    posterTargets.set(image,item);posterObserver.observe(image);viewportObserver.observe(image);
  }else{
    nearby.add(item);
    if(item.poster && !item.verified)verifyExisting(item);else queuePoster(item);
    runPosterQueue();
  }
}
function resetPosterQueue(keepActive=false){
  if(posterTimer!=null){clearTimeout(posterTimer);posterTimer=null;}
  viewportObserver?.disconnect();
  nearby.clear();visible.clear();state.posterQueue=[];
  if(!keepActive || state.locked || window.reelErasing)return pausePosters();
  // Keep the two active decoders across navigation. A finished job checks
  // its source identity before publishing and only updates mounted cards.
  durationJob?.abort();durationJob=null;
  for(const [item,job] of probes){
    if(item.detached || !state.items.includes(item) || item.file!==job.sourceFile)job.abort();
  }
}
function pausePosters(){
  if(posterTimer!=null){clearTimeout(posterTimer);posterTimer=null;}
  durationJob?.abort();durationJob=null;
  for(const job of probes.values())job.abort();
}
function queuePoster(item){
  if(item.poster && item.verified){updateCards(item);return;}
  if(!item.file || item.poster || item.failures>=2 || probes.has(item) || state.posterQueue.includes(item))return;
  state.posterQueue.push(item);
}
// The normal poster queue only sees nearby cards. When duration is selected,
// read metadata for the remaining matches one file at a time, never full videos.
function durationSort(){return state.sort==='short' || state.sort==='long';}
let durationJob=null,sortTimer=null;
function refreshDurations(){
  if(!durationSort())return;
  if(catalogIndex)catalogIndex.order=null;
  if(sortTimer || window.reelErasing)return;
  sortTimer=setTimeout(()=>{
    sortTimer=null;
    if(!durationSort() || state.locked || state.currentVideo)return;
    if(actions.open || inlinePreview || pendingImport || document.querySelector?.('dialog[open]')){
      refreshDurations();return;
    }
    // Keep existing cards, focus and poster decoders while late durations arrive.
    for(const row of document.querySelectorAll('#catalog .video-list,#catalog .video-grid,#catalog .carousel')){
      const nodes=Array.from(row.children);
      nodes.sort((a,b)=>compareVideos(slots.get(a),slots.get(b)));
      for(let i=0;i<nodes.length;i++){
        if(row.children[i]!==nodes[i])row.insertBefore(nodes[i],row.children[i]);
      }
    }
  },550);
}
const attemptedDuration=new WeakMap();
function resumeDurations(){
  if(!durationSort() || state.currentVideo || state.locked)return;
  scanDurations(state.favorites?favoriteItems():
    (state.query || state.folder)?matchItems(state.items,state.root,state.folder,state.query):state.items);
  refreshDurations();
}
function scanDurations(matches){
  if(durationJob || !durationSort() || state.locked || state.currentVideo ||
     document.visibilityState==='hidden')return;
  const todo=matches.filter(item=>item.file && !(item.duration>0) &&
    (!state.root || item.root===state.root) && attemptedDuration.get(item)!==item.file);
  if(!todo.length)return;
  const controller=durationJob=new AbortController();
  const next=async()=>{
    for(const item of todo){
      if(controller.signal.aborted || state.locked || state.currentVideo || !durationSort())break;
      if(item.detached || !item.file || item.duration>0 || probes.has(item))continue;
      const file=item.file;
      await new Promise(resolve=>{
        const video=document.createElement('video');
        const url=URL.createObjectURL(file);
        let done=false;
        function finish(){
          if(done)return;
          done=true;clearTimeout(timer);
          controller.signal.removeEventListener('abort',finish);
          if(!controller.signal.aborted && file===item.file && !item.detached){
            attemptedDuration.set(item,file);
            if(Number.isFinite(video.duration) && video.duration>0){
              item.duration=video.duration;updateCards(item);saveArtwork(item);
              refreshDurations();
            }
          }
          video.removeAttribute('src');video.load();URL.revokeObjectURL(url);
          resolve();
        }
        const timer=setTimeout(finish,4500);
        controller.signal.addEventListener('abort',finish,{once:true});
        video.preload='metadata';video.muted=true;video.playsInline=true;
        video.addEventListener('loadedmetadata',finish,{once:true});
        video.addEventListener('error',finish,{once:true});video.src=url;
      });
    }
  };
  next().catch(()=>{}).finally(()=>{if(durationJob===controller)durationJob=null;});
}
function updateCards(item){
  for(const card of state.cards.get(item.id)||[]){
    card.duration.hidden=!Number.isFinite(item.duration);card.duration.textContent=formatTime(item.duration);
    if(!item.poster || !item.verified || card.image.querySelector('img'))continue;
    const image=el('img');image.alt='';image.decoding='async';image.loading='lazy';image.src=item.poster;
    const placeholder=card.image.querySelector('.placeholder');
    if(placeholder)placeholder.replaceWith(image);else card.image.prepend(image);
  }
}
function startPosterProbe(item){
  const file=item.file;
  const job=new AbortController();
  job.sourceFile=file;probes.set(item,job);state.posterRunning++;
  loadMetadataAndPoster(item,file,job.signal).catch(()=>false).then(ok=>{
    if(job.signal.aborted || item.file!==file)return;
    if(ok){updateCards(item);saveArtwork(item);}
    else{
      item.failures=(item.failures||0)+1;
      if(item.failures<2)setTimeout(()=>{
        if(nearby.has(item) && item.file===file){queuePoster(item);runPosterQueue();}
      },900);
    }
  }).finally(()=>{
    probes.delete(item);state.posterRunning--;
    if(job.signal.aborted && nearby.has(item))queuePoster(item);
    runPosterQueue();
  });
}
function postersPaused(){
  return inlinePreview || state.currentVideo || state.locked || document.visibilityState==='hidden';
}
function runPosterQueue(){
  if(!state.posterQueue.length || postersPaused())return;
  while(state.posterRunning<2 && state.posterQueue.length){
    const q=state.posterQueue;
    const index=q.findIndex(item=>visible.has(item));
    const [item]=q.splice(index<0?0:index,1);
    if(!nearby.has(item) || !item.file || item.poster || probes.has(item))continue;
    startPosterProbe(item);
  }
}
function saveArtwork(item){
  if(importJob)return;
  if(item.demo)return;
  persistence.save(item).then(ok=>{
    if(!ok && !state.storageWarningShown){state.storageWarningShown=true;toast(tr('saveFail'));}
  });
}
function frameTimes(duration){
  const limit=Math.max(0,duration-.15);
  const preferred=duration>30.1?30:duration*.45;
  const times=[];
  for(const f of [preferred,duration*.22,duration*.59,duration*.81,duration*.09]){
    const sec=Math.min(f,limit);
    if(!times.some(t=>Math.abs(t-sec)<.14))times.push(sec);
  }
  return times;
}
// Sample a tiny copy. Black bars and a few bright pixels do not qualify as a scene.
function usableFrame(pixels){
  let light=0,total=0;
  for(let i=0;i<pixels.length;i+=4){
    const y=(pixels[i]*54+pixels[i+1]*183+pixels[i+2]*19)/256;
    total+=y;
    if(y>=28)light++;
  }
  const count=pixels.length/4;
  return count>0 && (total/count>=16 || (light/count>=.04 && total/count>=6));
}
function drawFrame(source,w,h,canvas){
  const scale=Math.max(canvas.width/w,canvas.height/h);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(source,(canvas.width-w*scale)/2,(canvas.height-h*scale)/2,w*scale,h*scale);
  return ctx;
}
function hasScene(source,w,h){
  if(!w || !h)return false;
  const small=document.createElement('canvas');small.width=32;small.height=18;
  return usableFrame(drawFrame(source,w,h,small).getImageData(0,0,32,18).data);
}
async function verifyExisting(item){
  if(item.verifying)return;
  const src=item.poster,im=new Image();item.verifying=true;
  let valid=false;
  try{
    im.src=src;await im.decode();
    valid=hasScene(im,im.naturalWidth,im.naturalHeight);
  }catch{}
  item.verifying=false;
  if(item.poster!==src || !state.items.includes(item))return;
  item.verified=valid;
  if(!valid)item.poster='';
  saveArtwork(item);
  if(nearby.has(item)){queuePoster(item);runPosterQueue();}
}
function loadMetadataAndPoster(item,file,signal){
  return new Promise(resolve=>{
    const v=document.createElement('video');
    const url=URL.createObjectURL(file);
    let times=[],target=-1,finished=false,timer,settle,frameId,attempt=0;
    function cleanupFrame(){
      clearTimeout(settle);
      if(frameId!=null)v.cancelVideoFrameCallback?.(frameId);
      frameId=null;
    }
    function finish(ok=false){
      if(finished)return;
      finished=true;cleanupFrame();clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      v.pause();v.removeAttribute('src');v.load();v.remove();URL.revokeObjectURL(url);
      resolve(ok);
    }
    function cancel(){finish();}
    function seek(){
      if(finished)return;
      cleanupFrame();clearTimeout(timer);
      if(!times.length || signal.aborted || item.file!==file){finish();return;}
      target=times.shift();attempt++;
      timer=setTimeout(()=>{if(v.readyState>=2 && !v.seeking)capture();else finish();},2200);
      try{
        v.currentTime=target;
        if(!v.seeking && v.readyState>=2)ready();
      }catch{finish();}
    }
    function ready(){
      if(finished || target<0 || v.seeking || v.readyState<2 || Math.abs(v.currentTime-target)>.28)return;
      cleanupFrame();
      const seq=attempt;
      const take=()=>{if(attempt===seq && !finished)capture();};
      if(v.requestVideoFrameCallback)frameId=v.requestVideoFrameCallback(take);
      settle=setTimeout(take,frameId!=null?75:30);
    }
    function capture(){
      if(finished)return;
      cleanupFrame();
      if(signal.aborted || item.file!==file || v.seeking || v.readyState<2 || Math.abs(v.currentTime-target)>.28){finish();return;}
      try{
        if(!hasScene(v,v.videoWidth,v.videoHeight)){seek();return;}
        const canvas=document.createElement('canvas');canvas.width=480;canvas.height=270;
        drawFrame(v,v.videoWidth,v.videoHeight,canvas);
        const jpeg=canvas.toDataURL('image/jpeg',.74);
        if(!jpeg.startsWith('data:image/jpeg;')){finish();return;}
        item.poster=jpeg;item.verified=true;finish(true);
      }catch{finish();}
    }
    signal.addEventListener('abort',cancel,{once:true});
    v.className='thumbnail-probe';v.muted=true;v.playsInline=true;v.preload='auto';
    v.addEventListener('error',cancel,{once:true});
    v.addEventListener('loadedmetadata',()=>{
      if(finished || item.file!==file || !Number.isFinite(v.duration) || v.duration<=0){finish();return;}
      item.duration=v.duration;item.width=v.videoWidth;item.height=v.videoHeight;updateCards(item);refreshDurations();
      times=frameTimes(v.duration);
      if(item.failures)times=times.slice(1).concat(times[0]);
      seek();
    },{once:true});
    for(const event of ['seeked','loadeddata','canplay'])v.addEventListener(event,ready);
    document.body.append(v);
    timer=setTimeout(cancel,3500);
    v.src=url;
    if(item.failures)v.play().then(()=>{if(!finished)v.pause();}).catch(()=>{});
  });
}
function makeCard(item,card=el('article','video-card')){
  const image=el('button','artwork');image.type='button';image.setAttribute('aria-label',tr('art',item.name));
  image.append(icon('film','placeholder'));
  const playOverlay=el('span','play-overlay');playOverlay.append(icon('play'));image.append(playOverlay);
  let timer=null,held=false,startX=0,startY=0;
  image.addEventListener('pointerdown',e=>{if(e.button!==0)return;held=false;startX=e.clientX;startY=e.clientY;timer=setTimeout(()=>{held=true;startInlinePreview(item,image);},550);});
  image.addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-startX,e.clientY-startY)>12){clearTimeout(timer);timer=null;}});
  for(const evt of ['pointerup','pointercancel','pointerleave'])image.addEventListener(evt,()=>{
    clearTimeout(timer);timer=null;
    if(item.demo && inlinePreview?.image===image)stopInlinePreview();
  });
  image.addEventListener('contextmenu',e=>{e.preventDefault();if(!held){held=true;startInlinePreview(item,image);setTimeout(()=>{held=false;},700);}});
  image.addEventListener('click',()=>{if(held){held=false;return;}openPlayer(item,image);});
  const meta=el('div','video-meta'),wrap=el('div','title-wrap'),title=el('button','video-title',item.name);title.type='button';title.onclick=()=>openPlayer(item,image);
  const sub=el('div','video-subline');
  const path=folderLabel(item.folder,state.favorites);
  const label=el('span','folder-name',item.unavailable?tr('favUnavailable')+' · '+path:path);
  label.title=path;sub.append(label);
  if(item.unavailable){
    image.disabled=title.disabled=true;
    image.setAttribute('aria-label',item.name+' · '+tr('favUnavailable'));
    playOverlay.hidden=true;
  }
  wrap.append(title,sub);
  const duration=el('span','duration',formatTime(item.duration));
  duration.hidden=!Number.isFinite(item.duration);
  image.append(duration);
  const more=el('button','icon-button movie-more');more.type='button';
  more.setAttribute('aria-label',tr('actions',item.name));more.setAttribute('aria-haspopup','dialog');
  more.setAttribute('aria-expanded','false');more.setAttribute('aria-controls','movieActions');
  more.append(icon('dotsGlyph'));more.onclick=()=>showActions(item,more);
  meta.append(wrap);
  let heart=null;
  if(state.view==='list' && !shelfSlots.has(card)){
    heart=el('button','icon-button list-heart heart');heart.type='button';
    heart.append(icon('heartGlyph'));paintHeart(heart,item);
    heart.onclick=()=>toggleFavorite(item);
    meta.append(heart);
  }
  if(!item.demo)meta.append(more);
  card.append(image,meta);
  if(!state.cards.has(item.id))state.cards.set(item.id,[]);state.cards.get(item.id).push({image,duration,heart,slot:card});
  if(item.poster && item.verified)updateCards(item);else watchArtwork(image,item);
  return card;
}
function stopInlinePreview(){
  if(!inlinePreview)return;
  const {video,badge,url}=inlinePreview;inlinePreview=null;
  video.pause();video.removeAttribute('src');video.load();video.remove();badge.remove();
  URL.revokeObjectURL(url);runPosterQueue();
}
function startInlinePreview(item,image){
  if(!!state.demo!==!!item.demo || state.currentVideo || state.locked || actions.open || !image.isConnected)return;
  if(item.unavailable)return;
  if(!item.file){presentAdd();return;}
  stopInlinePreview();
  const video=document.createElement('video');
  video.className='inline-preview';video.playsInline=true;video.preload='auto';
  if(item.poster && item.verified)video.poster=item.poster;
  const badge=el('span','inline-preview-badge',tr('preview'));
  const url=URL.createObjectURL(item.file);
  const active={video,badge,url,image,segments:[],index:0};
  inlinePreview=active;pausePosters();image.append(video,badge);
  const fail=()=>{if(inlinePreview===active){stopInlinePreview();toast(tr('previewFail'));}};
  video.addEventListener('loadedmetadata',()=>{
    if(inlinePreview!==active)return;
    const clips=makePreviewSegments(video.duration);
    if(!clips.length){fail();return;}
    active.segments=clips;
    // Start just past the initial fade where the source is long enough.
    if(clips.length>1)clips[0].start=Math.min(1.5,Math.max(0,clips[1].start-clips[0].duration));
    if(clips[0].start>0)video.currentTime=clips[0].start;
  },{once:true});
  video.addEventListener('timeupdate',()=>{
    if(inlinePreview!==active || video.seeking || !active.segments.length)return;
    const clip=active.segments[active.index];
    if(video.currentTime<clip.start+clip.duration-.035)return;
    if(active.index>=active.segments.length-1){stopInlinePreview();return;}
    video.currentTime=active.segments[++active.index].start;
  });
  video.addEventListener('ended',()=>{if(inlinePreview===active)stopInlinePreview();});
  video.addEventListener('error',fail,{once:true});
  video.src=url;
  video.play().catch(()=>{
    if(inlinePreview!==active)return;
    video.muted=true;badge.textContent=tr('silent');video.play().catch(fail);
  });
}
// The web picker supplies a relative path, never a Files app destination.
let actionItem=null,actionAnchor=null,infoProbe=null,sharing=false,actionRevision=0;
const actions=$('movieActions');
function hasFolder(item){
  return !!item?.folder && (item.fromFolder ?? !/^Dateiauswahl \d+$/.test(item.root));
}
function appleMobile(){
  return /iPhone|iPad|iPod/.test(navigator.userAgent||'') ||
    (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
}
function stopInfoProbe(){
  if(!infoProbe)return;
  const {video,url,timer}=infoProbe;infoProbe=null;clearTimeout(timer);
  video.onloadedmetadata=null;video.onerror=null;
  video.removeAttribute('src');video.load();URL.revokeObjectURL(url);
}
function menuPosition(rect,width,height,viewport){
  const gap=6,left=viewport.left+12,top=viewport.top+12;
  const right=viewport.left+viewport.width-12,bottom=viewport.top+viewport.height-12;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
  if(viewport.width<=480)return {x:Math.max(left,left+(right-left-width)/2),y:Math.max(top,bottom-height)};
  let x=rect.right-width,y=rect.bottom+gap;
  if(y+height>bottom){
    if(rect.top-gap-height>=top)y=rect.top-gap-height;
    else {
      if(rect.left-gap-width>=left)x=rect.left-gap-width;
      else if(rect.right+gap+width<=right)x=rect.right+gap;
      y=(rect.top+rect.bottom-height)/2;
    }
  }
  return {x:clamp(x,left,right-width),y:clamp(y,top,bottom-height)};
}
function positionActions(){
  if(!actions.open || !actionAnchor)return;
  const v=window.visualViewport;
  const viewport={width:v?.width||window.innerWidth,height:v?.height||window.innerHeight,
    left:v?.offsetLeft||0,top:v?.offsetTop||0};
  actions.style.maxHeight=Math.max(1,viewport.height-24)+'px';
  actions.style.maxWidth=Math.max(1,viewport.width-24)+'px';
  const rect=actionAnchor.getBoundingClientRect();
  const pos=menuPosition(rect,actions.offsetWidth,actions.offsetHeight,viewport);
  actions.style.left=pos.x+'px';actions.style.top=pos.y+'px';
}
function dismissActions(){
  const item=actionItem,anchor=actionAnchor;
  actionItem=null;actionAnchor=null;
  anchor?.setAttribute('aria-expanded','false');
  closeDialog(actions);
  if(keyboardNavigation && anchor?.isConnected)anchor.focus({preventScroll:true});
  if(pendingSearch)queueMicrotask(()=>{
    if(pendingSearch && !actions.open)render();
  });
  return item;
}
function shareProblem(item){
  if(!item.file)return 'relinkFirst';
  try{
    if(navigator.share && navigator.canShare?.({files:[item.file]}))return '';
  }catch{}
  return 'shareFailed';
}
function paintHeart(button,item){
  const label=tr(item.favorite?'favRemove':'favAdd');
  button.setAttribute('aria-label',item.name+' · '+label);
  button.setAttribute('aria-pressed',String(!!item.favorite));
  if(button===$('actionFavorite'))$('favoriteLabel').textContent=label;
}
const favoriteWrites=new Map();
function forgetMissing(item){
  item.favorite=false;item.detached=true;
  state.items=state.items.filter(i=>i!==item);catalogIndex=null;
  const {roots,paths}=libraryIndex();
  state.history=state.history.filter(i=>(!i.root || roots.includes(i.root)) && (!i.folder || paths.has(i.folder)));
  if(state.root && !roots.includes(state.root)){state.root=null;state.favorites=false;}
  if(state.folder && !paths.has(state.folder))state.folder=null;
  if(!state.items.length){
    state.history=[];state.query='';$('searchInput').value='';
  }
}
async function deleteMissing(item){
  const keys=[item.key],id=item.sourceId;
  const last=!state.items.some(i=>i!==item && i.sourceId===id);
  if(last)keys.push(exclusionKey(id),directoryKey(id));
  if(!await persistence.saveMany([],keys))return false;
  if(last){storedFolders.delete(id);sessionFolders.delete(id);excluded.delete(id);}
  forgetMissing(item);
  return true;
}
async function storeFavorite(item,value){
  if(item.demo){item.favorite=value;return true;}
  if(!value && (item.archived || item.unavailable))return deleteMissing(item);
  return persistence.saveMany([item],[],[],{item,value});
}
function favoriteError(item,menu){
  if(state.locked)return;
  if(menu){
    $('actionFavoriteError').textContent=tr('favError');$('actionFavoriteError').hidden=false;
    positionActions();
  }else if(state.currentVideo===item)cinemaPlayer.notice('favError');
  else toast(tr('favError'));
}
function updateFavoriteView(item){
  const overview=!state.folder && !state.query && !state.favorites;
  if(overview && !item.detached)syncFavoriteCard(item);
  else if(!state.currentVideo && (item.detached || state.favorites)){
    const pos=capturePosition(null);
    render();restorePosition(pos);
  }
}
function updateHearts(item,last,menu){
  if(menu && last)dismissActions();
  else if(actionItem===item && actions.open)paintHeart($('actionFavorite'),item);
  for(const card of state.cards.get(item.id)||[])if(card.heart)paintHeart(card.heart,item);
}
function showFavorite(item,last,menu){
  updateHearts(item,last,menu);
  const player=state.currentVideo===item;
  if(player)paintHeart($('playerFavorite'),item);
  if(last && !state.locked){
    const key=item.favorite?'favAdded':'favRemoved';
    if(player)cinemaPlayer.notice(key);else toast(tr(key));
  }
  updateFavoriteView(item);
}
function isCurrentMenu(item,request){
  return request.menu && item===actionItem && actions.open;
}
async function applyFavorite(item,request,prior){
  try{
    if(prior)await prior.done;
    if(window.reelErasing || item.detached || !state.items.includes(item))return;
    let ok=false;
    try{ok=await storeFavorite(item,request.value);}catch{/* Show the original committed value. */}
    if(window.reelErasing || !!state.demo!==!!item.demo)return;
    const menu=isCurrentMenu(item,request);
    if(ok)showFavorite(item,favoriteWrites.get(item)===request,menu);
    else favoriteError(item,menu);
  }finally{
    if(favoriteWrites.get(item)===request)favoriteWrites.delete(item);
  }
}
// Record the desired state at tap time. Only one write per title can be outstanding.
function toggleFavorite(item){
  if(backupBusy || importJob)return toast(tr('importBusy'));
  if(!item || item.detached || state.locked || window.reelErasing || !state.items.includes(item))return;
  const prior=favoriteWrites.get(item);
  const request={value:!(prior?.value ?? item.favorite),menu:actionItem===item};
  favoriteWrites.set(item,request);
  request.done=applyFavorite(item,request,prior);
  return request.done;
}
$('actionFavorite').onclick=()=>toggleFavorite(actionItem);
$('playerFavorite').onclick=()=>toggleFavorite(state.currentVideo);
// Transfer only source identity and a relative media fingerprint. Never trust an
// imported path as a URL, a filesystem capability or a destination for writes.
const waitingKey='reelattic:pending-favorites:1';
let waitingFavorites=[],transfer=null,backupBusy=false,backupTransaction=null;
const backupPanel=$('backupDialog');
const backupLimit=16*1024*1024;
function referenceFor(item){
  return {source:item.sourceId,folder:hasFolder(item)?item.sourceName:null,
    path:pathInSource(item),size:item.size,modified:item.lastModified};
}
function signature(ref){
  return JSON.stringify([ref.folder,ref.path,ref.size,ref.modified]);
}
function exactFields(row,fields){
  return row && typeof row==='object' && !Array.isArray(row) &&
    Object.keys(row).length===fields.length && fields.every(field=>Object.hasOwn(row,field));
}
function safePart(value){
  return typeof value==='string' && value.length>0 && !/[\/\\\u0000-\u001f]/.test(value) &&
    value!=='.' && value!=='..';
}
function validRelativePath(row){
  if(typeof row.path!=='string' || (row.folder===null && row.path.includes('/')))return false;
  return row.path.split('/').every(safePart);
}
function validRef(row){
  if(!exactFields(row,['source','folder','path','size','modified']))return false;
  if(!safePart(row.source) || !(row.folder===null || safePart(row.folder)))return false;
  return validRelativePath(row) && Number.isSafeInteger(row.size) &&
    row.size>=0 && Number.isSafeInteger(row.modified);
}
function distinctRefs(rows){
  const found=new Map();
  for(const row of rows){
    if(!validRef(row))throw Error('format');
    found.set(JSON.stringify([row.source,signature(row)]),row);
  }
  return [...found.values()];
}
function decodeFavorites(text){
  const data=JSON.parse(text);
  if(!exactFields(data,['format','version','favorites']) || data.format!=='ReelAttic.favorites' ||
     data.version!==1 || !Array.isArray(data.favorites) || !data.favorites.length)throw Error('format');
  return distinctRefs(data.favorites);
}
function groupReferences(rows,refFor){
  const groups=new Map();
  for(const row of rows){
    const key=signature(refFor(row));
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  return groups;
}
function uniqueTarget(row,group,possible){
  const exact=possible.filter(item=>item.sourceId===row.source);
  if(exact.length===1)return exact[0];
  if(!exact.length && group.length===1 && possible.length===1)return possible[0];
}
function planFavorites(refs){
  const candidates=groupReferences(state.items.filter(i=>!i.demo && !i.detached),referenceFor);
  const hits=new Set(),pending=[];
  let existing=0;
  for(const [key,group] of groupReferences(refs,x=>x)){
    const possible=candidates.get(key)||[];
    for(const ref of group){
      const item=uniqueTarget(ref,group,possible);
      if(!item?.file || item.unavailable || item.archived){pending.push(ref);continue;}
      if(item.favorite)existing++;
      hits.add(item);
    }
  }
  return {hits,pending,existing};
}
function backupAllowed(){
  return !state.locked && !state.demo && !window.reelErasing && !state.restoring;
}
function backupReady(){
  return backupAllowed() && !backupBusy && !importJob && !pendingImport && !state.scanning &&
    !favoriteWrites.size && !connecting && !readingSelection;
}
// The import dialog owns the operation after a choice. Close the underlying
// settings dialog while focus is still inside the topmost modal.
function leaveImportSettings(){
  $('backupTitle').focus({preventScroll:true});
  closeDialog(settingsPanel);
}
function cancelTransfer(){
  const returnToLibrary=backupPanel.open && !settingsPanel.open && !state.locked && !window.reelErasing;
  transfer=null;
  $('backupFile').value='';
  if(backupTransaction)try{backupTransaction.abort();}catch{}
  closeDialog(backupPanel);
  if(returnToLibrary)$('main').focus({preventScroll:true});
}
function backupStatus(key){
  $('backupStatus').textContent=key?tr(key):'';
}
function setSaving(busy){
  for(const id of ['backupMain','backupCancel','backupClose'])$(id).disabled=busy;
  $('backupReplace').disabled=busy || !!transfer?.plan?.pending.length;
}
function showTransfer(mode,title,summary,hint,main){
  $('backupTitle').textContent=tr(title);
  $('backupSummary').textContent=summary;
  $('backupHint').textContent=hint;
  $('backupFeedback').textContent='';
  $('backupMain').textContent=tr(main);
  $('backupMain').classList.toggle('confirm-danger',mode==='replace');
  $('backupReplace').hidden=mode!=='merge';
  transfer.mode=mode;setSaving(false);
  showDialog(backupPanel);
  $('backupTitle').focus?.({preventScroll:true});
  backupPanel.scrollTop=0;
}
function exportFavorites(){
  backupStatus('');
  if(!backupReady())return backupStatus('importBusy');
  try{
    const rows=state.items.filter(i=>i.favorite && !i.demo).map(referenceFor);
    const favorites=distinctRefs(rows.concat(waitingFavorites));
    if(!favorites.length)return backupStatus('backupEmpty');
    const content=JSON.stringify({format:'ReelAttic.favorites',version:1,favorites});
    const date=new Date();
    const day=new Date(date-date.getTimezoneOffset()*60000).toISOString().slice(0,10);
    const name='ReelAttic_Favoriten_'+day+'.json';
    const file=new File([content],name,{type:'application/json'});
    if(file.size>backupLimit)return backupStatus('backupLimit');
    const count=new Set(favorites.map(row=>row.source)).size;
    transfer={file};
    showTransfer('export','backupExport',tr('backupCounts',favorites.length,count)+'\n'+name,
      tr('backupPrivacy'),'backupSave');
  }catch{backupStatus('backupInvalid');}
}
function downloadBackup(file){
  const link=el('a');
  if(!('download' in link))throw Error();
  const url=URL.createObjectURL(file);
  try{
    link.href=url;link.download=file.name;
    document.body.append(link);link.click();
  }finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
}
async function sendBackup(job){
  setSaving(true);
  try{
    if(appleMobile() && navigator.share && navigator.canShare?.({files:[job.file]})){
      await navigator.share({files:[job.file]});
    }else downloadBackup(job.file);
    if(job!==transfer)return;
    cancelTransfer();backupStatus('backupCheck');
  }catch(error){
    if(job!==transfer)return;
    setSaving(false);
    if(error.name==='AbortError')return cancelTransfer();
    $('backupFeedback').textContent=tr('backupUnsupported');
  }
}
function importSummary(plan){
  return tr('backupSummaryText',plan.hits.size-plan.existing,plan.existing,plan.pending.length);
}
function previewFavorites(refs){
  const plan=planFavorites(refs);
  transfer={refs,plan};
  showTransfer('merge','backupImport',importSummary(plan),
    tr(plan.pending.length?'backupPending':'backupMergeHelp'),'backupMerge');
}
async function readBackup(){
  const input=$('backupFile'),file=input.files?.[0];input.value='';
  if(!file || !settingsPanel.open)return;
  if(!backupReady())return backupStatus('importBusy');
  if(file.size>backupLimit)return backupStatus('backupLimit');
  const job=transfer={mode:'reading'};
  try{
    const refs=decodeFavorites(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));
    if(transfer!==job || !settingsPanel.open)return;
    if(!backupReady()){transfer=null;backupStatus('importBusy');return;}
    previewFavorites(refs);
  }catch{if(transfer===job){transfer=null;backupStatus('backupInvalid');}}
}
function confirmReplacement(){
  if(!transfer?.plan || transfer.plan.pending.length || backupBusy)return;
  leaveImportSettings();
  showTransfer('replace','backupReplace',importSummary(transfer.plan),tr('backupConfirm'),'backupConfirmButton');
}
function favoriteChanges(hits,replace){
  const values=new Map();
  for(const item of state.items){
    if(item.demo || item.detached)continue;
    if(hits.has(item) && !item.favorite)values.set(item,true);
    if(replace && item.favorite && !hits.has(item))values.set(item,false);
  }
  return values;
}
async function commitFavorites(plan,replace,reconnecting=false){
  const values=favoriteChanges(plan.hits,replace);
  const waiting=reconnecting?plan.pending:replace?[]:distinctRefs(waitingFavorites.concat(plan.pending));
  const change={values,waiting,valid:connectionScope()};
  const markers=waiting.length?[{key:waitingKey,refs:waiting}]:[];
  backupBusy=true;
  try{
    const ok=await persistence.saveMany([],waiting.length?[]:[waitingKey],markers,change);
    if(ok && !window.reelErasing){
      catalogIndex=null;
      if(state.currentVideo)paintHeart($('playerFavorite'),state.currentVideo);
      if(!state.demo)render();
    }
    return ok;
  }finally{backupBusy=false;backupTransaction=null;}
}
function samePlan(a,b){
  if(a.existing!==b.existing || a.hits.size!==b.hits.size || a.pending.length!==b.pending.length)return false;
  return [...a.hits].every(item=>b.hits.has(item));
}
function needsReview(plan,job){
  return !samePlan(plan,job.plan) || (job.mode==='replace' && plan.pending.length>0);
}
async function submitBackup(){
  const job=transfer;
  if(!job || !backupPanel.open || !backupAllowed())return;
  if(job.mode==='export')return sendBackup(job);
  leaveImportSettings();
  if(!backupReady()){$('backupFeedback').textContent=tr('importBusy');return;}
  const plan=planFavorites(job.refs),replace=job.mode==='replace';
  if(needsReview(plan,job))return previewFavorites(job.refs);
  setSaving(true);
  const ok=await commitFavorites(plan,replace);
  if(transfer!==job)return;
  setSaving(false);
  if(!ok){$('backupFeedback').textContent=tr('saveFail');return;}
  cancelTransfer();toast(tr('backupDone'));
}
async function resolveWaiting(){
  if(!waitingFavorites.length || !backupReady() || transfer)return;
  const plan=planFavorites(waitingFavorites);
  if(!plan.hits.size)return;
  // Drop only the references resolved in this committed transaction.
  const ok=await commitFavorites(plan,false,true);
  if(!ok && backupAllowed())toast(tr('saveFail'));
}
$('backupExport').onclick=exportFavorites;
$('backupImport').onclick=()=>{
  backupStatus('');
  if(!backupReady())return backupStatus('importBusy');
  $('backupFile').click();
};
$('backupFile').addEventListener('change',readBackup);
$('backupMain').onclick=submitBackup;
$('backupReplace').onclick=confirmReplacement;
$('backupCancel').onclick=$('backupClose').onclick=cancelTransfer;
backupPanel.addEventListener('cancel',e=>{e.preventDefault();if(!backupBusy)cancelTransfer();});
backupPanel.addEventListener('close',()=>{if(!backupPanel.open && transfer?.mode!=='reading')transfer=null;});

function showActions(item,anchor){
  if(state.locked || state.currentVideo)return;
  dismissActions();toggleLibraryMenu(false);stopInlinePreview();
  actionRevision++;actionItem=item;actionAnchor=anchor;
  anchor?.setAttribute('aria-expanded','true');
  actions.setAttribute('aria-label',tr('actions',item.name));
  paintHeart($('actionFavorite'),item);
  $('actionFavoriteError').hidden=true;
  const problem=shareProblem(item);
  $('actionShare').disabled=!!problem;
  $('shareReason').hidden=!problem;
  $('shareReason').textContent=problem?tr(problem):'';
  $('actionJump').hidden=!hasFolder(item);
  showDialog(actions);positionActions();actions.scrollTop=0;
}
actions.addEventListener('cancel',e=>{e.preventDefault();dismissActions();});
actions.addEventListener('click',e=>{if(e.target===actions)dismissActions();});
actions.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();dismissActions();return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  const buttons=[...actions.querySelectorAll('button:enabled:not([hidden])')];
  const i=buttons.indexOf(document.activeElement);
  const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:
    (i+buttons.length+(e.key==='ArrowDown'?1:-1))%buttons.length;
  e.preventDefault();buttons[next]?.focus();
});
window.addEventListener?.('resize',positionActions);
window.visualViewport?.addEventListener('resize',positionActions);
window.visualViewport?.addEventListener('scroll',positionActions);
$('infoDialog').addEventListener('close',()=>{if(!$('infoDialog').open)stopInfoProbe();});
function jumpToVideoFolder(item){
  if(state.locked || !hasFolder(item) || !state.items.includes(item))return;
  if(actions.open)dismissActions();
  if(state.folder!==item.folder || state.query){
    remember();state.favorites=false;state.folder=item.folder;state.query='';$('searchInput').value='';
    render(item);
  }
  if(!state.cards.has(item.id))render(item);
  const image=state.cards.get(item.id)?.[0]?.image;
  if(!image)return;
  image.scrollIntoView?.({block:'center',inline:'nearest',behavior:'auto'});
  if(keyboardNavigation)image.focus?.({preventScroll:true});
  image.classList.add('jump-target');
  setTimeout(()=>image.classList.remove('jump-target'),1800);
}
$('actionJump').onclick=()=>jumpToVideoFolder(dismissActions());
function actionFeedback(item,key){
  if(state.locked)return;
  if(item===state.currentVideo){
    cinemaPlayer.notice(key);
  }else if(!actions.open)toast(tr(key));
}
async function shareMovie(item){
  if(!item || state.locked || sharing)return;
  const problem=shareProblem(item);
  if(problem){actionFeedback(item,problem);return;}
  try{
    sharing=true;
    await navigator.share({files:[item.file]});
  }catch(error){if(error.name!=='AbortError')actionFeedback(item,'shareFailed');}
  finally{sharing=false;}
}
$('actionShare').onclick=()=>shareMovie(dismissActions());
$('playerShare').onclick=()=>shareMovie(state.currentVideo);
$('actionCopy').onclick=async()=>{
  const item=dismissActions(),revision=actionRevision;
  if(!item || state.locked)return;
  try{
    await navigator.clipboard.writeText(item.fileName);
    if(revision===actionRevision)actionFeedback(item,'copied');
  }catch{
    if(revision!==actionRevision || state.locked || state.currentVideo || $('settingsDialog').open || $('addDialog').open)return;
    const input=$('manualCopy');input.value=item.fileName;
    showDialog($('copyDialog'));input.focus();input.select();
  }
};
function addFact(key,value){
  const field=el('dd','',value);
  $('filmFacts').append(el('dt','',tr(key)),field);
  return field;
}
function showMovieInfo(item){
  if(!item || state.locked)return;
  stopInfoProbe();$('filmFacts').replaceChildren();
  addFact('fileName',item.fileName);
  if(hasFolder(item) && item.sourceName!==item.root)addFact('sourceLabel',item.root);
  addFact('locationLabel',hasFolder(item)?item.sourceName+item.folder.slice(item.root.length):tr('noFolder'));
  const extension=/\.([a-z0-9]{1,12})$/i.exec(item.fileName);
  addFact('format',extension?extension[1].toUpperCase():(item.file?.type || '—'));
  const units=['B','KB','MB','GB','TB'];
  const n=Math.min(4,Math.max(0,Math.floor(Math.log10(Math.max(1,item.size||1))/3)));
  addFact('fileSize',Number.isFinite(item.size)?new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format(item.size/(1000**n))+' '+units[n]:'—');
  const duration=addFact('duration',formatTime(item.duration));
  const size=addFact('resolution',item.width && item.height?item.width+' × '+item.height:'—');
  if(item.file && (!item.width || !item.height || !Number.isFinite(item.duration))){
    const video=document.createElement('video'),url=URL.createObjectURL(item.file);
    infoProbe={video,url,timer:setTimeout(stopInfoProbe,5000)};
    video.preload='metadata';video.muted=true;video.playsInline=true;
    video.onloadedmetadata=()=>{
      if(infoProbe?.video!==video)return;
      if(video.videoWidth && video.videoHeight){
        item.width=video.videoWidth;item.height=video.videoHeight;
        size.textContent=item.width+' × '+item.height;
      }
      if(Number.isFinite(video.duration)){item.duration=video.duration;refreshDurations();duration.textContent=formatTime(item.duration);}
      updateCards(item);saveArtwork(item);stopInfoProbe();
    };
    video.onerror=()=>{if(infoProbe?.video===video)stopInfoProbe();};
    video.src=url;
  }
  showDialog($('infoDialog'));$('infoDialog').scrollTop=0;
}
$('actionInfo').onclick=()=>showMovieInfo(dismissActions());

const cinemaPlayer=createReelPlayer({$,icon,tr,store,formatTime,showDialog,closeDialog,
  save:saveArtwork,close:closePlayer,onMetadata:item=>{updateCards(item);if(durationSort() && catalogIndex)catalogIndex.order=null;},onStarted:played});
// Preserve the underlying scroll containers even when opening a full-screen
// dialog changes the scrollbar width or the browser restores an old focus.
let playerOrigin=null,returnGeneration=0;
function rowPositions(){
  return new Map(Array.from(document.querySelectorAll('.carousel'),row=>[row.dataset?.folder,row.scrollLeft]));
}
function restoreRows(rows){
  if(!rows?.size)return;
  document.querySelectorAll('.carousel').forEach(row=>{
    const x=rows.get(row.dataset?.folder);
    if(x!==undefined && row.scrollLeft!==x)row.scrollLeft=x;
  });
}
function capturePosition(item,origin){
  const image=origin || item && state.cards.get(item.id)?.[0]?.image;
  return {generation:++returnGeneration,root:state.root,folder:state.folder,query:state.query,
    y:window.scrollY||0,chips:$('chips').scrollLeft||0,anchor:image?.closest?.('.video-card'),
    rows:rowPositions()};
}
function restorePosition(pos){
  if(!pos)return;
  const apply=()=>{
    if(pos.generation!==returnGeneration || state.currentVideo || pos.root!==state.root ||
       pos.folder!==state.folder || pos.query!==state.query)return;
    $('chips').scrollLeft=pos.chips;
    restoreRows(pos.rows);
    if((window.scrollY||0)!==pos.y)window.scrollTo({top:pos.y,behavior:'instant'});
    if(pos.anchor?.isConnected && pos.anchor.getBoundingClientRect){
      const box=pos.anchor.getBoundingClientRect();
      if(box.top>=window.innerHeight || box.bottom<=0)pos.anchor.scrollIntoView?.({block:'center',inline:'nearest',behavior:'instant'});
    }
  };
  apply();
  window.requestAnimationFrame?.(()=>{apply();window.requestAnimationFrame?.(apply);});
}
function reconnectMovie(item){
  if(item.unavailable)return toast(tr('favUnavailable'));
  if(connecting)return toast(tr('autoBusy'));
  if(!hasFolder(item))pickOriginals(item);
  else requestRefresh(true,true,item);
}
function canOpenMovie(item){
  return !!state.demo===!!item.demo && !state.locked && !state.currentVideo;
}
function openPlayer(item,origin){
  if(backupBusy || importJob)return toast(tr('importBusy'));
  if(!canOpenMovie(item))return;
  if(item.unavailable || !item.file)return reconnectMovie(item);
  playerOrigin=capturePosition(item,origin);state.currentVideo=item;
  document.documentElement.dataset.player='active';
  document.querySelector?.('meta[name=theme-color]')?.setAttribute('content','#000000');
  document.querySelector?.('meta[name=apple-mobile-web-app-status-bar-style]')?.setAttribute('content','black-translucent');
  stopInlinePreview();pausePosters();
  if(state.demo)$('playerDialog').append(coach);
  paintHeart($('playerFavorite'),item);
  try{cinemaPlayer.open(item,folderLabel(item.folder));
      $('playerFavorite').hidden=$('cinema').dataset.native==='true';}
  catch{closePlayer();toast(tr('playFail'));return;}
  if(state.demo)paintCoach();
}
function closePlayer(){
  const movie=state.currentVideo;
  cinemaPlayer.stop();
  state.currentVideo=null;
  delete document.documentElement.dataset.player;
  document.querySelector?.('meta[name=apple-mobile-web-app-status-bar-style]')?.setAttribute('content','default');
  applySettings();
  if(state.demo){$('demoDock').append(coach);paintCoach();}
  const pos=playerOrigin;playerOrigin=null;
  if(reconnectDirty || (state.favorites && !movie?.favorite) || state.sort==='recent' || durationSort())render();
  reconnectDirty=false;
  restorePosition(pos);
  runPosterQueue();
}
$('refreshButton').onclick=()=>requestRefresh();
$('refreshChoice').onclick=()=>requestRefresh(true);
$('refreshInput').addEventListener('cancel',()=>{$('refreshChoice').hidden=true;});
function pickFiles(event,consume){
  const input=event.target;
  const valid=input.validSelection;input.validSelection=null;
  if(valid && !valid()){input.value='';input.relink=null;return;}
  const files=Array.from(input.files||[]),relink=input.relink;input.relink=null;
  input.value='';
  if(!state.locked && files.length)return consume(files,relink);
}
$('refreshInput').addEventListener('change',e=>pickFiles(e,(files,relink)=>refreshFolder(files,'',null,null,relink)));
$('emptyAdd').onclick=presentAdd;$('addButton').onclick=presentAdd;$('chooseFolder').onclick=chooseFolder;
$('chooseFiles').onclick=()=>{
  closeDialog($('addDialog'));
  if(selectionBusy())return;
  $('filesInput').relink=null;$('filesInput').value='';$('filesInput').click();
};
$('filesInput').addEventListener('change',e=>pickFiles(e,(files,relink)=>addFiles(files,'',false,null,null,null,relink)));
$('folderInput').addEventListener('change',e=>pickFiles(e,files=>addFiles(files,'',true)));
// The native modal blocks underlying controls until the final click is consumed.
const settingsPanel=$('settingsDialog');
function allowBackdrop(panel){
  let startedOutside=false;
  function outside(e){
    if(e.target!==panel || !panel.open || state.locked || $('deviceDialog').open || $('removeDialog').open)return false;
    const r=panel.getBoundingClientRect();
    return e.clientX<r.left || e.clientX>=r.right || e.clientY<r.top || e.clientY>=r.bottom;
  }
  panel.addEventListener('pointerdown',e=>{startedOutside=e.button===0 && outside(e);});
  panel.addEventListener('pointercancel',()=>{startedOutside=false;});
  panel.addEventListener('click',e=>{
    const dismiss=startedOutside && outside(e) && !(panel===backupPanel && backupBusy);startedOutside=false;
    if(!dismiss)return;
    e.stopPropagation();e.preventDefault();
    if(panel===backupPanel)cancelTransfer();
    else closeDialog(panel);
  });
  panel.addEventListener('close',()=>{
    startedOutside=false;
    if(panel===settingsPanel && !panel.open){
      $('pinState').replaceChildren();backupStatus('');
      // A delayed close event must not discard an active import or retry.
      if(transfer?.mode==='reading')transfer=null;
    }
  });
}
for(const panel of [backupPanel,settingsPanel,$('addDialog'),$('manageDialog')])allowBackdrop(panel);
$('settingsButton').onclick=()=>{if(state.demo)return demoNotice();renderPinSettings();showDialog($('settingsDialog'));$('settingsContent').scrollTop=0;};$('back').onclick=goBack;
let searchTimer,pendingSearch=false;
const searchField=$('searchInput');
const clearSearch=$('clearSearch');
function releaseCleared(){
  delete document.documentElement.dataset.searchCleared;
}
function syncSearch(){
  clearSearch.hidden=!searchField.value;
  if(searchField.value || searchField.disabled)releaseCleared();
}
// Keep the input's existing focus, including after Return dismissed the keyboard.
for(const type of ['pointerdown','mousedown'])clearSearch.addEventListener(type,e=>e.preventDefault());
clearSearch.onclick=()=>{
  if(!searchField.value)return;
  clearTimeout(searchTimer);
  searchField.value=state.query='';
  document.documentElement.dataset.searchCleared='1';
  if(keyboardNavigation)searchField.focus();
  syncSearch();render();
};
searchField.addEventListener('blur',releaseCleared);
document.addEventListener('focusin',e=>{
  if(e.target!==searchField && e.target!==clearSearch)releaseCleared();
});
window.addEventListener?.('click',e=>{
  if(e.target!==searchField && !clearSearch.contains?.(e.target))releaseCleared();
},true);

// Blur occurs between pointerdown and click. Keep the destination still until
// the click is delivered, even when the keyboard closes on a narrow screen.
let searchRelease;
function releaseSearch(){
  clearTimeout(searchRelease);
  delete document.documentElement.dataset.searchHold;
}
window.addEventListener?.('pointerdown',event=>{
  if(document.activeElement===searchField && !searchField.value && event.target!==searchField){
    clearTimeout(searchRelease);
    document.documentElement.dataset.searchHold='1';
  }
},true);
window.addEventListener?.('pointerup',()=>{
  if(document.documentElement.dataset.searchHold)searchRelease=setTimeout(releaseSearch,400);
},true);
window.addEventListener?.('pointercancel',releaseSearch,true);
window.addEventListener?.('click',releaseSearch,true);
window.addEventListener?.('blur',releaseSearch);

searchField.addEventListener('input',event=>{
  state.query=event.target.value;syncSearch();
  clearTimeout(searchTimer);pendingSearch=true;
  if(!state.query && !event.isComposing)searchField.blur?.();
  searchTimer=setTimeout(()=>{if(!actions.open)render();},120);
});
searchField.addEventListener('keydown',event=>{
  if(event.key!=='Enter' || event.isComposing || event.keyCode===229)return;
  event.preventDefault();
  releaseCleared();searchField.blur();
  if(pendingSearch && !actions.open)render();
});
searchField.addEventListener('search',()=>{if(!document.documentElement.dataset.searchCleared)searchField.blur();});
$('viewButton').onclick=()=>setView(state.view==='grid'?'list':'grid');
$('libraryButton').onclick=e=>{e.stopPropagation();closeSort();toggleLibraryMenu($('libraryMenu').hidden);};
document.addEventListener('click',e=>{if(!e.target.closest('.menu-wrap'))toggleLibraryMenu(false);});
document.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>closeDialog($(button.dataset.close)));
$('themeControl').onclick=e=>{const b=e.target.closest('[data-theme]');if(!b)return;state.theme=b.dataset.theme;store.set('theme',state.theme);applySettings();};
$('viewControl').onclick=e=>{const b=e.target.closest('[data-view]');if(b)setView(b.dataset.view);};
$('sizeControl').onclick=e=>{const b=e.target.closest('[data-size]');if(!b)return;state.size=b.dataset.size;store.set('size',state.size);applySettings();};
$('clearLibrary').onclick=async()=>{
  if(!state.items.length){toast(tr('none'));return;}
  if(state.locked || state.scanning || state.currentVideo || pendingImport || !$('manageDialog').open)return;
  $('removeTitle').textContent=tr('clearAsk');
  $('removeSource').onclick=clearConfirmed;
  showDialog($('removeDialog'));
};
function clearConfirmed(){
  if(assignmentBusy() || !canRemoveAssignment() || !$('manageDialog').open)return;
  closeDialog($('removeDialog'));closeDialog($('manageDialog'));
  sourceVisit++;
  return persistAssignment(()=>persistence.clear(),commitClear,'clearFail');
}
function commitClear(){
  for(const item of state.items)item.detached=true;
  pausePosters();
  stopInlinePreview();closePlayer();for(const item of state.items)if(item.url)URL.revokeObjectURL(item.url);
  excluded.clear();sessionFolders.clear();storedFolders.clear();
  catalogIndex=null;state.items=[];state.posterQueue=[];state.favorites=false;state.root=null;state.folder=null;state.query='';state.history=[];$('searchInput').value='';
  render();
  store.del('folderLinks');
  waitingFavorites=[];
  toast(tr('cleared'));
}
function loadPin(){
  const raw=store.get('pin','');if(!raw)return null;
  try{const x=JSON.parse(raw);return x && x.version===1 && Array.isArray(x.salt) && Array.isArray(x.hash) ? x : null;}catch{return null;}
}
async function derivePin(pin,salt){
  const bytes=new TextEncoder().encode(pin);
  const key=await crypto.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new Uint8Array(salt),iterations:210000,hash:'SHA-256'},key,256);
  return [...new Uint8Array(bits)];
}
async function checkPin(pin){const config=loadPin();if(!config)return false;const hash=await derivePin(pin,config.salt);if(hash.length!==config.hash.length)return false;let diff=0;for(let i=0;i<hash.length;i++)diff|=hash[i]^config.hash[i];return diff===0;}
function pinInput(label){const input=el('input','pin-input');input.type='password';input.inputMode='numeric';input.autocomplete='off';input.placeholder=label;input.setAttribute('aria-label',label);input.minLength=4;input.maxLength=8;input.required=true;input.pattern='[0-9]{4,8}';return input;}
// Device unlock is a local screen lock. No server, PIN, filename or library ID is sent to WebAuthn.
const deviceAuth=(()=>{
  const bytes=b=>new Uint8Array(b);
  const encode=b=>btoa(String.fromCharCode(...bytes(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const decode=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  const random=()=>crypto.getRandomValues(new Uint8Array(32));
  const hash=b=>crypto.subtle.digest('SHA-256',b);
  const keyFor=spki=>crypto.subtle.importKey('spki',spki,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  function requireValid(ok){if(!ok)throw new Error('Invalid passkey response');}
  async function supported(){
    // Capability hints are not reliable permission checks. Safari can expose
    // individual methods on the response only after a real user gesture.
    const usable=!!(window.isSecureContext && window.crypto?.subtle && typeof location!=='undefined' &&
      location.hostname && window.top===window.self && window.PublicKeyCredential &&
      typeof navigator.credentials?.create==='function' && typeof navigator.credentials?.get==='function');
    if(!usable)return false;
    const api=window.PublicKeyCredential;
    if(appleMobile() || !api.isUserVerifyingPlatformAuthenticatorAvailable)return true;
    try{return await api.isUserVerifyingPlatformAuthenticatorAvailable()!==false;}
    catch{return true;}
  }
  // Older WebKit responses may expose only the binary attestation. Decode
  // definite-length WebAuthn maps only, with bounded sizes and nesting.
  function readMap(input){
    const src=bytes(input);
    let at=0;
    function next(depth){
      requireValid(depth<8 && at<src.length);
      const head=src[at++],kind=head>>5,add=head&31;
      requireValid(add<28);
      let n=add;
      if(add>=24){
        n=0;
        for(let i=0;i<2**(add-24);i++)n=n*256+src[at++];
      }
      requireValid(Number.isSafeInteger(n));
      if(kind===0 || kind===7)return n;
      if(kind===1)return -1-n;
      if(kind===2 || kind===3){
        requireValid(at+n<=src.length);
        const chunk=src.slice(at,at+n);at+=n;
        return kind===2?chunk:new TextDecoder().decode(chunk);
      }
      requireValid(n<=64 && (kind===4 || kind===5));
      const map=new Map();
      for(let i=0;i<n;i++){
        const key=kind===4?i:next(depth+1);
        requireValid(!map.has(key));map.set(key,next(depth+1));
      }
      return map;
    }
    const result=next(0);requireValid(result instanceof Map);return result;
  }
  function registrationData(response){
    if(typeof response.getAuthenticatorData==='function')return response.getAuthenticatorData();
    return readMap(response.attestationObject).get('authData');
  }
  async function registrationKey(response,data){
    if(response.getPublicKeyAlgorithm)requireValid(response.getPublicKeyAlgorithm()===-7);
    const key=response.getPublicKey?.();
    if(key?.byteLength && response.getPublicKeyAlgorithm){await keyFor(key);return key;}
    const cose=readMap(data.slice(55+data[53]*256+data[54]));
    const x=cose.get(-2),y=cose.get(-3);
    requireValid(cose.get(1)===2 && cose.get(3)===-7 && cose.get(-1)===1 &&
      x instanceof Uint8Array && y instanceof Uint8Array && x.length===32 && y.length===32);
    const raw=new Uint8Array([4,...x,...y]);
    const publicKey=await crypto.subtle.importKey('raw',raw,{name:'ECDSA',namedCurve:'P-256'},true,['verify']);
    return crypto.subtle.exportKey('spki',publicKey);
  }
  async function validate(credential,challenge,type){
    requireValid(credential?.type==='public-key' && credential.rawId?.byteLength>0 &&
      credential.rawId.byteLength<=1023 && credential.authenticatorAttachment!=='cross-platform');
    const response=credential.response;
    const client=JSON.parse(new TextDecoder().decode(response.clientDataJSON));
    requireValid(client.type===type && client.origin===location.origin && !client.crossOrigin &&
      (!client.topOrigin || client.topOrigin===location.origin) && client.challenge===encode(challenge));
    const create=type==='webauthn.create';
    const data=bytes(create?registrationData(response):response.authenticatorData);
    const rp=bytes(await hash(new TextEncoder().encode(location.hostname)));
    requireValid(data.length>=37 && rp.every((b,i)=>data[i]===b) && (data[32]&5)===5);
    if(create){
      const size=data[53]*256+data[54];
      requireValid((data[32]&64)!==0 && size===credential.rawId.byteLength && data.length>55+size &&
        encode(data.slice(55,55+size))===encode(credential.rawId));
    }
    return data;
  }
  // An ES256 authenticator supplies DER integers. Web Crypto expects two padded 32-byte values.
  function signatureBytes(input){
    const src=bytes(input),out=new Uint8Array(64);
    requireValid(src.length>=8 && src.length<=72 && src[0]===48 && src[1]===src.length-2);
    let pos=2;
    for(const offset of [0,32]){
      requireValid(src[pos++]===2);
      let n=src[pos++];
      requireValid(n>=1 && n<=33 && pos+n<=src.length && src[pos]<128);
      if(src[pos]===0 && n>1){requireValid(src[pos+1]>=128);n--;pos++;}
      requireValid(n<=32);out.set(src.subarray(pos,pos+n),offset+32-n);pos+=n;
    }
    requireValid(pos===src.length);
    return out;
  }
  async function enroll(signal){
    const challenge=random(),id=random();
    const credential=await navigator.credentials.create({signal,publicKey:{
      rp:{id:location.hostname,name:'ReelAttic'},
      user:{id,name:'ReelAttic '+encode(id).slice(0,6),displayName:'ReelAttic'},
      challenge,pubKeyCredParams:[{type:'public-key',alg:-7}],timeout:60000,attestation:'none',
      authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required',residentKey:'required',requireResidentKey:true}
    }});
    const data=await validate(credential,challenge,'webauthn.create');
    const key=await registrationKey(credential.response,data);
    return {id:encode(credential.rawId),user:encode(id),key:encode(key)};
  }
  async function verify(record,signal){
    const challenge=random();
    const credential=await navigator.credentials.get({signal,publicKey:{
      challenge,rpId:location.hostname,userVerification:'required',timeout:60000,
      allowCredentials:[{type:'public-key',id:decode(record.id),transports:['internal']}]
    }});
    const data=await validate(credential,challenge,'webauthn.get');
    const r=credential.response;
    requireValid(encode(credential.rawId)===record.id && (r.userHandle==null || encode(r.userHandle)===record.user));
    const signed=new Uint8Array(data.length+32);
    signed.set(data);signed.set(bytes(await hash(r.clientDataJSON)),data.length);
    const key=await keyFor(decode(record.key));
    return crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,signatureBytes(r.signature),signed);
  }
  return {supported,enroll,verify};
})();

let autoDevicePending=false;
let deviceAvailable=false,deviceProbe=0,deviceRequest=null,setup=null;
function savedDevice(){
  const config=loadPin();
  return config?.device?.id && config.device.key && config.device.user ? config.device : null;
}
function displayDevice(checking=false){
  const on=!!savedDevice(),pin=!!loadPin();
  const toggle=$('deviceToggle');
  toggle.setAttribute('aria-checked',String(on));
  // A registered key can still be disconnected using the PIN if device support changes.
  toggle.disabled=!pin || (!deviceAvailable && !on);
  const hint=!pin?'faceNeedsPin':deviceAvailable?'faceHelp':'faceUnsupported';
  $('deviceHint').textContent=tr(checking?'faceWait':hint);
  $('deviceUnlock').hidden=!(deviceAvailable && on);
}
async function probeDevice(){
  const n=++deviceProbe;
  displayDevice(true);
  const supported=await deviceAuth.supported();
  if(n!==deviceProbe)return;
  deviceAvailable=supported;
  displayDevice();
  if(!autoDevicePending || !state.locked || document.visibilityState==='hidden')return;
  autoDevicePending=false;
  if(!supported || !savedDevice() || legalPanel.open || unlocking || $('unlockPin').value || window.reelErasing)return;
  void verifyDevice();
}
function cancelDevice(){
  deviceRequest?.abort();deviceRequest=null;
  $('deviceUnlock').disabled=false;
  if(setup)clearTimeout(setup.timeout);
  setup=null;$('devicePin').value='';
  closeDialog($('deviceDialog'));
}
function pinBlocked(){return Date.now()<Number(store.get('pinDelay','0'));}
function recordBadPin(){
  const attempts=Number(store.get('pinFailures','0'))+1;
  if(attempts>=5){
    store.set('pinDelay',String(Date.now()+30000));store.set('pinFailures','0');
    return tr('tooMany');
  }
  store.set('pinFailures',String(attempts));return tr('incorrect');
}
function resetAttempts(){store.del('pinFailures');store.del('pinDelay');}
function unlockApp(){
  autoDevicePending=false;
  cancelDevice();resetAttempts();
  state.locked=false;
  delete document.documentElement.dataset.locked;
  $('unlockPin').value='';$('unlockError').textContent='';
  closeDialog($('lockDialog'));showConnection();void autoConnect();runPosterQueue();resumeDurations();
}
$('deviceToggle').onclick=()=>{
  if(state.locked || !$('settingsDialog').open || !loadPin() || $('deviceToggle').disabled)return;
  const remove=!!savedDevice();
  setup={remove,visit:lockVisit,config:store.get('pin'),verified:false};
  $('deviceTitle').textContent=tr(remove?'faceDisable':'faceEnable');
  $('deviceExplain').textContent=tr(remove?'faceRemove':'faceSetup');
  $('deviceConfirm').textContent=tr('confirmPin');$('deviceConfirm').disabled=false;
  $('devicePin').maxLength=pinLength()||8;
  $('devicePin').value='';$('devicePin').hidden=false;$('devicePin').disabled=false;
  $('deviceError').textContent='';
  showDialog($('deviceDialog'));
};
$('deviceCancel').onclick=cancelDevice;
$('deviceDialog').addEventListener('cancel',e=>{e.preventDefault();cancelDevice();});
$('deviceForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const session=setup,button=$('deviceConfirm'),input=$('devicePin'),error=$('deviceError');
  const active=()=>session && setup===session && session.visit===lockVisit && !state.locked &&
    $('deviceDialog').open && $('settingsDialog').open && document.visibilityState!=='hidden' &&
    store.get('pin')===session.config;
  if(!active() || button.disabled)return;
  button.disabled=true;error.textContent='';
  try{
    if(!session.verified){
      if(pinBlocked()){error.textContent=tr('wait');return;}
      const pin=input.value;input.value='';
      const ok=await checkPin(pin);
      if(!active())return;
      if(!ok){input.value='';error.textContent=recordBadPin();input.focus();return;}
      resetAttempts();session.verified=true;session.digits=pin.length;
      session.timeout=setTimeout(()=>{if(setup===session)cancelDevice();},120000);
      if(!session.remove){
        // Keep the WebAuthn call directly on a fresh user gesture in Safari.
        input.hidden=true;input.disabled=true;
        $('deviceExplain').textContent=tr('faceReady');
        button.textContent=tr('faceCreate');button.disabled=false;$('deviceTitle').focus({preventScroll:true});return;
      }
    }
    const config=JSON.parse(session.config);config.digits=session.digits;
    if(session.remove)delete config.device;
    else{
      deviceRequest=new AbortController();
      config.device=await deviceAuth.enroll(deviceRequest.signal);
    }
    if(!active())return;
    if(!store.set('pin',JSON.stringify(config)))throw Error();
    cancelDevice();displayDevice();
  }catch(err){
    if(active()){
      const hint=['NotSupportedError','SecurityError'].includes(err?.name)?'faceUnavailable':'faceFailed';
      error.textContent=tr(session.remove?'pinFail':hint);
    }
  }
  finally{if(setup===session){deviceRequest=null;button.disabled=false;}}
});
$('deviceUnlock').onclick=verifyDevice;
async function verifyDevice(){
  const record=savedDevice(),visit=lockVisit,original=store.get('pin');
  if(!record || !deviceAvailable || !state.locked || deviceRequest || unlocking || legalPanel.open || window.reelErasing || document.visibilityState==='hidden')return;
  autoDevicePending=false;
  const request=deviceRequest=new AbortController();
  $('deviceUnlock').disabled=true;$('unlockError').textContent='';
  const active=()=>request===deviceRequest && visit===lockVisit && state.locked && $('lockDialog').open &&
    document.visibilityState!=='hidden' && store.get('pin')===original;
  try{
    const ok=await deviceAuth.verify(record,request.signal);
    if(!active())return;
    if(ok===true)unlockApp();else throw Error();
  }catch{if(active())$('unlockError').textContent=tr('faceRetry');}
  finally{if(request===deviceRequest){deviceRequest=null;$('deviceUnlock').disabled=false;}}
}

function pinLength(){
  const n=loadPin()?.digits;
  return Number.isInteger(n) && n>=4 && n<=8?n:0;
}
function rememberLength(value){
  const cfg=loadPin();
  if(cfg && !pinLength() && /^[0-9]{4,8}$/.test(value)){
    store.set('pin',JSON.stringify({...cfg,digits:value.length}));
  }
}
function submitComplete(input,form,expected){
  input.addEventListener('input',event=>{
    if(event.isComposing || input.disabled || input.hidden)return;
    if(input===$('unlockPin') && state.locked){
      autoDevicePending=false;
      if(deviceRequest)cancelDevice();
    }
    const value=input.value;
    if(/^[0-9]{4,8}$/.test(value) && value.length===expected())form.requestSubmit();
  });
}
submitComplete($('unlockPin'),$('unlockForm'),pinLength);
submitComplete($('devicePin'),$('deviceForm'),()=>setup?.remove?0:pinLength());
let unlocking=false;
function renderPinSettings(){
  probeDevice();
  const container=$('pinState');container.replaceChildren();
  if(!window.isSecureContext || !window.crypto?.subtle){container.append(el('p','muted',tr('noPin')));return;}
  const config=loadPin();const form=el('form','pin-form');const first=pinInput(config?tr('currentPin'):tr('newPin'));form.append(first);
  let second;
  if(!config){
    second=pinInput(tr('repeatPin'));form.append(second);
    submitComplete(second,form,()=>first.value===second.value?first.value.length:0);
  }
  const button=el('button','primary-button',config?tr('pinOff'):tr('pinOn'));button.type='submit';form.append(button);
  const error=el('p','error-text');error.setAttribute('role','alert');form.append(error);container.append(form);
  const note=el('p','muted',config?tr('forgot'):tr('pinHelp'));note.classList.add('pin-note');container.append(note);
  async function disablePin(){
    if(pinBlocked()){error.textContent=tr('wait');return;}
    const visit=lockVisit,original=store.get('pin');
    const ok=await checkPin(first.value);
    if(visit!==lockVisit || state.locked || setup || !settingsPanel.open || store.get('pin')!==original)return;
    if(!ok){error.textContent=recordBadPin();return;}
    resetAttempts();store.del('pin');if(loadPin())throw Error();renderPinSettings();toast(tr('disabled'));
  }
  async function enablePin(){
    if(first.value!==second.value){error.textContent=tr('different');return;}
    const salt=[...crypto.getRandomValues(new Uint8Array(16))];
    const pin=first.value;
    const hash=await derivePin(pin,salt);
    if(loadPin() || state.locked || !settingsPanel.open || first.value!==pin || second.value!==pin)return;
    if(!store.set('pin',JSON.stringify({version:1,salt,hash,digits:pin.length})))throw Error();
    if(document.visibilityState==='hidden'){lockApp();return;}
    renderPinSettings();toast(tr('enabled'));
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(button.disabled)return;
    error.textContent='';
    if(!/^[0-9]{4,8}$/.test(first.value)){error.textContent=tr('digits');return;}
    button.disabled=true;
    try{
      if(config)await disablePin();
      else await enablePin();
    }catch{error.textContent=tr('pinFail');}finally{button.disabled=false;}
  });
}
// A PIN submitted before leaving the app must not unlock a later visit.
let lockVisit=0;
function lockApp(keepMovie=false){
  if(window.reelErasing || !loadPin() || state.locked)return;
  closeDialog(legalPanel);closeDialog(resetPanel);
  state.locked=true;cancelTransfer();backupStatus('');resetPull();$('reconnectBar').hidden=true;
  cancelDevice();displayDevice();
  document.documentElement.dataset.locked='true';
  if(state.demo)endDemo();
  closeSort();toggleLibraryMenu(false);$('toast').hidden=true;
  cancelImport();stopInfoProbe();pausePosters();
  stopInlinePreview();
  if(state.currentVideo && !keepMovie)closePlayer();
  dismissActions();actionRevision++;
  for(const id of ['removeDialog','manageDialog','addDialog','settingsDialog','copyDialog','infoDialog'])closeDialog($(id));
  $('unlockPin').maxLength=pinLength()||8;
  $('unlockPin').value='';$('unlockError').textContent='';showDialog($('lockDialog'));
  autoDevicePending=!!savedDevice();
  if(!autoDevicePending)$('unlockPin').focus({preventScroll:true});
  probeDevice();
}
$('lockDialog').addEventListener('cancel',e=>e.preventDefault());
$('unlockForm').addEventListener('submit',async e=>{e.preventDefault();if(unlocking || !state.locked)return;const pin=$('unlockPin').value;const error=$('unlockError');error.textContent='';
  if(pinBlocked()){$('unlockPin').value='';error.textContent=tr('wait');return;}
  const visit=lockVisit,original=store.get('pin');
  unlocking=true;$('unlockPin').readOnly=true;
  try{
    const valid=await checkPin(pin);
    if(visit!==lockVisit || !state.locked || document.visibilityState==='hidden' || original!==store.get('pin'))return;
    $('unlockPin').value='';
    if(valid){rememberLength(pin);unlockApp();return;}
    error.textContent=recordBadPin();
  }catch{if(visit===lockVisit && state.locked)error.textContent=tr('unlockFail');}
  finally{unlocking=false;$('unlockPin').readOnly=false;}
});
document.addEventListener('visibilitychange',()=>{
  if(window.reelErasing)return;
  if(document.visibilityState==='hidden'){
    lockVisit++;cancelDevice();closeSort();
    pausePosters();stopInlinePreview();$('unlockPin').value='';
    if(state.demo && state.currentVideo)cinemaPlayer.suspend();
    const keepMovie=!state.demo && state.currentVideo && cinemaPlayer.background();
    if(loadPin())lockApp(keepMovie);
  }else {cinemaPlayer.foreground();if(state.locked)probeDevice();else void autoConnect();runPosterQueue();resumeDurations();}
});
window.addEventListener?.('pageshow',event=>{if(event.persisted)void autoConnect();});
async function restoreCatalog(){
  const records=await persistence.load();
  if(window.reelErasing)return;
  restoreCatalogMetadata(records);
  restoreCatalogItems(records);
  restoreLibraryChoice();
  catalogIndex=null;state.restoring=false;
  render();await autoConnect();
}
function restoreCatalogMetadata(records){
  for(const row of records){
    if(row?.key===waitingKey && Array.isArray(row.refs))waitingFavorites=row.refs.filter(validRef);
    if(autoReconnect && row?.handle?.kind==='directory' && row.key===directoryKey(row.sourceId))
      storedFolders.set(row.sourceId,row.handle);
    if(row && row.key===exclusionKey(row.sourceId) && Array.isArray(row.excludedPaths))
      excluded.set(row.sourceId,row.excludedPaths.filter(p=>typeof p==='string' && p));
  }
}
function restoreCatalogItems(records){
  const seen=new Set(state.items.map(item=>item.key));
  for(const record of records){
    if(!record || seen.has(record.key))continue;
    const item=restoreRecord(record,'video-'+(++state.serial));
    if(!item || isExcluded(item.sourceId,pathInSource(item)))continue;
    item.searchText=searchText(item);seen.add(item.key);state.items.push(item);
    const match=/^Dateiauswahl (\d+)$/.exec(item.root);if(match)state.batches=Math.max(state.batches,Number(match[1]));
  }
}
function canSwipe(){
  return !legalPanel.open && !resetPanel.open && !$('manageDialog').open && !$('removeDialog').open && $('sortMenu').hidden && !pendingImport && !actions.open && !$('infoDialog').open && !$('copyDialog').open && !$('back').hidden && !state.locked && !state.currentVideo && $('libraryMenu').hidden &&
    !$('settingsDialog').open && !$('addDialog').open;
}
const topbar=document.querySelector?.('.topbar');
if(topbar){
  const measure=()=>{
    const root=document.documentElement;
    const full=Math.ceil(topbar.getBoundingClientRect().height);
    const height=window.visualViewport?.height || window.innerHeight;
    // In a very short window let the upper tool rows scroll away. Keep search
    // and chips reachable and leave enough space below for the reconnect action.
    const pinned=height<full+145 ? Math.min(full,Math.max(0,Math.min(58,height-145))) : full;
    root.style.setProperty('--bar-height',pinned+'px');
    root.style.setProperty('--bar-shift',(pinned-full)+'px');
    fitSort();
  };
  measure();
  if(window.ResizeObserver)new ResizeObserver(measure).observe(topbar);
  window.addEventListener('resize',measure);
  window.visualViewport?.addEventListener('resize',measure);
  window.visualViewport?.addEventListener('scroll',fitSort);
  window.addEventListener('scroll',fitSort,{passive:true});
}
let pull=null;
function canPull(){
  return !state.demo && (window.scrollY||0)<=0 && !!state.items.length && !state.locked && !state.currentVideo &&
    !state.restoring && !state.scanning && !pendingImport && $('libraryMenu').hidden &&
    $('sortMenu').hidden && !document.querySelector?.('dialog[open]');
}
function resetPull(){
  pull=null;
  if(!state.scanning)$('pullHint').hidden=true;
}
function movePull(event){
  const p=event.touches[0];
  if(event.touches.length!==1 || p.identifier!==pull.id || !canPull())return resetPull();
  const dx=Math.abs(p.clientX-pull.x),dy=p.clientY-pull.y;
  if(dy < -5 || (dx>8 && dx*1.35>dy))return resetPull();
  if(dy<=4 || dy<=dx){pull.ready=false;$('pullHint').hidden=true;return;}
  if(event.cancelable)event.preventDefault();
  stopInlinePreview();
  pull.ready=dy>=78;
  const hint=$('pullHint'),text=tr(pull.ready?'releaseNow':'pullMore');
  if(hint.textContent!==text)hint.textContent=text;
  hint.hidden=dy<22;
}
let drag=null;
document.addEventListener('touchstart',event=>{
  drag=null;resetPull();
  if(event.touches.length!==1)return;
  const finger=event.touches[0];
  if(finger.clientX>32 && canPull() && !event.target.closest('dialog,.topbar,input,video,.popover,.chips')){
    pull={id:finger.identifier,x:finger.clientX,y:finger.clientY,ready:false};return;
  }
  if(!canSwipe())return;
  const point=event.touches[0];
  if(point.clientX>32 || event.target.closest('button,input,video,dialog,.chips,.carousel,.popover'))return;
  drag={x:point.clientX,y:point.clientY,id:point.identifier};
  if(event.cancelable && point.clientX<=16)event.preventDefault();
},{passive:false});
document.addEventListener('touchmove',event=>{
  if(pull)return movePull(event);
  if(!drag)return;
  const p=event.touches[0];
  if(event.touches.length!==1 || p.identifier!==drag.id){drag=null;return;}
  const dx=p.clientX-drag.x,dy=Math.abs(p.clientY-drag.y);
  if(dx < -8 || (dy>12 && dy>dx)){drag=null;return;}
  if(dx>8 && dx>dy && event.cancelable)event.preventDefault();
},{passive:false});
document.addEventListener('touchcancel',()=>{drag=null;resetPull();},{passive:true});
document.addEventListener('touchend',event=>{
  if(pull){
    const p=event.changedTouches[0];
    const trigger=pull.ready && !event.touches.length && p?.identifier===pull.id && p.clientY-pull.y>=78 && canPull();
    resetPull();
    if(trigger){if(event.cancelable)event.preventDefault();requestRefresh();}
    return;
  }
  const start=drag;drag=null;
  if(!start || event.touches.length || !canSwipe())return;
  const p=event.changedTouches[0],dx=p.clientX-start.x;
  if(p.identifier===start.id && dx>=72 && dx>Math.abs(p.clientY-start.y)*1.8){
    if(event.cancelable)event.preventDefault();
    goBack();
  }
},{passive:false});
window.addEventListener?.('languagechange',()=>{
  if(window.reelErasing)return;
  syncReconnect();
  catalogIndex=null;folderSort=new Intl.Collator(locale,{numeric:true,sensitivity:'base'});
  applySettings();render();
  cinemaPlayer.localize();paintCoach();
  if(state.currentVideo)paintHeart($('playerFavorite'),state.currentVideo);
  if(pendingImport)presentConflict(pendingImport.question);
  if(setup)cancelDevice();
  if($('settingsDialog').open)renderPinSettings();
  if($('manageDialog').open && !$('removeDialog').open)showSources();

  $('unlockError').textContent='';$('toast').hidden=true;
});

window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change',applySettings);
// The demo has its own catalogue and history. No imports, storage writes,
// or persistent view preferences are needed to try the real UI.
// Release setting. A change ships with a new version of both editions.
const DEMO_ENABLED = false;
window.reelDemoEnabled=DEMO_ENABLED;
const coach=$('coach');
if(DEMO_ENABLED){
  for(const id of ['demoHelp','demoStart','demoLabel','demoDock'])$(id).hidden=false;
}
function demoNotice(){
  toast(tr('demoOnly'));
}
function measureCoach(){
  if(!state.demo)return;
  document.documentElement.style?.setProperty?.('--coach-h',Math.ceil(coach.offsetHeight)+'px');
}
if(window.ResizeObserver)new ResizeObserver(measureCoach).observe(coach);
function paintCoach(){
  const d=state.demo;
  if(!d)return;
  const n=d.step, ready=d.phase==='ready', failed=d.phase==='error';
  const root=document.documentElement;
  root.dataset.demo=ready?String(n):d.phase;
  coach.hidden=false;
  $('coachStep').textContent=ready?tr('demoStep',n):tr('demoLibrary');
  $('coachTitle').textContent=tr(ready?'lesson'+n:failed?'demoFail':'demoWait');
  $('coachText').textContent=tr(ready?'task'+n:failed?'demoOffline':'demoIntro');
  let tip='';
  if(ready && n===1)tip=tr('demoIntro');
  if(ready && n===2)tip=tr('demoExample');
  if(ready && n===4 && state.currentVideo && !$('pipToggle').hidden)tip=tr('demoPip');
  if(ready && n===5)tip=tr('demoOptions');
  $('coachTip').textContent=tip;
  $('coachTip').hidden=!tip;
  $('demoPrev').hidden=!ready || n===1;
  $('demoNext').hidden=!ready && !failed;
  $('demoNext').textContent=tr(failed?'demoRetry':n===5?'demoSetup':'demoNext');
  measureCoach();
}
function resetDemoView(){
  Object.assign(state,{favorites:false,root:null,folder:null,query:'',history:[]});
  $('searchInput').value='';
  render();$('chips').scrollLeft=0;
  window.scrollTo({top:0,behavior:'instant'});
}
async function loadDemo(){
  const d=state.demo;
  if(!d || d.phase==='loading')return;
  d.phase='loading';
  paintCoach();
  const controller=d.controller=new AbortController();
  const fail=()=>{
    if(state.demo!==d || d.controller!==controller || d.phase!=='loading')return;
    controller.abort();d.phase='error';paintCoach();
  };
  const timer=setTimeout(fail,30000);
  try{
    const movies=await window.loadDemoMovies(controller.signal);
    if(state.demo!==d || controller.signal.aborted || state.locked)return;
    d.phase='ready';
    state.items=movies;catalogIndex=null;
    resetDemoView();paintCoach();
  }catch{fail();}
  finally{clearTimeout(timer);}
}
function demoSourceBusy(){return state.restoring || state.scanning || connecting || importJob;}
function beginDemo(){
  if(!DEMO_ENABLED || window.reelErasing)return;
  if(state.demo || state.locked || state.currentVideo || pendingImport)return;
  if(demoSourceBusy()){toast(tr('loading'));return;}
  if(window.installingReelAttic){toast(tr('doingUpdate'));return;}
  closeDialog($('settingsDialog'));closeSort();toggleLibraryMenu(false);
  $('toast').hidden=true;
  const {items,root,folder,favorites,query,history,view,sort}=state;
  state.demo={saved:{items,root,folder,favorites,query,history,view,sort},position:capturePosition(null),step:1};
  state.items=[];catalogIndex=null;state.sort='name';state.view='grid';
  applySettings();syncSort();resetDemoView();fitPinViewport();
  const task=loadDemo();
  if(keyboardNavigation)$('coachTitle').focus({preventScroll:true});
  return task;
}
function endDemo(){
  const d=state.demo;
  if(!d)return;
  d.controller?.abort();
  if(state.currentVideo)closePlayer();
  closeSort();toggleLibraryMenu(false);stopInlinePreview();resetPosterQueue();
  $('toast').hidden=true;coach.hidden=true;
  delete document.documentElement.dataset.demo;
  state.demo=null;
  Object.assign(state,d.saved);
  $('searchInput').value=state.query;catalogIndex=null;
  applySettings();syncSort();render();
  d.position.generation=++returnGeneration;
  restorePosition(d.position);
  if(keyboardNavigation && !state.locked)(state.items.length?$('settingsButton'):$('demoStart')).focus({preventScroll:true});
}
function changeLesson(delta){
  const d=state.demo;
  if(!d || state.locked)return;
  if(d.phase==='error')return loadDemo();
  if(d.phase!=='ready')return;
  const next=d.step+delta;
  if(next===6){endDemo();return chooseFolder();}
  if(next<1 || next>5)return;
  if(state.currentVideo)closePlayer();
  closeSort();toggleLibraryMenu(false);stopInlinePreview();
  d.step=next;
  // Deadvlei must also be findable after opening a different folder.
  if(next<=2 || next===5 || !state.cards.size){
    ++returnGeneration;
    if(next===1 || next===5){state.view='grid';applySettings();}
    resetDemoView();
  }
  paintCoach();
  if(keyboardNavigation)$('coachTitle').focus({preventScroll:true});
}
if(DEMO_ENABLED){
  $('demoStart').onclick=beginDemo;
  $('demoSettings').onclick=beginDemo;
  $('demoPrev').onclick=()=>changeLesson(-1);
  $('demoNext').onclick=()=>changeLesson(1);
  $('leaveDemo').onclick=endDemo;
  window.addEventListener?.('pagehide',()=>{if(state.demo)endDemo();});
}

// The legal reader has no route into settings, even when opened above the lock.
const legalPanel=$('legalDialog'),resetPanel=$('resetDialog');
function displayLegal(page){
  if(window.reelErasing || state.demo)return;
  if(state.locked && !legalPanel.open){autoDevicePending=false;lockVisit++;cancelDevice();$('unlockPin').value='';}
  for(const name of ['notice','privacy','licence']){
    $(name+'Page').hidden=page!==name;
    $(name+'Tab').setAttribute('aria-current',String(page===name));
  }
  showDialog(legalPanel);
  $('legalBody').scrollTop=0;
  $(page+'Tab').scrollIntoView?.({block:'nearest',inline:'nearest'});
  schedulePinViewport();
}
for(const name of ['notice','privacy','licence']){
  $(name+'Tab').onclick=()=>displayLegal(name);
}
$('openNotice').onclick=()=>displayLegal('notice');
$('openLicence').onclick=()=>displayLegal('licence');
for(const id of ['welcomePrivacy','lockPrivacy','openPrivacy'])$(id).onclick=()=>displayLegal('privacy');
$('legalBody').addEventListener('click',event=>{
  if(!event.target.closest('a[data-notice]'))return;
  event.preventDefault();displayLegal('notice');$('legalBody').focus({preventScroll:true});
});
allowBackdrop(legalPanel);

// Stop pending writes and invalidate all previously captured playback and import callbacks.
// The final dialog cannot dismiss into a stale copy of the library.
function retireSession(){
  if(window.reelErasing)return;
  window.reelErasing=true;cancelTransfer();waitingFavorites=[];lockVisit++;returnGeneration++;actionRevision++;
  document.documentElement.dataset.retired='true';
  delete document.documentElement.dataset.locked;
  clearTimeout(searchTimer);clearTimeout(sortTimer);clearTimeout(state.toastTimer);
  for(const item of state.items)item.detached=true;
  if(state.demo)state.demo.controller?.abort();
  state.demo=null;
  cancelDevice();cancelImport();stopInfoProbe();resetPosterQueue();
  stopInlinePreview();if(state.currentVideo)closePlayer();
  slotObserver?.disconnect();posterObserver?.disconnect();
  for(const item of state.items){
    if(item.url)URL.revokeObjectURL(item.url);
    item.file=null;item.url=null;item.poster='';
  }
  excluded.clear();storedFolders.clear();sessionFolders.clear();
  favoriteShelf=null;catalogIndex=renderedIndex=null;state.cards.clear();chipByPath.clear();activeChip=null;
  Object.assign(state,{items:[],root:null,folder:null,query:'',history:[]});
  for(const id of ['filesInput','refreshInput','folderInput','searchInput','unlockPin']){
    $(id).value='';$(id).relink=null;
  }
  for(const id of ['catalog','chips','libraryMenu','pinState'])$(id).replaceChildren();
  $('unlockError').textContent='';
  closeDialog(legalPanel);
  for(const panel of document.querySelectorAll('dialog[open]'))if(panel!==resetPanel)closeDialog(panel);
  $('resetDetails').hidden=true;$('resetConfirm').hidden=true;$('resetCancel').hidden=true;
  $('resetHeading').setAttribute('data-i','resetTitle');
  $('resetHeading').textContent=tr('resetTitle');
  $('resetRestart').hidden=true;
  showDialog(resetPanel);
}
function reportReset(key){
  $('resetStatus').textContent=tr(key);
  $('resetRestart').hidden=key==='resetWorking';
}
function otherWindowReset(){
  if(window.reelErasing)return;
  retireSession();
  try{sessionStorage.removeItem('mediathek.ready.180');}catch{}
  reportReset('resetOther');
}
function clearKeys(storage,keys){
  for(const key of keys){
    storage.removeItem(key);
    if(storage.getItem(key)!==null)throw Error('Storage not cleared');
  }
}
function canWipeData(){
  return resetPanel.open && settingsPanel.open && !state.locked && !state.demo && !window.reelErasing &&
    !state.restoring && !pendingImport && !state.scanning && !window.installingReelAttic;
}
async function wipeData(){
  if(!canWipeData())return;
  retireSession();reportReset('resetWorking');
  let complete=true;
  try{
    // Do not remove the PIN if deleting the catalogue was blocked.
    await persistence.destroy();
  }catch{reportReset('resetError');return;}
  try{
    const names=['theme','view','size','sort','playerMode','autoReconnect','folderLinks','lastSource','pinDelay','pinFailures','pin'];
    clearKeys(localStorage,names.map(name=>'mediathek.'+name));
  }catch{complete=false;}
  try{
    if('sessionStorage' in window)clearKeys(sessionStorage,
      ['12','13','14','15','16','161','162','163','170','180'].map(tag=>'mediathek.ready.'+tag));
  }catch{complete=false;}
  try{
    if(resetPanel.dataset.web==='yes'){
      await window.eraseOfflineData();
    }
  }catch{complete=false;}
  reportReset(complete?'resetDone':'resetError');
}
$('resetOpen').onclick=()=>{
  if(!settingsPanel.open || state.locked || state.demo || window.reelErasing)return;
  if(state.restoring || pendingImport || state.scanning || window.installingReelAttic){
    toast(tr('loading'));return;
  }
  showDialog(resetPanel);schedulePinViewport();
};
$('resetCancel').onclick=()=>{if(!window.reelErasing)closeDialog(resetPanel);};
resetPanel.addEventListener('cancel',e=>{if(window.reelErasing)e.preventDefault();});
$('resetConfirm').onclick=wipeData;
$('resetRestart').onclick=()=>location.reload();

installSettings();render();if(loadPin())lockApp();
restoreCatalog();
