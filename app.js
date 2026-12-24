import {createReelPlayer} from './reel-player.js';
import {isVideo, pathParts, stamp, collectFolders, matchItems, searchText, formatTime, makePreviewSegments, catalogKey, catalogRecord, restoreRecord} from './catalog-model.js';

const $ = id => document.getElementById(id);
const state = {items:[],root:null,folder:null,query:'',history:[],view:'grid',size:'medium',theme:'system',batches:0,serial:0,posterQueue:[],posterRunning:0,cards:new Map(),currentVideo:null,toastTimer:null,locked:false,storageAvailable:null,restoring:true};
const store = {
  get(key,fallback='') { try { return localStorage.getItem('mediathek.'+key) ?? fallback; } catch { return fallback; } },
  set(key,value) { try { localStorage.setItem('mediathek.'+key,value);return true; } catch { return false; } },
  del(key) { try { localStorage.removeItem('mediathek.'+key); } catch {} }
};
// Only catalogue metadata, playback positions and small preview images are stored. Never store File or video bytes.
const persistence = (() => {
  let opening;
  let writes = Promise.resolve();
  function open() {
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
      request.onsuccess = () => finish(request.result);
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    });
    return opening;
  }
  async function load() {
    const db=await open();state.storageAvailable=!!db;if(!db)return [];
    return new Promise(resolve => {
      let finished=false;
      const timeout=setTimeout(()=>finish([],false),8000);
      function finish(records,ok){if(finished)return;finished=true;clearTimeout(timeout);if(!ok)state.storageAvailable=false;resolve(records);}
      try { const tx=db.transaction('videos','readonly'); const request=tx.objectStore('videos').getAll();
        request.onsuccess=()=>finish(Array.isArray(request.result)?request.result:[],true);
        request.onerror=()=>finish([],false);
      } catch { finish([],false); }
    });
  }
  function saveMany(items,removed=[]) {
    const records=items.map(catalogRecord);
    writes=writes.then(async()=>{
      const db=await open();if(!db){state.storageAvailable=false;return false;}
      return new Promise(resolve=>{
        try {const tx=db.transaction('videos','readwrite');const target=tx.objectStore('videos');for(const key of removed)target.delete(key);for(const record of records)target.put(record);
          tx.oncomplete=()=>resolve(true);tx.onerror=()=>{state.storageAvailable=false;resolve(false);};tx.onabort=()=>{state.storageAvailable=false;resolve(false);};
        }catch{state.storageAvailable=false;resolve(false);}
      });
    });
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
  return {load,save,saveMany,clear};
})();
const el = (tag,className,text) => {const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
const icon = (id,cls='') => {const e=document.createElementNS('http://www.w3.org/2000/svg','svg');if(cls)e.setAttribute('class',cls);e.setAttribute('aria-hidden','true');const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#'+id);e.append(use);return e;};
const toast = msg => {const t=$('toast');t.textContent=msg;t.hidden=false;clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>t.hidden=true,4500);};
const showDialog = d => {if (!d.open) d.showModal();};
const closeDialog = d => {if (d.open) d.close();};
function installSettings() {
  state.theme=['system','light','dark'].includes(store.get('theme','system'))?store.get('theme','system'):'system';
  state.view=['grid','list'].includes(store.get('view','grid'))?store.get('view','grid'):'grid';
  state.size=['small','medium','large'].includes(store.get('size','medium'))?store.get('size','medium'):'medium';
  applySettings();
}
function applySettings() {
  document.documentElement.dataset.theme=state.theme;
  const dark=state.theme==='dark'||(state.theme==='system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.querySelector?.('meta[name=theme-color]')?.setAttribute('content',dark?'#000000':'#f4f4f5');
  document.documentElement.dataset.size=state.size;
  document.querySelectorAll('[data-theme]').forEach(x=>{if(x.tagName==='BUTTON') x.setAttribute('aria-pressed',String(x.dataset.theme===state.theme));});
  document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.view===state.view)));
  document.querySelectorAll('[data-size]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.size===state.size)));
  $('viewButton').setAttribute('aria-label',state.view==='grid'?tr('listView'):tr('gridView'));
  $('viewButton').replaceChildren(icon(state.view==='grid'?'list':'grid'));
}
function setView(value) {state.view=value;store.set('view',value);applySettings();render(null,pageRange);}
function presentAdd() { if(state.restoring){toast(tr('loading'));return;}showDialog($('addDialog')); }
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
function sourceInventory(folders,loose){
  const sources=new Map(),singles=new Map(),unbound=new Map(),labels=new Set();
  // Index only the requested names and metadata. No file data is read.
  for(const file of loose)singles.set(stamp(file),[]);
  for(const item of state.items){
    labels.add(item.root);
    if(singles.size)singles.get(stamp(item))?.push(item);
    if(!hasFolder(item)){
      if(folders.size){
        const key=stamp(item);
        if(!unbound.has(key))unbound.set(key,[]);
        unbound.get(key).push(item);
      }
      continue;
    }
    const {sourceId,sourceName,root}=item;
    if(!folders.has(sourceName))continue;
    if(!sources.has(sourceId))sources.set(sourceId,{sourceId,sourceName,root,files:new Map()});
    sources.get(sourceId).files.set(pathInSource(item),item);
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
$('sourceDialog').addEventListener('close',()=>{if(!$('sourceDialog').open)pendingImport=null;});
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
  showDialog(dialog);dialog.scrollTop=0;$('sourceCancel').focus({preventScroll:true});
}
function continueImport(plan,answer){
  if(state.locked || state.currentVideo){cancelImport();return;}
  const step=plan.next(answer);
  if(!step.done){
    pendingImport={plan,question:step.value};
    presentConflict(step.value);return;
  }
  cancelImport();
  if(step.value)commitImport(step.value);
}
function sourceRow(source,files,refresh){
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
  if(changed)details.push(tr('resetCount',changed));
  return {title:tr(refresh?'refreshSource':'linkSource',source.root),detail:details.join(' · '),value:source};
}
// Resolve the complete selection before any mutation. A cancelled question also
// discards earlier answers, proposed removals and any uncommitted file references.
function* planImport(entries,fallbackRoot,fromDirectory,refreshName){
  const refreshing=refreshName!==null;
  const folders=new Map(),loose=new Set();
  if(refreshing)folders.set(refreshName,new Map());
  for(const entry of entries){
    const file=entry.file||entry;
    if(!isVideo(file))continue;
    const relative=entry.relative || file.webkitRelativePath || '';
    if(!relative.includes('/')){loose.add(file);continue;}
    const parts=relative.split('/'),name=parts.shift();
    if(!name || parts.some(p=>!p || p==='.' || p==='..') || parts.at(-1)!==file.name){
      toast(tr('badPath'));return;
    }
    if(!folders.has(name))folders.set(name,new Map());
    const files=folders.get(name),path=parts.join('/');
    if(files.has(path) && files.get(path)!==file){toast(tr('badPath'));return;}
    files.set(path,file);
  }
  if(refreshing && (folders.size!==1 || loose.size)){toast(tr('badPath'));return;}
  const {sources,singles,unbound,labels}=sourceInventory(folders,loose);
  const changes=[],removed=[],claimed=new Set();
  // An exact File reference later in the selection takes precedence over
  // a different file that happens to have the same metadata.
  const inFolders=new WeakSet();
  if(unbound.size || loose.size)for(const files of folders.values())for(const file of files.values())inFolders.add(file);
  let refreshRoot=null,batches=state.batches;
  for(const [name,files] of folders){
    const candidates=sources.filter(s=>s.sourceName===name);
    if(refreshing && !candidates.length){toast(tr('wrongRoot',name));return;}
    let selected=candidates.find(s=>{
      if(!files.size)return false;
      for(const [path,file] of files)if(s.files.get(path)?.file!==file)return false;
      return true;
    });
    if(!selected && candidates.length){
      // Name, size and timestamp are hints only. Even a perfect metadata
      // match cannot establish that two parent directories are identical.
      if(refreshing && candidates.length===1 && !files.size)selected=candidates[0];
      else{
        const first=files.values().next().value;
        selected=yield {
          title:refreshing?'refreshWhich':'folderClash',name,
          explanation:refreshing?'refreshExplain':'folderExplain',
          incoming:first?describeOriginal(first):tr('none'),
          extra:refreshing?null:'extraFolder',rows:candidates.map(s=>sourceRow(s,files,refreshing))
        };
      }
    }
    const source=selected||allocateSource(name,labels);
    if(refreshing){
      refreshRoot=source.root;
      for(const [path,item] of source.files)if(!files.has(path))removed.push(item);
      if(removed.length && !confirm(tr('missing',refreshRoot,removed.length)))return;
    }
    for(const [path,file] of files){
      let existing=selected?.files.get(path);
      if(existing?.file===file && !existing.failures && !refreshing)continue;
      if(!existing && unbound.size){
        const matches=unbound.get(stamp(file));
        if(matches){
          const possible=matches.filter(i=>!claimed.has(i) && (i.file===file || !inFolders.has(i.file)));
          const exact=possible.filter(i=>i.file===file);
          if(exact.length===1)existing=exact[0];
          else if(possible.length)existing=yield fileQuestion(file,possible,source.root+'/'+path);
        }
      }
      if(existing)claimed.add(existing);
      changes.push({file,source,path,existing,fromFolder:true});
    }
  }
  let batch=null;
  const batchNames=new Set();
  for(const file of loose){
    if(inFolders.has(file))continue;
    const matches=singles.get(stamp(file))||[];
    if(matches.some(i=>i.file===file && !i.failures))continue;
    const possible=matches.filter(i=>!claimed.has(i));
    const existing=possible.length ? yield fileQuestion(file,possible) : null;
    if(existing){
      claimed.add(existing);
      changes.push({file,existing,fromFolder:false});
      continue;
    }
    if(!batch || batchNames.has(file.name)){
      let name=!batch && fallbackRoot?fallbackRoot:'';
      if(!name || labels.has(name)){
        do{name='Dateiauswahl '+(++batches);}while(labels.has(name));
      }
      const m=/^Dateiauswahl (\d+)$/.exec(name);
      if(m)batches=Math.max(batches,Number(m[1]));
      batch=allocateSource(name,labels);batchNames.clear();
    }
    batchNames.add(file.name);
    changes.push({file,source:batch,path:file.name,fromFolder:false});
  }
  return {changes,removed,refreshRoot,batches,noPaths:fromDirectory && loose.size>0,
    selected:loose.size>0 || folders.size>0};
}
function addFiles(entries,fallbackRoot='',fromDirectory=false,refreshName=null){
  if(state.locked || pendingImport || state.currentVideo || state.restoring)return;
  continueImport(planImport(entries,fallbackRoot,fromDirectory,refreshName));
}
function commitImport({changes,removed,refreshRoot,batches,noPaths,selected}){
  if(!changes.length && !removed.length){toast(tr(selected?'alreadyAdded':'none'));return;}
  stopInlinePreview();
  state.batches=batches;
  const writes=[],deletedKeys=removed.map(i=>i.key);
  const promoted=[];
  if(removed.length){
    const remove=new Set(removed);
    for(const item of removed)if(item.url)URL.revokeObjectURL(item.url);
    state.items=state.items.filter(item=>!remove.has(item));
  }
  let added=0,relinked=0;
  for(const {file,source,path,existing,fromFolder} of changes){
    if(existing){
      const changed=stamp(existing)!==stamp(file);
      const adopt=fromFolder && !hasFolder(existing);
      if(adopt){
        const {root,sourceId,sourceName}=source;
        const {folder,folderName}=pathParts(root+'/'+path,root);
        deletedKeys.push(existing.key);
        promoted.push({oldRoot:existing.root,root,folder});
        Object.assign(existing,{root,sourceId,sourceName,folder,folderName,fromFolder:true,
          key:catalogKey(root,folder,file.name,sourceId)});
        existing.searchText=searchText(existing);
      }
      if(existing.url)URL.revokeObjectURL(existing.url);
      existing.file=file;existing.url=null;existing.failures=0;existing.previewRequested=false;
      if(changed){
        existing.size=file.size;existing.lastModified=file.lastModified;
        existing.position=0;existing.width=existing.height=null;existing.verified=false;
        existing.poster='';existing.duration=NaN;
      }
      if(changed || adopt)writes.push(existing);
      relinked++;continue;
    }
    const {root,sourceId,sourceName}=source;
    const {folder,folderName}=pathParts(fromFolder?root+'/'+path:'',root);
    const key=catalogKey(root,folder,file.name,sourceId);
    const item={id:'video-'+(++state.serial),file,url:null,sourceId,sourceName,root,folder,folderName,
      fromFolder,name:file.name.replace(/\.[^.]+$/,''),fileName:file.name,size:file.size,
      lastModified:file.lastModified,duration:NaN,poster:'',position:0,key,previewRequested:false};
    state.items.push(item);writes.push(item);added++;
  }
  catalogIndex=null;
  if(writes.length || deletedKeys.length){
    // Delete old keys and put the new folder records in one transaction.
    persistence.saveMany(writes,deletedKeys).then(ok=>{if(!ok)toast(tr('saveFail'));});
  }
  if(refreshRoot || promoted.length){
    const {roots,paths}=libraryIndex();
    const valid=snap=>(!snap.root || roots.includes(snap.root)) && (!snap.folder || paths.has(snap.folder));
    state.history=state.history.filter(valid);
    if(!valid(state) && promoted.length){
      const moved=promoted.filter(p=>p.oldRoot===(state.folder || state.root));
      const target=moved[0];
      if(target && moved.every(p=>p.root===target.root)){
        state.root=target.root;
        state.folder=state.folder && moved.every(p=>p.folder===target.folder)?target.folder:null;
      }
    }
    if(!valid(state)){
      const prev=state.history.pop();
      state.root=prev?.root || null;state.folder=prev?.folder || null;
      state.query=prev?.query || '';$('searchInput').value=state.query;
    }
  }
  render();
  if(refreshRoot)toast(tr('updated',refreshRoot,added,removed.length));
  else if(noPaths)toast(tr('noPaths'));
  else if(state.storageAvailable===false)toast(tr('storageFail'));
  else toast(tr('counts',added,relinked));
}

async function readFolderHandle(handle, prefix=handle.name, output=[]) {
  for await (const entry of handle.values()) {
    if(entry.kind==='directory') await readFolderHandle(entry,`${prefix}/${entry.name}`,output);
    else if(entry.kind==='file') {const file=await entry.getFile();output.push({file,relative:`${prefix}/${entry.name}`});}
  }
  return output;
}
async function chooseFolder(){
  closeDialog($('addDialog'));
  if(typeof window.showDirectoryPicker==='function') {
    try {const handle=await window.showDirectoryPicker({mode:'read'});const entries=await readFolderHandle(handle);addFiles(entries,handle.name,true);}
    catch(e){if(e.name!=='AbortError')toast(tr('readFail'));}
  } else {
    $('folderInput').value='';$('folderInput').click();
  }
}
let folderSort=new Intl.Collator(locale,{numeric:true,sensitivity:'base'});
// Only rebuild on catalogue mutations or a locale change. Keep metadata out of the index.
let catalogIndex=null,renderedIndex=null,renderedRoot,renderedFolder;
function libraryIndex(){
  if(catalogIndex)return catalogIndex;
  const grouped=new Map(),roots=new Set();
  let offline=false,lacksPaths=false;
  for(const item of state.items){
    roots.add(item.root);
    if(!item.file)offline=true;
    if(!hasFolder(item))lacksPaths=true;
    item.searchText ??= searchText(item);
    if(!grouped.has(item.folder))grouped.set(item.folder,[]);
    grouped.get(item.folder).push(item);
  }
  const folders=collectFolders(state.items);
  const paths=new Set(folders.map(f=>f.path));
  const sections=[...grouped.keys()].sort(folderSort.compare);
  catalogIndex={grouped,roots:[...roots].sort(folderSort.compare),folders,sections,paths,offline,lacksPaths};
  return catalogIndex;
}
function refreshFolder(entries,handleName=''){
  if(!entries.length && !handleName){toast(tr('none'));return;}
  const paths=entries.map(e=>e.relative || e.webkitRelativePath || '');
  const root=handleName || paths[0].split('/')[0];
  if(!root || paths.some(p=>!p.startsWith(root+'/'))){
    toast(tr('badPath'));return;
  }
  addFiles(entries,'',true,root);
}
async function requestRefresh(){
  if(state.restoring || state.scanning || state.locked || pendingImport)return;
  if(!state.items.length || state.items.every(i=>!hasFolder(i))){presentAdd();return;}
  if(typeof window.showDirectoryPicker==='function'){
    try{
      const handle=await window.showDirectoryPicker({mode:'read'});
      state.scanning=true;$('refreshButton').disabled=true;
      const entries=await readFolderHandle(handle);
      if(!state.locked)refreshFolder(entries,handle.name);
    }catch(error){if(error.name!=='AbortError')toast(tr('readFail'));}
    finally{state.scanning=false;$('refreshButton').disabled=state.restoring;}
  }else{
    const picker=$('refreshInput');
    if(!('webkitdirectory' in picker)){presentAdd();return;}
    picker.value='';picker.click();
  }
}
function remember(){
  state.history.push({root:state.root,folder:state.folder,query:state.query,range:pageRange && {...pageRange},y:window.scrollY||0,
    chips:$('chips').scrollLeft||0,rows:Array.from(document.querySelectorAll('.carousel'),row=>row.scrollLeft)});
}
function selectRoot(root){
  if(state.root===root && !state.folder && !state.query)return;
  remember();state.root=root;state.folder=null;state.query='';$('searchInput').value='';
  render();$('chips').scrollLeft=0;window.scrollTo({top:0,behavior:'auto'});
}
function openFolder(folder){
  if(state.folder===folder && !state.query)return;
  remember();state.folder=folder;state.query='';$('searchInput').value='';
  render();$('chips').scrollLeft=0;window.scrollTo({top:0,behavior:'auto'});
}
function goBack(){
  const prev=state.history.pop();
  if(prev){state.root=prev.root;state.folder=prev.folder;state.query=prev.query;}
  else if(state.folder){state.folder=null;state.query='';}
  else if(state.root){state.root=null;state.query='';}
  else if(state.query){state.query='';}
  else return;
  $('searchInput').value=state.query;render(null,prev?.range);
  $('chips').scrollLeft=prev?.chips || 0;
  if(prev?.rows)document.querySelectorAll('.carousel').forEach((row,i)=>row.scrollLeft=prev.rows[i]||0);
  window.scrollTo({top:prev?.y || 0,behavior:'auto'});
}
function buildChips(){
  const target=$('chips');target.replaceChildren();
  const all=el('button','chip',tr('allFolders'));
  all.type='button';
  all.onclick=()=>selectRoot(state.root);
  target.append(all);
  let folders=libraryIndex().folders;
  if(state.root)folders=folders.filter(f=>f.root===state.root);
  if(state.folder){const prefix=state.folder+'/';folders=folders.filter(f=>f.path.startsWith(prefix) && !f.path.slice(prefix.length).includes('/'));}
  if(state.folder){
    const current=el('button','chip active',displayFolder(state.folder.split('/').pop()));current.type='button';current.setAttribute('aria-current','location');current.onclick=()=>openFolder(state.folder);target.append(current);
  }
  for(const f of folders){const button=el('button','chip',displayFolder(f.name));button.type='button';button.title=f.path;button.setAttribute('aria-label',tr('openFolder',f.path));button.onclick=()=>openFolder(f.path);target.append(button);}
  target.parentElement.hidden=false;
  syncOverviewChip();
}
function syncOverviewChip(){
  // Keep the chip nodes, scroll offset and focus stable while typing.
  const all=$('chips').children[0];
  const active=!state.folder && !state.query;
  all.className=active?'chip active':'chip';
  all.setAttribute('aria-current',active?'location':'false');
}
function buildMenu(){
  const label=$('libraryLabel'),button=$('libraryButton');
  const name=state.root?displayFolder(state.root):tr('all');
  label.hidden=!state.items.length;
  label.textContent=label.hidden?'':name;
  button.title=label.hidden?tr('library'):name;
  button.setAttribute('aria-label',label.hidden?tr('library'):name+' · '+tr('library'));
  const menu=$('libraryMenu');menu.replaceChildren();
  const options=[{name:tr('all'),root:null},...libraryIndex().roots.map(name=>({name,root:name}))];
  for(const opt of options){const b=el('button',state.root===opt.root?'active':'',opt.root?displayFolder(opt.name):opt.name);b.type='button';b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(state.root===opt.root));b.addEventListener('click',()=>{selectRoot(opt.root);toggleLibraryMenu(false);});menu.append(b);}
}
function toggleLibraryMenu(open){$('libraryMenu').hidden=!open;$('libraryButton').setAttribute('aria-expanded',String(open));}
function render(targetItem=null,range=null){
  if(actions.open)dismissActions();
  actionRevision++;
  clearTimeout(searchTimer);pendingSearch=false;
  pageRange=null;
  resetPosterQueue();
  stopInlinePreview();
  if(posterObserver)posterObserver.disconnect();
  const has=state.items.length>0;
  $('emptyState').hidden=has;$('libraryContent').hidden=!has;$('back').hidden=state.history.length===0 && !state.folder && !state.root && !state.query;
  $('refreshButton').disabled=state.restoring || !!state.scanning;
  $('storageWarning').hidden=state.storageAvailable!==false;
  $('searchInput').disabled=!has;
  const data=libraryIndex();
  if(renderedIndex!==data || renderedRoot!==state.root)buildMenu();
  if(has && (renderedIndex!==data || renderedRoot!==state.root || renderedFolder!==state.folder))buildChips();
  else if(has)syncOverviewChip();
  renderedIndex=data;renderedRoot=state.root;renderedFolder=state.folder;
  if(!has){$('catalog').replaceChildren();$('chips').replaceChildren();state.cards.clear();return;}
  const matching=state.query ? matchItems(state.items,state.root,state.folder,state.query)
    : state.folder ? (data.grouped.get(state.folder)||[]) : state.items;
  const catalog=$('catalog');catalog.replaceChildren();state.cards.clear();
  $('noResults').hidden=matching.length>0 || (!state.query && !state.folder);
  const {offline,lacksPaths}=data;
  $('selectionHint').hidden=!(offline || lacksPaths || state.storageAvailable===false);
  $('selectionHint').textContent=state.storageAvailable===false?tr('storageFail'):offline?tr('reconnect'):lacksPaths?tr('noPaths'):'';
  if(state.folder || state.query){
    if(state.query){const h=el('h2','results-title',tr('results'));catalog.append(h);}
    const container=el('div',state.view==='list'?'video-list':'video-grid');
    catalog.append(container);
    const target=targetItem?Math.max(0,matching.indexOf(targetItem)):0;
    const start=range && range.start<matching.length?range.start:Math.floor(target/pageSize)*pageSize;
    const end=Math.min(matching.length,Math.max(start+pageSize,range?.end||0));
    renderPages(container,matching,start,end,catalog);
    return;
  }
  const {grouped,sections}=data;
  for(const folder of sections){
    if(state.root && grouped.get(folder)[0].root!==state.root)continue;
    const section=el('section','catalog-section');
    const title=el('h2');const button=el('button','section-title');button.type='button';
    button.append(document.createTextNode(displayFolder(folder.split('/').pop())));const chev=el('span',null,'›');chev.setAttribute('aria-hidden','true');button.append(chev);button.onclick=()=>openFolder(folder);title.append(button);section.append(title);
    const parts=folder.split('/');if(parts.length>1){section.append(el('p','section-path',parts.slice(0,-1).join(' / ')));}else{section.append(el('p','section-path',' '));}
    const container=el('div',state.view==='list'?'video-list':'carousel');
    const videos=grouped.get(folder);
    for(const item of videos.slice(0,12))container.append(makeCard(item));
    if(videos.length>12){const more=el('button','more-videos',tr('allVideos',videos.length));more.type='button';more.onclick=()=>openFolder(folder);container.append(more);}
    section.append(container);catalog.append(section);
  }
}
// On a direct jump render the requested page first. Both neighbours stay reachable.
const pageSize=48;
let pageRange=null;
function renderPages(container,items,start,end,parent){
  pageRange={start,end};
  for(let i=start;i<end;i++)container.append(makeCard(items[i]));
  if(start>0){
    const earlier=el('button','secondary-list-button earlier',tr('earlier',start));
    earlier.type='button';
    earlier.onclick=()=>{
      const next=Math.max(0,start-pageSize);
      const cards=[];
      for(let i=next;i<start;i++)cards.push(makeCard(items[i]));
      container.prepend(...cards);start=next;pageRange.start=start;
      if(start)earlier.textContent=tr('earlier',start);else earlier.remove();
      cards[0].querySelector('.artwork')?.focus({preventScroll:true});
    };
    parent.insertBefore(earlier,container);
  }
  if(end<items.length){
    const more=el('button','secondary-list-button',tr('more',items.length-end));
    more.type='button';
    more.onclick=()=>{
      const next=Math.min(end+pageSize,items.length);
      for(let i=end;i<next;i++)container.append(makeCard(items[i]));
      end=next;pageRange.end=end;
      if(end<items.length)more.textContent=tr('more',items.length-end);else more.remove();
    };
    parent.append(more);
  }
}
let inlinePreview=null;
const posterTargets=new WeakMap(),visible=new Set(),nearby=new Set(),probes=new Map();
const posterObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries=>{
  for(const entry of entries){
    const item=posterTargets.get(entry.target);
    if(!item || !entry.target.isConnected)continue;
    if(entry.isIntersecting){
      nearby.add(item);
      if(!item.poster || item.verified)queuePoster(item);
      else verifyExisting(item);
    }else{
      nearby.delete(item);visible.delete(item);
      probes.get(item)?.abort();
    }
  }
  runPosterQueue();
},{rootMargin:'160px 100px'}) : null;
const viewportObserver=posterObserver?new IntersectionObserver(entries=>{
  for(const entry of entries){
    const item=posterTargets.get(entry.target);
    if(!item || !entry.target.isConnected)continue;
    if(entry.isIntersecting)visible.add(item);else visible.delete(item);
  }
  runPosterQueue();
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
function resetPosterQueue(){
  viewportObserver?.disconnect();
  nearby.clear();visible.clear();state.posterQueue=[];
  pausePosters();
}
function pausePosters(){
  for(const job of probes.values())job.abort();
}
function queuePoster(item){
  if(item.poster && item.verified){updateCards(item);return;}
  if(!item.file || item.poster || item.failures>=2 || probes.has(item) || state.posterQueue.includes(item))return;
  state.posterQueue.push(item);
}
function updateCards(item){
  for(const card of state.cards.get(item.id)||[]){
    card.duration.hidden=!Number.isFinite(item.duration);card.duration.textContent=formatTime(item.duration);
    if(!item.poster || !item.verified || card.image.querySelector('img'))continue;
    const image=el('img');image.alt='';image.decoding='async';image.src=item.poster;
    const placeholder=card.image.querySelector('.placeholder');
    if(placeholder)placeholder.replaceWith(image);else card.image.prepend(image);
  }
}
function runPosterQueue(){
  if(!state.posterQueue.length || inlinePreview || state.currentVideo || state.locked || document.visibilityState==='hidden')return;
  while(state.posterRunning<2 && state.posterQueue.length){
    const q=state.posterQueue;
    const index=q.findIndex(item=>visible.has(item));
    const [item]=q.splice(index<0?0:index,1);
    if(!nearby.has(item) || !item.file || item.poster || probes.has(item))continue;
    const file=item.file;
    const job=new AbortController();
    probes.set(item,job);state.posterRunning++;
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
}
function saveArtwork(item){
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
      item.duration=v.duration;item.width=v.videoWidth;item.height=v.videoHeight;updateCards(item);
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
function makeCard(item){
  const card=el('article','video-card');const image=el('button','artwork');image.type='button';image.setAttribute('aria-label',tr('art',item.name));
  image.append(icon('film','placeholder'));
  const playOverlay=el('span','play-overlay');playOverlay.append(icon('play'));image.append(playOverlay);
  if(!item.file){const badge=el('span','access-badge',tr('selectAgain'));image.append(badge);}
  let timer=null,held=false,startX=0,startY=0;
  image.addEventListener('pointerdown',e=>{if(e.button!==0)return;held=false;startX=e.clientX;startY=e.clientY;timer=setTimeout(()=>{held=true;startInlinePreview(item,image);},550);});
  image.addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-startX,e.clientY-startY)>12){clearTimeout(timer);timer=null;}});
  for(const evt of ['pointerup','pointercancel','pointerleave'])image.addEventListener(evt,()=>{clearTimeout(timer);timer=null;});
  image.addEventListener('contextmenu',e=>{e.preventDefault();if(!held){held=true;startInlinePreview(item,image);setTimeout(()=>{held=false;},700);}});
  image.addEventListener('click',()=>{if(held){held=false;return;}openPlayer(item);});
  const meta=el('div','video-meta'),wrap=el('div','title-wrap'),title=el('button','video-title',item.name);title.type='button';title.onclick=()=>openPlayer(item);
  const sub=el('div','video-subline');
  sub.append(el('span','folder-name',displayFolder(item.folderName)));
  wrap.append(title,sub);
  const duration=el('span','duration',formatTime(item.duration));
  duration.hidden=!Number.isFinite(item.duration);
  image.append(duration);
  const more=el('button','icon-button movie-more');more.type='button';
  more.setAttribute('aria-label',tr('actions',item.name));more.setAttribute('aria-haspopup','dialog');
  more.setAttribute('aria-expanded','false');more.setAttribute('aria-controls','movieActions');
  more.append(icon('dotsGlyph'));more.onclick=()=>showActions(item,more);
  meta.append(wrap,more);card.append(image,meta);
  if(!state.cards.has(item.id))state.cards.set(item.id,[]);state.cards.get(item.id).push({image,duration});
  watchArtwork(image,item);
  return card;
}
function stopInlinePreview(){
  if(!inlinePreview)return;
  const {video,badge,url}=inlinePreview;inlinePreview=null;
  video.pause();video.removeAttribute('src');video.load();video.remove();badge.remove();
  URL.revokeObjectURL(url);runPosterQueue();
}
function startInlinePreview(item,image){
  if(state.currentVideo || state.locked || actions.open || !image.isConnected)return;
  if(!item.file){presentAdd();return;}
  stopInlinePreview();
  const video=document.createElement('video');
  video.className='inline-preview';video.playsInline=true;video.preload='auto';
  if(item.poster && item.verified)video.poster=item.poster;
  const badge=el('span','inline-preview-badge',tr('preview'));
  const url=URL.createObjectURL(item.file);
  const active={video,badge,url,segments:[],index:0};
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
  if(anchor?.isConnected)anchor.focus({preventScroll:true});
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
function showActions(item,anchor){
  if(state.locked || state.currentVideo)return;
  dismissActions();toggleLibraryMenu(false);stopInlinePreview();
  actionRevision++;actionItem=item;actionAnchor=anchor;
  anchor?.setAttribute('aria-expanded','true');
  actions.setAttribute('aria-label',tr('actions',item.name));
  const problem=shareProblem(item);
  $('actionShare').disabled=!!problem;
  $('shareReason').hidden=!problem;
  $('shareReason').textContent=problem?tr(problem):'';
  $('actionJump').hidden=!hasFolder(item);
  $('actionFiles').hidden=!appleMobile() || !hasFolder(item);
  showDialog(actions);positionActions();actions.scrollTop=0;
  actions.querySelector('button:enabled:not([hidden])')?.focus({preventScroll:true});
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
    remember();state.folder=item.folder;state.query='';$('searchInput').value='';
    render(item);$('chips').scrollLeft=0;
  }
  if(!state.cards.has(item.id))render(item);
  const image=state.cards.get(item.id)?.[0]?.image;
  if(!image)return;
  image.scrollIntoView?.({block:'center',inline:'nearest',behavior:'auto'});
  image.focus?.({preventScroll:true});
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
      if(Number.isFinite(video.duration)){item.duration=video.duration;duration.textContent=formatTime(item.duration);}
      updateCards(item);saveArtwork(item);stopInfoProbe();
    };
    video.onerror=()=>{if(infoProbe?.video===video)stopInfoProbe();};
    video.src=url;
  }
  showDialog($('infoDialog'));$('infoDialog').scrollTop=0;
}
$('actionInfo').onclick=()=>showMovieInfo(dismissActions());

const cinemaPlayer=createReelPlayer({$,icon,tr,store,formatTime,showDialog,closeDialog,
  save:saveArtwork,close:closePlayer,onMetadata:updateCards});
function openPlayer(item){
  if(state.locked || state.currentVideo)return;
  if(!item.file){if(!hasFolder(item))presentAdd();else requestRefresh();return;}
  state.currentVideo=item;
  stopInlinePreview();pausePosters();
  cinemaPlayer.open(item,displayFolder(item.folderName));
}
function closePlayer(){
  cinemaPlayer.stop();
  state.currentVideo=null;
  runPosterQueue();
}
$('refreshButton').onclick=requestRefresh;
function pickFiles(event,consume){
  const input=event.target;
  const files=Array.from(input.files||[]);
  input.value='';
  if(!state.locked && files.length)consume(files);
}
$('refreshInput').addEventListener('change',e=>pickFiles(e,files=>refreshFolder(files)));
$('emptyAdd').onclick=presentAdd;$('addButton').onclick=presentAdd;$('chooseFolder').onclick=chooseFolder;
$('chooseFiles').onclick=()=>{closeDialog($('addDialog'));$('filesInput').value='';$('filesInput').click();};
$('filesInput').addEventListener('change',e=>pickFiles(e,files=>addFiles(files)));
$('folderInput').addEventListener('change',e=>pickFiles(e,files=>addFiles(files,'',true)));
$('settingsButton').onclick=()=>{renderPinSettings();showDialog($('settingsDialog'));};$('back').onclick=goBack;
let searchTimer,pendingSearch=false;
$('searchInput').addEventListener('input',e=>{state.query=e.target.value;clearTimeout(searchTimer);pendingSearch=true;searchTimer=setTimeout(()=>{if(!actions.open)render();},120);});
$('viewButton').onclick=()=>setView(state.view==='grid'?'list':'grid');
$('libraryButton').onclick=e=>{e.stopPropagation();toggleLibraryMenu($('libraryMenu').hidden);};
document.addEventListener('click',e=>{if(!e.target.closest('.menu-wrap'))toggleLibraryMenu(false);});
document.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>closeDialog($(button.dataset.close)));
$('themeControl').onclick=e=>{const b=e.target.closest('[data-theme]');if(!b)return;state.theme=b.dataset.theme;store.set('theme',state.theme);applySettings();};
$('viewControl').onclick=e=>{const b=e.target.closest('[data-view]');if(b)setView(b.dataset.view);};
$('sizeControl').onclick=e=>{const b=e.target.closest('[data-size]');if(!b)return;state.size=b.dataset.size;store.set('size',state.size);applySettings();};
$('clearLibrary').onclick=async()=>{
  if(!state.items.length){toast(tr('none'));return;}
  if(!confirm(tr('clearAsk')))return;
  stopInlinePreview();closePlayer();for(const item of state.items)if(item.url)URL.revokeObjectURL(item.url);
  catalogIndex=null;state.items=[];state.posterQueue=[];state.root=null;state.folder=null;state.query='';state.history=[];$('searchInput').value='';
  closeDialog($('settingsDialog'));render();
  store.del('folderLinks');
  const cleared=await persistence.clear();
  toast(cleared?tr('cleared'):tr('clearFail'));
};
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
function renderPinSettings(){
  const container=$('pinState');container.replaceChildren();
  if(!window.isSecureContext || !window.crypto?.subtle){container.append(el('p','muted',tr('noPin')));return;}
  const config=loadPin();const form=el('form','pin-form');const first=pinInput(config?tr('currentPin'):tr('newPin'));form.append(first);
  let second;
  if(!config){second=pinInput(tr('repeatPin'));form.append(second);}
  const button=el('button','primary-button',config?tr('pinOff'):tr('pinOn'));button.type='submit';form.append(button);
  const error=el('p','error-text');error.setAttribute('role','alert');form.append(error);container.append(form);
  const note=el('p','muted',config?tr('forgot'):tr('pinHelp'));note.classList.add('pin-note');container.append(note);
  form.addEventListener('submit',async e=>{e.preventDefault();error.textContent='';if(!/^[0-9]{4,8}$/.test(first.value)){error.textContent=tr('digits');return;}button.disabled=true;
    try{
      if(config){if(!(await checkPin(first.value))){error.textContent=tr('incorrect');return;}if(state.locked)return;store.del('pin');renderPinSettings();toast(tr('disabled'));}
      else{if(first.value!==second.value){error.textContent=tr('different');return;}const salt=[...crypto.getRandomValues(new Uint8Array(16))];const hash=await derivePin(first.value,salt);if(!store.set('pin',JSON.stringify({version:1,salt,hash})))throw new Error('Speichern nicht möglich');renderPinSettings();toast(tr('enabled'));}
    }catch{error.textContent=tr('pinFail');}finally{button.disabled=false;}
  });
}
// A PIN submitted before leaving the app must not unlock a later visit.
let lockVisit=0;
function lockApp(){
  if(!loadPin() || state.locked)return;
  state.locked=true;
  document.documentElement.dataset.locked='true';
  toggleLibraryMenu(false);$('toast').hidden=true;
  cancelImport();stopInfoProbe();pausePosters();
  stopInlinePreview();
  if(state.currentVideo)closePlayer();
  dismissActions();actionRevision++;
  for(const id of ['addDialog','settingsDialog','copyDialog','infoDialog'])closeDialog($(id));
  $('unlockPin').value='';$('unlockError').textContent='';showDialog($('lockDialog'));
}
$('lockDialog').addEventListener('cancel',e=>e.preventDefault());
$('unlockForm').addEventListener('submit',async e=>{e.preventDefault();const pin=$('unlockPin').value;const error=$('unlockError');error.textContent='';
  const until=Number(store.get('pinDelay','0'));if(Date.now()<until){error.textContent=tr('wait');return;}
  const visit=lockVisit;
  try{
    const valid=await checkPin(pin);
    if(visit!==lockVisit || !state.locked || document.visibilityState==='hidden')return;
    $('unlockPin').value='';
    if(valid){
      store.del('pinFailures');store.del('pinDelay');
      state.locked=false;
      delete document.documentElement.dataset.locked;
      closeDialog($('lockDialog'));runPosterQueue();
      return;
    }
    const attempts=Number(store.get('pinFailures','0'))+1;
    if(attempts>=5){
      store.set('pinDelay',String(Date.now()+30000));store.set('pinFailures','0');
      error.textContent=tr('tooMany');
    }else{
      store.set('pinFailures',String(attempts));error.textContent=tr('incorrect');
    }
  }catch{if(visit===lockVisit && state.locked)error.textContent=tr('unlockFail');}
});
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden'){
    lockVisit++;
    pausePosters();stopInlinePreview();$('unlockPin').value='';
    if(loadPin())lockApp();
    else if(state.currentVideo)cinemaPlayer.suspend();
  }else runPosterQueue();
});
async function restoreCatalog(){
  const records=await persistence.load();
  const seen=new Set(state.items.map(item=>item.key));
  for(const record of records){
    if(!record || seen.has(record.key))continue;
    const item=restoreRecord(record,'video-'+(++state.serial));
    if(!item)continue;
    seen.add(item.key);state.items.push(item);
    const match=/^Dateiauswahl (\d+)$/.exec(item.root);if(match)state.batches=Math.max(state.batches,Number(match[1]));
  }
  catalogIndex=null;state.restoring=false;
  render();
}
function canSwipe(){
  return !pendingImport && !actions.open && !$('infoDialog').open && !$('copyDialog').open && !$('back').hidden && !state.locked && !state.currentVideo && $('libraryMenu').hidden &&
    !$('settingsDialog').open && !$('addDialog').open;
}
let drag=null;
document.addEventListener('touchstart',event=>{
  drag=null;
  if(event.touches.length!==1 || !canSwipe())return;
  const point=event.touches[0];
  if(point.clientX>32 || event.target.closest('button,input,video,dialog,.chips,.carousel,.popover'))return;
  drag={x:point.clientX,y:point.clientY,id:point.identifier};
  if(event.cancelable && point.clientX<=16)event.preventDefault();
},{passive:false});
document.addEventListener('touchmove',event=>{
  if(!drag)return;
  const p=event.touches[0];
  if(event.touches.length!==1 || p.identifier!==drag.id){drag=null;return;}
  const dx=p.clientX-drag.x,dy=Math.abs(p.clientY-drag.y);
  if(dx < -8 || (dy>12 && dy>dx)){drag=null;return;}
  if(dx>8 && dx>dy && event.cancelable)event.preventDefault();
},{passive:false});
document.addEventListener('touchcancel',()=>{drag=null;},{passive:true});
document.addEventListener('touchend',event=>{
  const start=drag;drag=null;
  if(!start || event.touches.length || !canSwipe())return;
  const p=event.changedTouches[0],dx=p.clientX-start.x;
  if(p.identifier===start.id && dx>=72 && dx>Math.abs(p.clientY-start.y)*1.8){
    if(event.cancelable)event.preventDefault();
    goBack();
  }
},{passive:false});
window.addEventListener?.('languagechange',()=>{
  catalogIndex=null;folderSort=new Intl.Collator(locale,{numeric:true,sensitivity:'base'});
  applySettings();render(null,pageRange);
  cinemaPlayer.localize();
  if(pendingImport)presentConflict(pendingImport.question);
  if($('settingsDialog').open)renderPinSettings();

  $('unlockError').textContent='';$('toast').hidden=true;
});

window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change',applySettings);
installSettings();render();if(loadPin())lockApp();
restoreCatalog();
