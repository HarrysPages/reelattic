import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// A very small DOM double checks startup and navigation wiring in Node.
// This does not emulate Safari, video decoding, file permissions or touch gestures.
class NodeDouble {
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.style={};this.offsetWidth=296;this.offsetHeight=260;this.isConnected=true;this.dataset={};this.hidden=false;this.value='';this.parentElement={hidden:false};this.classList={add(){}};this.events={};}
  setAttribute(name,value){this[name]=value;}
  addEventListener(name,fn){this.events[name]=fn;}
  append(...nodes){this.children.push(...nodes);}
  insertBefore(child,before){this.children.splice(this.children.indexOf(before),0,child);}
  getBoundingClientRect(){return {top:410,bottom:454,left:640,right:684};}
  prepend(...nodes){this.children.unshift(...nodes);}
  replaceChildren(...nodes){this.children=[...nodes];}
  querySelector(sel){return this.children.find(x=>x.className===sel.slice(1))||null;}
  focus(){this.focused=true;}
  select(){this.selected=true;}
  closest(){return null;}
  showModal(){this.open=true;}
  close(){this.open=false;}
  play(){return Promise.resolve();}
  pause(){}
  load(){}
  removeAttribute(){}
  remove(){this.className='';}
  click(){this.onclick?.({target:this});this.events.click?.({target:this});}
}
function startApp(allow=false){
  const model=readFileSync(new URL('../dist/catalog-model.js',import.meta.url),'utf8').replace(/^export\s+/gm,'');
  const app=readFileSync(new URL('../dist/reel-player.js',import.meta.url),'utf8').replace(/^export /gm,'')+'\n'+readFileSync(new URL('../dist/app.js',import.meta.url),'utf8').replace(/^import[^\n]+\n/gm,'');
  const elements=new Map();
  const events={};const document={documentElement:{dataset:{}},body:new NodeDouble('body'),visibilityState:'visible',
    getElementById(id){if(!elements.has(id))elements.set(id,new NodeDouble());return elements.get(id);},
    createElement(tag){return new NodeDouble(tag);},createElementNS(_ns,tag){return new NodeDouble(tag);},
    createTextNode(value){return {textContent:value};},querySelectorAll(){return [];},addEventListener(k,v){events[k]=v;}};
  class Observer {
    constructor(callback,options){this.emit=callback;this.options=options;this.targets=new Set();}
    observe(node){this.targets.add(node);}
    unobserve(node){this.targets.delete(node);}
    disconnect(){this.targets.clear();}
  }
  const storage=new Map();
  const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
  const window={innerWidth:768,innerHeight:1024,IntersectionObserver:Observer,isSecureContext:false,scrollTo(){}};
  const context={queueMicrotask,AbortController,window,document,localStorage,IntersectionObserver:Observer,URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},
    setTimeout:()=>1,clearTimeout(){},navigator:{},confirm:()=>allow,console,TextEncoder,Promise,Math,Number,Map,Set};
  const source=readFileSync(new URL('../dist/languages.js',import.meta.url),'utf8')+'\n'+model+'\n'+app+'\n;globalThis.harness={slotObserver,state,addFiles,openFolder,goBack,render,restoreCatalog,selectRoot,refreshFolder,runPosterQueue,queuePoster,visible,nearby,openPlayer,closePlayer,pausePosters,loadMetadataAndPoster,verifyExisting,probes,startInlinePreview,stopInlinePreview,showActions,shareMovie,jumpToVideoFolder,menuPosition,dismissActions,hasFolder,showMovieInfo};';
  vm.runInNewContext(source,context);
  return {harness:context.harness,elements,events,context};
}

test('Startlogik und Zurück-Taste im simulierten DOM',async()=>{
  const {harness,elements}=startApp();
  await harness.restoreCatalog();
  assert.equal(harness.state.restoring,false);
  const file={name:'film.mov',type:'video/quicktime',size:5,lastModified:1,webkitRelativePath:'Filme/Urlaub/film.mov'};
  harness.addFiles([file],'Auswahl',true);
  assert.equal(harness.state.items.length,1);
  harness.openFolder('Filme/Urlaub');
  assert.equal(elements.get('back').hidden,false);
  harness.goBack();
  assert.equal(harness.state.folder,null);
  assert.equal(elements.get('back').hidden,true);
});
function chooseRefresh(els){
 assert.equal(els.get('sourceDialog').open,true);
 const options=els.get('sourceOptions').children;
 assert.equal(options.length,1);options[0].click();
}
const f=(name='A/eins.mov',size=48)=>({webkitRelativePath:name,name:name.split('/').pop(),lastModified:1,size,type:'video/quicktime'});
test('Keine doppelten IDs mehr, Zurück ist wirklich ein Button und Aktualisieren direkt neben Ordner',()=>{
 for (const path of ['../dist/index.html','../local.html']){
  const html=readFileSync(new URL(path,import.meta.url),'utf8');
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  assert.match(html,/<button[^>]+id="back"[^>]*>.*#chevronLeft/);
  assert.deepEqual(ids.slice(ids.indexOf('viewButton'),ids.indexOf('settingsButton')+1),['viewButton','sortButton','refreshButton','addButton','settingsButton']);
 }
});
test('Bedienelemente durchlaufen Mediathek, Suche, Ordner, Unterordner, mehrfach Zurück',async()=>{
 const {harness:h,elements:els}=startApp();await h.restoreCatalog();
 h.addFiles([f('A/Reise/Tag/eins.mov')],'A',true);
 h.selectRoot('A');h.selectRoot('A');assert.equal(h.state.history.length,1);
 els.get('searchInput').events.input({target:{value:'Reise'}});
 h.openFolder('A/Reise');h.openFolder('A/Reise/Tag');
 const back=els.get('back');back.onclick();assert.equal(h.state.folder,'A/Reise');
 back.onclick();assert.equal(els.get('searchInput').value,'Reise');assert.equal(h.state.root,'A');
 back.onclick();assert.equal(h.state.root,null);assert.equal(back.hidden,true);
});
test('Kreispfeil öffnet Ersatz-Ordnerauswahl, aktualisiert ohne Duplikate und behält Ansicht',async()=>{
 const {harness:h,elements:els}=startApp();await h.restoreCatalog();
 h.addFiles([f(),f('B/test.mov')],'A',true);
 h.openFolder('A');h.state.items[0].poster='data:image/jpeg;base64,abc';
 const picker=els.get('refreshInput');let clicks=0;picker.webkitdirectory=true;picker.click=()=>clicks++;
 await els.get('refreshButton').onclick();assert.equal(clicks,1);
 picker.events.change({target:{files:[f(),f('A/neu.mov')]}});chooseRefresh(els);
 assert.equal(h.state.items.length,3);assert.equal(h.state.items[0].poster,'data:image/jpeg;base64,abc');
 assert.equal(h.state.folder,'A');assert.equal(h.state.history.length,1);
 h.refreshFolder([f('A/eins.mov',50),f('A/neu.mov')]);chooseRefresh(els);assert.equal(h.state.items[0].poster,'');
 assert.equal(h.state.items[0].size,50);
});
test('Abbruch, falsche Ordner, fehlende Pfade und abgelehnter Abgleich lassen Katalog unverändert',async()=>{
 const {harness:h,elements:els}=startApp();await h.restoreCatalog();h.addFiles([f()],'A',true);
 for(const entries of [[],[f('ohne.mov')],[f('B/falsch.mov')],[f('A/neu.mov')],[f(),f('B/test.mov')]]){
  h.refreshFolder(entries);if(els.get('sourceDialog').open)chooseRefresh(els);assert.equal(h.state.items.length,1);assert.equal(h.state.items[0].fileName,'eins.mov');
 }
});
test('Bestätigter Abgleich entfernt nur fehlende Katalogeinträge des gewählten Ordners',async()=>{
 const {harness:h,elements:els}=startApp(true);await h.restoreCatalog();h.addFiles([f('A/alt/x.mov'),f('B/bleibt.mov')],'A',true);
 h.openFolder('A/alt');h.refreshFolder([f()]);chooseRefresh(els);assert.equal(h.state.items.length,2);
 assert.equal(h.state.folder,null);assert.equal(h.state.items[0].fileName,'bleibt.mov');assert.equal(h.state.items[1].fileName,'eins.mov');
});
test('Linker Rand führt zur letzten Ansicht, vertikales Scrollen und Karussells bleiben unberührt',async()=>{
 const {harness:h,elements:els,events}=startApp();
 await h.restoreCatalog();els.get('libraryMenu').hidden=true;
 h.addFiles([f('A/Reise/Tag/eins.mov')],'A',true);
 h.openFolder('A/Reise');h.openFolder('A/Reise/Tag');
 function gesture(start,dx,dy,onCard=false,cancel=false){
   const point=(x,y)=>({clientX:x,clientY:y,identifier:1});
   const from=point(start,100),to=point(start+dx,100+dy);
   const send=(kind,touches)=>events[kind]({touches,target:{closest:()=>onCard},changedTouches:[to],cancelable:true,preventDefault(){}});
   send('touchstart',[from]);send('touchmove',[to]);
   if(cancel)send('touchcancel',[]);
   send('touchend',[]);
 }
 gesture(1,14,100);gesture(30,-100,1);gesture(70,200,2);gesture(10,125,1,true);gesture(12,180,4,false,true);
 els.get('settingsDialog').open=true;gesture(10,140,0);els.get('settingsDialog').open=false;
 assert.equal(h.state.folder,'A/Reise/Tag');
 gesture(12,145,8);assert.equal(h.state.folder,'A/Reise');
 gesture(0,120,7);assert.equal(h.state.folder,null);assert.equal(els.get('back').hidden,true);
});
test('Bei 1000 Dateien zunächst keine Objekt-URLs. Sichtbare Bilder zuerst, maximal zwei parallel, Player und Vorschau unterbrechen',async()=>{
 const {harness:h,context:c}=startApp();await h.restoreCatalog();
 let n=0,revoked=0;c.URL.createObjectURL=()=>('blob:'+ ++n);c.URL.revokeObjectURL=()=>revoked++;
 h.addFiles(Array.from({length:1000},(_,i)=>f('Filme/'+i+'.mp4')),'Filme',true);
 assert.equal(n,0);assert.equal(h.state.items.length,1000);
 const items=h.state.items.slice(0,5);
 for(const i of items){h.nearby.add(i);h.queuePoster(i);}
 h.visible.add(items[3]);h.visible.add(items[4]);h.runPosterQueue();
 assert.equal(h.probes.size,2);assert.ok(h.probes.has(items[4]) && h.probes.has(items[3]));assert.equal(n,2);
 h.openPlayer(items[0]);await new Promise(r=>setImmediate(r));assert.equal(h.probes.size,0);assert.equal(revoked,2);
 h.closePlayer();assert.equal(h.probes.size,2);assert.equal(revoked,3);
 const img=new NodeDouble('button');img.isConnected=true;
 h.startInlinePreview(items[2],img);await new Promise(r=>setImmediate(r));
 assert.equal(h.probes.size,0);assert.equal(img.children[0].className,'inline-preview');
 h.stopInlinePreview();assert.equal(h.probes.size,2);h.state.locked=true;h.pausePosters();
 await new Promise(r=>setImmediate(r));assert.equal(n,revoked);
});
test('Veraltete schwarze Vorschaubilder werden verworfen. Ein bestätigtes Motiv bleibt erhalten.',async()=>{
 const {harness:h,context:c}=startApp();await h.restoreCatalog();h.addFiles([f()],'A',true);
 const item=h.state.items[0];let level=0;
 c.Image=class {naturalWidth=20;naturalHeight=20;decode(){return Promise.resolve();}};
 c.document.createElement=()=>({getContext:()=>({drawImage(){},getImageData(){return {data:new Uint8Array(32*18*4).fill(level)};}})});
 item.poster='data:image/jpeg;base64,abc';await h.verifyExisting(item);assert.equal(item.poster,'');
 level=126;item.poster='data:image/jpeg;base64,abc';await h.verifyExisting(item);assert.equal(item.verified,true);assert.ok(item.poster);
});
test('Simulierte Browserereignisse überspringen ein schwarzes Bild und speichern nur den brauchbaren Frame',async()=>{
 const {harness:h,context:c}=startApp();await h.restoreCatalog();
 const file=f(),item={file,id:'42'},times=[];let pos=0,probe;
 c.setTimeout=(fn,ms)=>setTimeout(fn,ms>=2000?ms:1);c.clearTimeout=clearTimeout;
 c.document.createElement=tag=>{
  if(tag==='video'){
    probe=new NodeDouble('video');Object.assign(probe,{videoWidth:100,videoHeight:100,readyState:2,duration:50,seeking:false});
    Object.defineProperty(probe,'currentTime',{get:()=>pos,set:v=>{pos=v;times.push(v);}});
    return probe;
  }
  return {getContext:()=>({drawImage(){},getImageData(){return {data:new Uint8Array(32*18*4).fill(pos===30?0:180)};}}),toDataURL:()=> 'data:image/jpeg;base64,valid'};
 };
 const op=h.loadMetadataAndPoster(item,file,new AbortController().signal);probe.events.loadedmetadata();
 assert.equal(await op,true);assert.deepEqual(times,[30,11]);assert.equal(item.verified,true);
});
test('Bestehender Katalogeintrag wird erneut verbunden und das gespeicherte Bild ohne Videozugriff übernommen',async()=>{
 const {harness:h,elements:els}=startApp();await h.restoreCatalog();
 const file=f('Filme/Tag/A.mov');h.addFiles([file],'Filme',true);
 const item=h.state.items[0];item.file=null;item.poster='data:image/jpeg;base64,abc';item.verified=true;
 h.refreshFolder([file]);chooseRefresh(els);assert.equal(h.state.items.length,1);assert.equal(item.file,file);
 h.state.cards.clear();h.nearby.add(item);h.queuePoster(item);h.runPosterQueue();
 assert.equal(h.probes.size,0);assert.equal(item.verified,true);assert.ok(item.poster);
});
test('Filmmenü springt aus Suche in richtigen von zwei gleichnamigen Unterordnern und stellt Suchtext wieder her',async()=>{
 const {harness:h,elements:els}=startApp();await h.restoreCatalog();
 h.addFiles([f('Filme/2023/Sommer/A.mov'),f('Filme/2024/Sommer/B.mov')],'Filme',true);
 h.state.query='B';els.get('searchInput').value='B';h.render();
 const item=h.state.items[1];h.showActions(item);assert.equal(els.get('movieActions')['aria-label'],'Actions for B');
 els.get('actionJump').onclick();
 assert.equal(h.state.folder,'Filme/2024/Sommer');assert.equal(h.state.query,'');
 assert.equal(h.state.cards.size,1);assert.notEqual(h.state.cards.get(item.id)[0].image.focused,true);
 h.goBack();assert.equal(h.state.folder,null);assert.equal(h.state.query,'B');
});
test('Sprung zum 111. Film, erster und letzter Film durch Scrollen ansteuerbar',async()=>{
 const {harness:h,elements:els}=startApp();await h.restoreCatalog();
 h.addFiles(Array.from({length:112},(_,i)=>f('Filme/Reise/Clip'+i+'.mov')),'Filme',true);
 h.state.query='Clip110';h.render();const item=h.state.items[110];
 h.jumpToVideoFolder(item);assert.notEqual(h.state.cards.get(item.id)[0].image.focused,true);
 assert.ok(h.state.cards.size<30);const list=els.get('catalog').children[0].children;
 assert.equal(list.length,112);assert.ok(h.slotObserver.targets.has(list.at(-1)));
 h.slotObserver.emit([{target:list.at(-1),isIntersecting:true},{target:list[0],isIntersecting:false}]);
 assert.ok(h.state.cards.has(h.state.items[111].id));assert.ok(!h.state.cards.has(h.state.items[0].id));
 h.slotObserver.emit([{target:list[0],isIntersecting:true}]);assert.ok(h.state.cards.has(h.state.items[0].id));
});
test('Apple-Mobilgerät mit relativem Ordnerpfad ohne Dateien-Aktion, keine externe Umleitung',async()=>{
 const {harness:h,context:c,elements:els}=startApp();await h.restoreCatalog();
 c.navigator.platform='MacIntel';c.navigator.maxTouchPoints=5;
 c.localStorage.setItem('mediathek.folderLinks','[["Reise/A","Alt"]]');
 const seen=[];c.window.location={assign:v=>seen.push(v)};
 h.addFiles([f('Reise/A/Privat.mov')],'Reise',true);
 h.showActions(h.state.items[0]);assert.equal(els.has('actionFiles'),false);
 assert.equal(seen.length,0);
 const html=readFileSync(new URL('../local.html',import.meta.url),'utf8');
 assert.doesNotMatch(html,/actionFiles|filesJump|filesReason/);
 assert.doesNotMatch(html,/shortcuts:|shareddocuments:|shortcutForm|Kurzbefehl/);
 assert.doesNotMatch(html,/Dieser Browser kann keine Ordner direkt in der Dateien-App öffnen/);
});
test('Einzeldatei ohne Pfad zeigt kein falsches Ordnerziel',async()=>{
 const {harness:h,context:c,elements:els}=startApp();await h.restoreCatalog();
 c.navigator.userAgent='iPhone';h.addFiles([f('Einzeln.mov')],'Dateiauswahl 1');const a=h.state.items[0];
 h.showActions(a);assert.equal(els.get('actionJump').hidden,true);assert.equal(els.has('actionFiles'),false);
 h.jumpToVideoFolder(a);assert.equal(h.state.folder,null);
});
test('Teilen aus Menü und Player verwendet jeweils nur die gewählte Originaldatei',async()=>{
 const {harness:h,context:c,elements:els}=startApp();await h.restoreCatalog();h.addFiles([f()],'A',true);
 const a=h.state.items[0],shares=[];c.navigator.canShare=data=>data.files[0]===a.file;c.navigator.share=async data=>shares.push(data);
 h.showActions(a);els.get('actionShare').onclick();await new Promise(r=>setImmediate(r));
 els.get('movieActions').close();h.openPlayer(a);els.get('playerShare').onclick();await new Promise(r=>setImmediate(r));
 assert.equal(shares.length,2);for(const data of shares){assert.deepEqual(Object.keys(data),['files']);assert.equal(data.files.length,1);assert.strictEqual(data.files[0],a.file);}
});
test('Teilen bei fehlenden Rechten, Abbruch, nicht unterstützter Datei und PIN-Sperre',async()=>{
 const {harness:h,context:c,elements:els}=startApp();await h.restoreCatalog();h.addFiles([f()],'A',true);
 const a=h.state.items[0];let calls=0;c.navigator.share=async()=>{calls++;throw {name:'AbortError'};};
 h.showActions(a);await h.shareMovie(a);assert.equal(calls,0);assert.equal(els.get('shareReason').hidden,false);
 c.navigator.canShare=()=>true;h.showActions(a);await h.shareMovie(a);assert.equal(calls,1);assert.equal(els.get('shareReason').hidden,true);
 h.state.locked=true;await h.shareMovie(a);h.state.locked=false;a.file=null;h.showActions(a);await h.shareMovie(a);assert.equal(calls,1);assert.equal(els.get('shareReason').hidden,false);
});
test('Informationen zeigen Metadaten und kopiert wird nur der Dateiname',async()=>{
 const {harness:h,context:c,elements:els}=startApp();await h.restoreCatalog();
 h.addFiles([f('Archiv/Alpen/See.mov',1000000)],'Archiv',true);
 const a=h.state.items[0];a.width=1920;a.height=1080;a.duration=100;
 h.showActions(a);els.get('actionInfo').onclick();
 const facts=els.get('filmFacts').children.map(x=>x.textContent);
 for(const value of ['1 MB','1:40','1920 × 1080','Archiv/Alpen','See.mov','MOV'])assert.ok(facts.includes(value));
 assert.equal(els.get('movieActions').open,false);assert.equal(els.get('infoDialog').open,true);els.get('infoDialog').close();h.showActions(a);
 let copy='';c.navigator.clipboard={writeText:async text=>copy=text};await els.get('actionCopy').onclick();
 assert.equal(copy,'See.mov');
 delete c.navigator.clipboard;h.showActions(a);await els.get('actionCopy').onclick();assert.equal(els.get('manualCopy').selected,true);assert.equal(els.get('manualCopy').value,copy);
});
test('Schwarze Flächen und Chips ohne Icons, aktiv und inaktiv',async()=>{
 const css=readFileSync(new URL('../dist/app.css',import.meta.url),'utf8');
 assert.equal(css.match(/--bg:#000000/g).length,2);assert.ok(!css.includes('#101114'));
 const {harness:h,elements:els}=startApp();await h.restoreCatalog();h.addFiles([f('A/B/See.mov')],'A',true);h.openFolder('A');
 const chips=els.get('chips').children;assert.equal(chips.length,4);assert.equal(chips[0].textContent,'All');assert.equal(chips[0].className,'chip');assert.equal(chips[2].className,'chip active');
 for(const chip of chips)assert.equal(chip.children.length,0);
});
test('Kachel, Galerie, Liste, Suche: einziges Menü am Titel, Dauer nur im Bild, keine Wiedergabe',async()=>{
 const {harness:h,context:c,elements:els}=startApp();await h.restoreCatalog();
 c.navigator.canShare=()=>true;c.navigator.share=async()=>{};
 let urls=0;c.URL.createObjectURL=()=>('blob:'+ ++urls);
 h.addFiles([f('A/Ort/Erster.mov'),f('A/Ort/Zweiter.mov')],'A',true);
 for(const i of h.state.items)i.duration=65;
 const dialog=els.get('movieActions');
 for(const [view,folder,query] of [['grid',null,''],['grid','A/Ort',''],['list','A/Ort',''],['list',null,'Zweiter'],['grid',null,'Zweiter']]){
  h.state.folder=folder;h.state.view=view;h.state.query=query;h.render();
  const walk=n=>[n,...(n.children||[]).flatMap(walk)];
  const card=walk(els.get('catalog')).filter(n=>n.className==='video-card').at(-1);
  const [image,meta]=card.children,more=meta.children.at(-1);
  assert.equal(walk(card).filter(n=>n.className==='duration').length,1);
  assert.equal(image.querySelector('.duration').textContent,'1:05');
  assert.equal(more['aria-label'],'Actions for Zweiter');
  more.click();assert.equal(dialog.open,true);assert.equal(dialog.style.left,'388px');
  assert.equal(dialog['aria-label'],more['aria-label']);assert.equal(more['aria-expanded'],'true');
  assert.equal(h.state.currentVideo,null);assert.equal(urls,0);
  dialog.events.keydown({key:'Escape',preventDefault(){}});assert.equal(dialog.open,false);
  assert.equal(more['aria-expanded'],'false');assert.notEqual(more.focused,true);
  more.click();dialog.events.click({target:dialog});assert.equal(dialog.open,false);
  more.click();els.get('viewButton').click();assert.equal(dialog.open,false);
 }
});
test('Berechnung für 7 Bildschirmgrößen, 3 Menühöhen und 9 Positionen einschließlich Zoom-Versatz',async()=>{
 const {harness:h}=startApp();await h.restoreCatalog();
 for(const [width,height] of [[320,568],[390,844],[768,1024],[1024,768],[1366,1024],[740,320],[540,250]]){
  const viewport={width,height,left:26,top:51};
  for(const mw of [width<=480?width-24:296])for(const mh of [150,290,450].map(n=>Math.min(n,height-24))){
   for(const x of [0,(width-44)/2,width-44])for(const y of [0,(height-44)/2,height-44]){
    const rect={left:x+26,right:x+70,top:y+51,bottom:y+95};
    const p=h.menuPosition(rect,mw,mh,viewport);
    assert.ok(p.x>=38 && p.x+mw<=width+14 && p.y>=63 && p.y+mh<=height+39);
    if(width<=480)assert.equal(p.y+mh,height+39);
    else if(y===height-44 && mh<height-62)assert.ok(p.y+mh<rect.top);
   }
  }
 }
});
test('Dateiname: Erfolg erst nach Bestätigung, bei Verweigerung manuelle Auswahl, kein alter Dialog nach Menüwechsel',async()=>{
 const {harness:h,context:c,elements:els}=startApp();await h.restoreCatalog();
 h.addFiles([f('A/Erster.mov'),f('A/Zweiter.mov')],'A',true);await new Promise(r=>setImmediate(r));
 const [a,b]=h.state.items;
 let resolve,reject;
 c.navigator.clipboard={writeText:()=>new Promise((res,rej)=>{resolve=res;reject=rej;})};
 h.showActions(a);const pending=els.get('actionCopy').onclick();
 assert.equal(els.get('movieActions').open,false);assert.notEqual(els.get('toast').textContent,'File name copied');
 resolve();await pending;assert.equal(els.get('toast').textContent,'File name copied');
 h.showActions(a);const stale=els.get('actionCopy').onclick();h.showActions(b);reject();await stale;
 assert.ok(!els.get('copyDialog')?.open);assert.equal(els.get('movieActions')['aria-label'],'Actions for Zweiter');
 const current=els.get('actionCopy').onclick();reject();await current;assert.equal(els.get('copyDialog').open,true);
 assert.equal(els.get('manualCopy').value,'Zweiter.mov');
});
test('Titel in Liste und Vorschaubild starten das gewählte Video, Menüschließen behält Scrollposition',async()=>{
 const {harness:h,context:c,elements:els}=startApp();await h.restoreCatalog();h.state.view='list';
 h.addFiles([f('A/Erster.mov'),f('A/Zweiter.mov')],'A',true);c.window.scrollY=160;
 c.window.scrollTo=()=>assert.fail('kein Scrollen erwartet');
 const card=els.get('catalog').children[0].children.at(-1).children[1];
 const [image,meta]=card.children;
 meta.children.at(-1).click();els.get('movieActions').events.cancel({preventDefault(){}});
 assert.equal(h.state.currentVideo,null);assert.equal(c.window.scrollY,160);
 for(const button of [meta.children[0].children[0],image]){
  button.click();assert.equal(h.state.currentVideo,h.state.items[1]);h.closePlayer();
 }
});
test('Suchindex und Chips bleiben bei Eingabe stabil und werden nach Aktualisierung und Leeren erneuert',async()=>{
 const {harness:h,elements:els}=startApp(true);await h.restoreCatalog();
 h.addFiles([f('A/Sommer/Meer.mov'),f('A/Winter/Schnee.mov')],'A',true);
 const chip=els.get('chips').children[0],choice=els.get('libraryMenu').children[0];
 for(const term of ['Meer','SCHNEE','winter','Meer']){
  h.state.query=term;h.render();assert.equal(h.state.cards.size,1);
  assert.equal(els.get('chips').children[0],chip);assert.equal(els.get('libraryMenu').children[0],choice);
 }
 h.refreshFolder([f('A/Herbst/Blatt.mov')]);chooseRefresh(els);assert.equal(h.state.cards.size,0);
 assert.deepEqual(els.get('chips').children.map(n=>n.textContent),['All','Favorites','A','Herbst']);
 h.state.query='blatt';h.render();assert.equal(h.state.cards.size,1);
 els.get('libraryMenu').children.at(-1).click();await els.get('clearLibrary').onclick();await els.get('removeSource').onclick();assert.equal(els.get('chips').children.length,0);assert.equal(h.state.cards.size,0);
 h.addFiles([f('B/Neu/Neu.mov')],'B',true);assert.deepEqual(els.get('chips').children.map(n=>n.textContent),['All','Favorites','B','Neu']);
});
test('Später Treffer in großer Galerie, Zurück zur vollständigen Suche ohne Seitenknopf',async()=>{
 const {harness:h,elements:els}=startApp();await h.restoreCatalog();
 h.addFiles(Array.from({length:220},(_,i)=>f('Filme/Reise/Clip'+i+'.mov')),'Filme',true);
 h.state.query='Clip';h.render();const cat=els.get('catalog');
 assert.equal(cat.children.at(-1).children.length,220);
 h.jumpToVideoFolder(h.state.items[90]);assert.ok(h.state.cards.has(h.state.items[90].id));
 assert.equal(cat.children.length,1);assert.equal(cat.children[0].children.length,220);
 h.goBack();assert.equal(h.state.query,'Clip');assert.equal(cat.children.at(-1).children.length,220);
});
test('Infodialog bricht Metadatenabruf beim Schließen ab und gibt die Objekt-URL frei',async()=>{
 const {harness:h,elements:els,context:c}=startApp();await h.restoreCatalog();
 let n=0;c.URL.revokeObjectURL=()=>n++;h.addFiles([f()],'A',true);
 h.showActions(h.state.items[0]);els.get('actionInfo').click();
 const info=els.get('infoDialog');assert.equal(info.open,true);info.close();info.events.close();assert.equal(n,1);
});
test('Codekontrolle: Reihenfolge der Aktionen, Zielgrößen, Radius, Dialog und Farben',()=>{
 const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
 const css=readFileSync(new URL('../dist/app.css',import.meta.url),'utf8');
 const block=html.split('<dialog id="movieActions"')[1].split('</dialog>')[0];
 assert.deepEqual([...block.matchAll(/<button id="(\w+)"/g)].map(m=>m[1]),['actionFavorite','actionShare','actionJump','actionCopy','actionInfo']);
 assert.match(css,/\.movie-more\{width:44px;height:44px/);assert.match(css,/\.action-list button\{[^}]*min-height:46px/);
 assert.match(css,/\.movie-actions\{[^}]*background:var\(--surface\)[^}]*border-radius:16px/);
 assert.match(css,/--surface:#fff;/);assert.match(css,/--surface:#1c1c1e;/);
});
test('Noch ausstehende Suche schließt das gerade angetippte Menü nicht und wird nach Schließen übernommen',async()=>{
 const {harness:h,context:c,elements:els}=startApp();await h.restoreCatalog();
 h.addFiles([f('A/Meer.mov'),f('A/Berge.mov')],'A',true);
 let fn;c.setTimeout=(handler,ms)=>{if(ms===120)fn=handler;return 1;};
 els.get('searchInput').events.input({target:{value:'Berge'}});
 h.showActions(h.state.items[0]);fn();assert.equal(els.get('movieActions').open,true);
 h.dismissActions();await new Promise(r=>setImmediate(r));
 assert.equal(h.state.cards.size,1);assert.ok(h.state.cards.has(h.state.items[1].id));
});
