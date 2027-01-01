import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const fixture=read('startup.test.js'),dbFixture=read('persistence.test.js');
const fakeDB=new Function(dbFixture.slice(dbFixture.indexOf('function fakeIndexedDB'),dbFixture.indexOf('function makeStore'))+';return fakeIndexedDB();');
const init=new Function('readFileSync','base',fixture.slice(fixture.indexOf('class NodeDouble'),fixture.indexOf('  const source=')).replaceAll('import.meta.url','base')+'return {context,elements,events};}return startApp();');
const standalone=read('../local.html'),release=read('../dist/index.html');
const packaged=read('../dist/languages.js')+'\n'+['catalog-model.js','reel-player.js','app.js'].map(n=>read('../dist/'+n).replace(/^export /gm,'').replace(/^import .*$/gm,'')).join('\n');
const source=standalone.split('<script>')[1].split('</script>')[0];
async function boot(db=fakeDB(),js=source,lang='de'){
 const {context:c,elements,events}=init(readFileSync,import.meta.url);
 c.window.indexedDB=c.indexedDB=db;
 c.setTimeout=(fn,n)=>n>=100?0:setTimeout(fn,n);
 c.clearTimeout=clearTimeout;c.navigator.languages=[lang];
 vm.runInNewContext(js+';globalThis.app={state,openPlayer,closePlayer,addFiles,selectRoot,jumpToVideoFolder,openFolder,render,refreshFolder,persistence,goBack};',c);
 const h=c.app,$=c.document.getElementById;
 for(let i=0;h.state.restoring && i<100;i++)await new Promise(r=>setTimeout(r,3));
 assert.equal(h.state.restoring,false);
 function choose(n){
  assert.equal($('sourceDialog').open,true);
  const option=$('sourceOptions').children[n];assert.ok(option);option.click();return vm.runInContext('typeof importJob!=="undefined" ? importJob : null',c);
 }
 const pick=(files,id='folderInput')=>$(id).events.change({target:{files}});
 const pickOne=file=>pick([file],'filesInput');
 const refresh=files=>pick(files,'refreshInput');
 const flush=()=>h.persistence.saveMany([]);
 return {h,$,db,c,events,choose,pick,pickOne,refresh,flush};
}
const movie=(path='Urlaub/A.mp4',size=3,lastModified=123)=>({webkitRelativePath:path,size,lastModified,name:path.split('/').pop(),type:'video/mp4'});
const single=(n='C.mov',size=10,modified=100)=>({...movie(n,size,modified),webkitRelativePath:'',type:'video/quicktime'});
const saved=i=>[i.key,i.sourceId,i.sourceName,i.root,i.folder,i.file,i.position,i.poster];
const savedAll=h=>Array.from(h.state.items,saved);
function playAt(env,item,position){
 const {h,$}=env;
 const p=$('player');p.currentTime=0;
 h.openPlayer(item);Object.assign(p,{duration:180,readyState:2,videoWidth:100,videoHeight:100,paused:false,ended:false});
 p.events.loadedmetadata();assert.equal(p.currentTime,item.position||0);
 p.currentTime=position;h.closePlayer();
}
for(const [version,js] of [['HTML',source],['Paket',packaged]]){
 test('QA-001 K07 · '+version+' · getrennte IDs, Bilder, Positionen, Neustart und Abgleich beider Quellen',async()=>{
  const env=await boot(fakeDB(),js),{h,$,pick,choose,db}=env;
  const a=movie(),b=movie('Urlaub/A.mp4',5,222);
  await pick([a]);const first=h.state.items[0];first.poster='data:image/jpeg;base64,QQ==';first.verified=true;
  playAt(env,first,40);
  await pick([b]);assert.equal(first.file,a);assert.equal(first.position,40);
  assert.equal($('sourceOptions').children.length,2);
  assert.match($('sourceOptions').children[0].children[0].children[0].textContent,/eigenen Ordner/);
  await choose(0);assert.equal(h.state.items.length,2);
  const second=h.state.items[1];second.poster='data:image/jpeg;base64,Qg==';second.verified=true;
  playAt(env,second,75);
  assert.equal(first.root,'Urlaub');assert.equal(second.root,'Urlaub (2)');
  assert.notEqual(first.sourceId,second.sourceId);assert.notEqual(first.key,second.key);
  assert.equal(first.file,a);assert.equal(second.file,b);assert.equal(first.position,40);
  await env.flush();assert.equal(db.data.size,2);
  for(const record of db.data.values())assert.ok(!('file' in record || 'url' in record));
  const reopened=await boot(db,js);
  const items=reopened.h.state.items;
  assert.equal(items.length,2);
  for(const [i,t] of [[0,40],[1,75]]){
   assert.equal(items[i].file,null);assert.equal(items[i].sourceId,h.state.items[i].sourceId);
   assert.equal(items[i].position,t);assert.equal(items[i].poster,h.state.items[i].poster);
  }
  for(const [i,f] of [[1,b],[0,a]]){
   const file={...f};await reopened.refresh([file]);
   assert.equal(reopened.$('sourceOptions').children.length,2);
   await reopened.choose(i);assert.equal(items[i].file,file);
   playAt(reopened,items[i],items[i].position);
   reopened.h.selectRoot(items[i].root);
   assert.equal(reopened.h.state.cards.size,1);assert.ok(reopened.h.state.cards.has(items[i].id));
  }
  assert.equal(items[0].position,40);assert.equal(items[1].position,75);
  const before=saved(items[0]);
  await reopened.refresh([movie('Urlaub/A.mp4',20,1234)]);await reopened.choose(1);
  assert.equal(items[1].position,0);assert.equal(items[1].poster,'');
  assert.deepEqual(saved(items[0]),before);
  await reopened.flush();assert.equal(db.data.get(items[0].key).position,40);
 });
 test('QA-002 K06 · '+version+' · aktive, neue und getrennte Dateiobjekte mit denselben Daten',async()=>{
  const env=await boot(fakeDB(),js),{h,$,choose,pickOne,db}=env;
  const a=single();await pickOne(a);const item=h.state.items[0];
  playAt(env,item,40);await pickOne(a);
  assert.ok(!$('sourceDialog').open);assert.equal(h.state.items.length,1);assert.equal(item.position,40);
  const newObject={...a};await pickOne(newObject);assert.equal(item.file,a);
  assert.match($('sourceTitle').textContent,/derselbe Film/);
  await choose(0);assert.equal(h.state.items.length,1);assert.equal(item.file,newObject);assert.equal(item.position,40);
  await env.flush();const restored=await boot(db,js);await restored.pickOne({...a});await restored.choose(0);
  assert.equal(restored.h.state.items.length,1);assert.equal(restored.h.state.items[0].position,40);
  assert.ok(restored.h.state.items[0].file);
  await restored.pickOne({...a});await restored.choose(1);assert.equal(restored.h.state.items.length,2);
  await restored.pickOne(single('C.mov',99,999));assert.equal(restored.h.state.items.length,3);
  assert.equal(new Set(restored.h.state.items.map(i=>i.key)).size,3);
  await restored.flush();assert.equal(db.data.size,3);
 });
}
test('QA-001 · Abbruch bei Hinzufügen, Aktualisieren und Entfernen verändert weder Katalog noch gespeicherte Zuordnung',async()=>{
 const env=await boot(),{h,$,pick,refresh,choose,db}=env;
 const original=movie();await pick([original]);playAt(env,h.state.items[0],40);await env.flush();
 const before=savedAll(h),persisted=structuredClone([...db.data]);
 await pick([movie('Urlaub/A.mp4',5,222)]);$('sourceCancel').click();
 await refresh([movie('Urlaub/A.mp4',5,222)]);$('sourceDialog').events.cancel({preventDefault(){}});
 await refresh([movie('Urlaub/B.mp4')]);await choose(0);
 await env.flush();assert.deepEqual(savedAll(h),before);assert.deepEqual([...db.data],persisted);
});
test('QA-001 · bewusste Neuverbindung und Zurücksetzen nur bei geänderter Datei',async()=>{
 const {h,pick,choose}=await boot();const a=movie();await pick([a]);const item=h.state.items[0];
 item.position=40;const key=item.key;
 await pick([{...a}]);await choose(1);assert.equal(item.position,40);
 await pick([{...a,size:50}]);assert.equal(item.position,40);await choose(1);
 assert.equal(item.position,0);assert.equal(item.key,key);assert.equal(h.state.items.length,1);
});
test('QA-001 · gleicher Name, gleiche Metadaten und verschachtelte Pfade bleiben separat, Abgleich entfernt nur gewählte Quelle',async()=>{
 const {h,pick,refresh,choose,c,db,flush}=await boot();
 const a=movie('Urlaub/Italien/Meer/A.mp4');await pick([a]);await pick([{...a}]);await choose(0);
 const [first,second]=h.state.items;
 assert.equal(first.folder,'Urlaub/Italien/Meer');
 assert.equal(second.folder,'Urlaub (2)/Italien/Meer');
 h.jumpToVideoFolder(second);assert.equal(h.state.cards.size,1);assert.ok(h.state.cards.has(second.id));
 c.confirm=()=>true;await refresh([movie('Urlaub/Italien/Meer/B.mp4')]);await choose(1);
 await flush();assert.equal(db.data.size,2);assert.ok(db.data.has(first.key));assert.ok(!db.data.has(second.key));
 assert.equal(h.state.items[1].sourceId,second.sourceId);assert.equal(h.state.items[1].fileName,'B.mp4');
});
test('QA-001 · echte Quelle mit Namenszusatz und neue Quelle erhalten verschiedene Katalognamen',async()=>{
 const {h,pick,choose}=await boot();await pick([movie()]);await pick([movie('Urlaub (2)/A.mp4')]);
 await pick([{...movie()}]);await choose(0);
 assert.deepEqual(Array.from(h.state.items,i=>i.root),['Urlaub','Urlaub (2)','Urlaub (3)']);
 assert.equal(h.state.items[2].sourceName,'Urlaub');
});
test('QA-001/K10 · datenerhaltende Übernahme aus 1.6 ohne vorherige Quellen-ID',async()=>{
 const db=fakeDB(),key='Urlaub\0Urlaub\0A.mp4';
 db.data.set(key,{key,root:'Urlaub',folder:'Urlaub',name:'A',fileName:'A.mp4',fromFolder:true,position:40,size:3,lastModified:123});
 const env=await boot(db);const {h,pick,choose,refresh}=env;
 const original=h.state.items[0];assert.equal(original.key,key);
 await pick([movie('Urlaub/A.mp4',5,222)]);await choose(0);
 await refresh([movie(),movie('Urlaub/Neu.mov')]);await choose(0);
 assert.equal(h.state.items.length,3);assert.equal(original.position,40);
 assert.equal(h.state.items[2].sourceId,original.sourceId);
 await env.flush();const after=await boot(db);assert.equal(after.h.state.items.length,3);
 assert.equal(new Set(after.h.state.items.map(i=>i.sourceId)).size,2);
});
test('QA-002 · Abbruch einer Mehrfachauswahl übernimmt auch die erste Antwort nicht',async()=>{
 const env=await boot(),{h,pick,choose,$}=env;
 const a=single(),b=single('D.mov');await pick([a,b],'filesInput');await env.flush();
 const old=savedAll(h);
 await pick([single('Neu.mov'),{...a},{...b}],'filesInput');await choose(0);$('sourceCancel').click();
 await env.flush();assert.deepEqual(savedAll(h),old);assert.equal(env.db.data.size,2);
});
test('QA-002 · gleiche Dateinamen innerhalb einer Mehrfachauswahl bleiben separat',async()=>{
 const {h,pick}=await boot();const a=single(),b=single('C.mov',30);
 await pick([a,b,a],'filesInput');assert.equal(h.state.items.length,2);
 assert.notEqual(h.state.items[0].key,h.state.items[1].key);
});
test('QA-003 · X in beiden Ausgaben, Suche und Scrollposition bei Klick und Wischen in beiden Fensterformaten',async()=>{
 for(const markup of [release,standalone]){
  assert.match(markup,/<button id="closePlayer"[^>]*>\s*<svg[^>]*><use href="#close"/);
  assert.doesNotMatch(markup,/downGlyph/);
 }
 for(const [width,height] of [[1024,768],[768,1024]]){
  const {h,pick,$,c}=await boot();await pick([movie()]);h.state.query='A';$('searchInput').value='A';h.render();
  c.window.innerWidth=width;c.window.innerHeight=height;c.window.scrollY=467;
  c.window.scrollTo=arg=>{c.window.scrollY=arg.top;};
  for(const method of ['click','swipe']){
   h.openPlayer(h.state.items[0]);assert.equal($('playerDialog').open,true);
   if(method==='click')$('closePlayer').click();
   else{
    const pad=$('gesturePad');const e={button:0,pointerId:2,clientX:200,clientY:100};
    pad.events.pointerdown(e);pad.events.pointerup({...e,clientY:290});
   }
   assert.equal(h.state.currentVideo,null);assert.equal($('playerDialog').open,false);
   assert.equal(c.window.scrollY,467);assert.equal(h.state.query,'A');assert.equal($('searchInput').value,'A');
  }
 }
});
test('K06 · nach Ordnerimport einzeln ausgewählt, bestehende Ordnerzuordnung und Position bleiben erhalten',async()=>{
 const {h,pick,pickOne,choose,$}=await boot();
 await pick([movie('Filme/Reise/C.mov',10,100)]);
 const original=h.state.items[0];original.position=42;
 await pickOne(single());assert.equal($('sourceDialog').open,true);
 assert.match($('sourceOptions').children[0].children[0].children[0].textContent,/Filme\/Reise/);
 await choose(0);assert.equal(h.state.items.length,1);assert.equal(original.folder,'Filme/Reise');
 assert.equal(original.fromFolder,true);assert.equal(original.position,42);
});
test('K07 · fünf Sprachen, Quellenwahl bleibt nach geänderter Speicherreihenfolge eindeutig',async()=>{
 for(const lang of ['de','en','fr','it','es']){
  const {h,pick,choose,refresh,$}=await boot(fakeDB(),source,lang);
  await pick([movie()]);await pick([movie('Urlaub/A.mp4',6,500)]);await choose(0);
  h.state.items.reverse();const second=h.state.items[0];
  await refresh([movie('Urlaub/A.mp4',7,555)]);
  assert.match($('sourceOptions').children[1].children[0].children[0].textContent,/Urlaub \(2\)/);
  assert.ok($('sourceExplanation').textContent.includes('Urlaub'));
  await choose(1);assert.equal(second.file.size,7);assert.equal(h.state.items[1].file.size,3);
 }
});
test('K12 · 10.000 Einträge, 1 Treffer, nach Abbruch kein zusätzlicher Datensatz',async()=>{
 const {h,pick,$,flush,db}=await boot();
 const items=Array.from({length:10000},(_,i)=>movie('Videos/Gruppe'+(i%20)+'/Film'+i+'.mp4'));
 await pick(items);h.state.query='Film9999';h.render();
 assert.equal(h.state.cards.size,1);assert.equal(h.state.items.length,10000);
 await pick(items.map(i=>({...i})));$('sourceCancel').click();await flush();
 assert.equal(h.state.items.length,10000);assert.equal(db.data.size,10000);
});

const poster='data:image/jpeg;base64,QQ==';
function testFile(color){
 const bytes=readFileSync(new URL('../'+color+'.mov',import.meta.url));
 return new File([bytes],'C.mov',{lastModified:100,type:'video/quicktime'});
}
const folderFile=(e,file,relative='Film/C.mov')=>e.h.addFiles([{file,relative}],'Film',true);
async function savedFilm(env){
 const i=env.h.state.items[0];
 Object.assign(i,{poster,verified:true});
 playAt(env,i,40);await env.flush();return i;
}
for(const [version,js] of [['HTML',source],['Paket',packaged]]){
 for(const variant of ['N09','N10','Neustart']){
  test('QA-002 '+variant+' '+version+' · Einzeldatei vor Ordner, Fortschritt, Bild, Pfad, Schlüsselwechsel',async()=>{
   let e=await boot(fakeDB(),js);
   const a=testFile('red'),b=variant==='N10'?a:testFile('red');
   await e.pickOne(a);const oldKey=(await savedFilm(e)).key;
   if(variant==='Neustart')e=await boot(e.db,js);
   const {h,$,db}=e,i=h.state.items[0],id=i.id;
   h.selectRoot(i.root);h.openFolder(i.folder);
   const before=savedAll(h);
   await folderFile(e,b);
   if(variant==='N10')assert.ok(!$('sourceDialog').open);
   else{
    assert.deepEqual(savedAll(h),before);
    assert.equal($('sourceIncoming').textContent,'Film/C.mov');
    assert.match($('sourceExplanation').textContent,/Vorschaubild/);
    assert.equal($('sourceOptions').children.length,2);
    assert.match($('sourceOptions').children[0].children[0].children[1].textContent,/0:40/);
    await e.choose(0);
   }
   assert.equal(h.state.items.length,1);assert.equal(i.id,id);assert.equal(i.file,b);
   assert.equal(i.position,40);assert.equal(i.poster,poster);assert.equal(i.fromFolder,true);
   assert.equal(i.sourceName,'Film');assert.equal(i.folder,'Film');assert.equal(i.folderName,'Film');
   assert.equal(i.searchText,'c film');assert.equal(h.state.root,'Film');assert.equal(h.state.folder,'Film');
   assert.ok(h.state.cards.has(id));assert.notEqual(i.key,oldKey);
   assert.deepEqual(JSON.parse(i.key),[i.sourceId,'','C.mov']);
   playAt(e,i,40);await e.flush();
   assert.equal(db.data.size,1);assert.ok(!db.data.has(oldKey));assert.ok(!('file' in db.data.get(i.key)));
   const next=await boot(db,js);assert.equal(next.h.state.items.length,1);
   const restored=next.h.state.items[0];assert.equal(restored.position,40);assert.equal(restored.poster,poster);
   assert.equal(restored.folder,'Film');assert.equal(restored.file,null);
   await folderFile(next,testFile('red'));await next.choose(1);
   assert.equal(next.h.state.items.length,1);assert.equal(restored.key,i.key);assert.equal(restored.position,40);
  });
  test('QA-002 N08 '+variant+' '+version+' · Ordner vor Einzeldatei, Ordner bleibt zugeordnet',async()=>{
   let e=await boot(fakeDB(),js);
   const a=testFile('red');await folderFile(e,a,'Film/Ort/C.mov');
   const key=(await savedFilm(e)).key;
   if(variant==='Neustart')e=await boot(e.db,js);
   const b=variant==='N10'?a:testFile('red');await e.pickOne(b);
   if(variant==='N10')assert.ok(!e.$('sourceDialog').open);else await e.choose(0);
   const [i]=e.h.state.items;
   assert.equal(i.key,key);assert.equal(i.position,40);assert.equal(i.poster,poster);
   assert.equal(i.folder,'Film/Ort');assert.equal(i.file,b);assert.equal(e.h.state.items.length,1);
   await e.flush();assert.equal(e.db.data.size,1);assert.equal(e.db.data.get(key).position,40);
  });
 }
 for(const folderFirst of [true,false])for(const restart of [true,false]){
  test('QA-002 '+version+' · verschiedene MOV mit denselben Metadaten · Ordner zuerst '+folderFirst+' · Neustart '+restart,async()=>{
   let e=await boot(fakeDB(),js);
   const a=testFile('red'),b=testFile('blue');assert.equal(a.size,b.size);
   assert.notDeepEqual(await a.arrayBuffer(),await b.arrayBuffer());
   if(folderFirst)await folderFile(e,a);else await e.pickOne(a);
   const key=(await savedFilm(e)).key;
   if(restart)e=await boot(e.db,js);
   const before=savedAll(e.h);
   if(folderFirst)await e.pickOne(b);else await folderFile(e,b);
   assert.deepEqual(savedAll(e.h),before);assert.equal(e.$('sourceDialog').open,true);
   await e.choose(1);const [one,two]=e.h.state.items;
   assert.equal(one.file,restart?null:a);assert.equal(one.key,key);
   assert.equal(one.position,40);assert.equal(two.position,0);assert.equal(two.poster,'');assert.equal(two.file,b);
   assert.equal(one.fromFolder,folderFirst);assert.equal(two.fromFolder,!folderFirst);
   playAt(e,two,75);await e.flush();
   const after=await boot(e.db,js);assert.equal(after.h.state.items.length,2);
   assert.equal(e.db.data.get(key).position,40);assert.equal(e.db.data.get(two.key).position,75);
  });
 }
}
test('QA-002 · Abbruch einer Aktualisierung nach Bestätigung von Entfernung und erster Zuordnung',async()=>{
 const e=await boot(),{h,db,choose,$}=e;
 await e.pick([movie('Film/Alt.mov')]);await e.pick([single(),single('D.mov')],'filesInput');
 await e.flush();const old=savedAll(h),records=structuredClone([...db.data]);let asked=false;
 e.c.confirm=()=>{asked=true;return true;};
 await e.refresh([movie('Film/Neu.mov'),movie('Film/C.mov',10,100),movie('Film/D.mov',10,100)]);
 await choose(0);assert.ok(asked);await choose(0);assert.equal($('sourceIncoming').textContent,'Film/D.mov');
 $('sourceCancel').click();await e.flush();
 assert.deepEqual(savedAll(h),old);assert.deepEqual([...db.data],records);
});
test('QA-002 · exakte Referenz im zweiten Unterordner hat Vorrang, Fortschritt bleibt eindeutig',async()=>{
 const e=await boot(),a=single();await e.pickOne(a);await savedFilm(e);
 await e.h.addFiles([{file:single(),relative:'Film/A/C.mov'},{file:a,relative:'Film/B/C.mov'}],'Film',true);
 assert.ok(!e.$('sourceDialog').open);await e.flush();
 const [b,c]=e.h.state.items;assert.equal(b.folder,'Film/B');assert.equal(b.position,40);assert.equal(c.folder,'Film/A');assert.equal(c.position,0);
 assert.equal(e.db.data.size,2);
});
test('QA-002 · bei zwei Treffern jeden Eintrag nur einmal vergeben, Ziel-Unterordner, Suche und Sprung',async()=>{
 const e=await boot();await e.pick([single(),single()],'filesInput');
 const [a,b]=e.h.state.items;a.position=23;b.position=45;
 await e.pick([movie('Film/A/C.mov',10,100),movie('Film/B/C.mov',10,100)]);
 assert.equal(e.$('sourceOptions').children.length,3);await e.choose(1);
 assert.equal(e.$('sourceOptions').children.length,2);await e.choose(0);
 assert.equal(b.folder,'Film/A');assert.equal(a.folder,'Film/B');assert.equal(b.position,45);assert.equal(a.position,23);
 assert.equal(b.folderName,'A');assert.equal(a.searchText,'c film/b');e.h.jumpToVideoFolder(b);
 assert.equal(e.h.state.cards.size,1);assert.ok(e.h.state.cards.has(b.id));await e.flush();assert.equal(e.db.data.size,2);
});
test('QA-002/001 · bestehende getrennte Ordnerquellen bleiben bei Übernahme in die zweite unabhängig',async()=>{
 const e=await boot();await e.pick([movie('Film/A.mov')]);await e.pick([movie('Film/A.mov')]);await e.choose(0);
 const [first,second]=e.h.state.items;first.position=21;second.position=42;
 await e.pickOne(single());const third=e.h.state.items[2];third.position=40;
 await e.refresh([movie('Film/A.mov'),movie('Film/Tief/C.mov',10,100)]);await e.choose(1);
 assert.equal(e.$('sourceIncoming').textContent,'Film (2)/Tief/C.mov');await e.choose(0);
 assert.equal(first.position,21);assert.equal(second.position,42);assert.equal(third.position,40);
 assert.equal(third.sourceId,second.sourceId);assert.notEqual(third.sourceId,first.sourceId);assert.equal(third.sourceName,'Film');
 await e.flush();assert.equal(e.db.data.size,3);
});
test('QA-002 · Altbestand ohne Quellen-ID wird nach Bestätigung genau einmal unter neuem Schlüssel gespeichert',async()=>{
 const db=fakeDB(),key='Dateiauswahl 1\0Dateiauswahl 1\0C.mov';
 db.data.set(key,{key,root:'Dateiauswahl 1',folder:'Dateiauswahl 1',name:'C',fileName:'C.mov',size:10,lastModified:100,position:40,poster});
 const env=await boot(db);await env.pick([movie('Film/C.mov',10,100)]);await env.choose(0);await env.flush();
 assert.ok(!db.data.has(key));assert.equal(db.data.size,1);
 const [i]=(await boot(db)).h.state.items;assert.equal(i.folder,'Film');assert.equal(i.position,40);assert.equal(i.poster,poster);
});
test('QA-002 · auch nach Abbruch im ersten Dialog bleiben alter Schlüssel und Zuordnung bestehen',async()=>{
 for(const lang of ['de','en','fr','it','es']){
  const e=await boot(fakeDB(),packaged,lang);
  await e.pickOne(testFile('red'));await savedFilm(e);
  const old=savedAll(e.h),persisted=structuredClone([...e.db.data]);
  await e.pick([movie('Film/Ort/C.mov',testFile('red').size,100)]);
  assert.match(e.$('sourceExplanation').textContent,/C\.mov/);
  assert.match(e.$('sourceOptions').children[0].children[0].children[0].textContent,/1/);
  assert.equal(e.$('sourceIncoming').textContent,'Film/Ort/C.mov');
  e.$('sourceDialog').events.cancel({preventDefault(){}});
  await e.flush();assert.deepEqual(savedAll(e.h),old);assert.deepEqual([...e.db.data],persisted);
 }
});
test('QA-002 · übrige Einzelauswahl bleibt nach Teilübernahme erreichbar, alte Suche wird erneuert',async()=>{
 const e=await boot(),a=single(),b=single('D.mov');await e.pick([a,b],'filesInput');
 const [first,second]=e.h.state.items;
 e.h.selectRoot(first.root);e.h.openFolder(first.folder);
 await folderFile(e,a,'Film/Ort/C.mov');
 assert.equal(e.h.state.root,second.root);assert.equal(e.h.state.cards.size,1);assert.ok(e.h.state.cards.has(second.id));
 e.h.selectRoot(null);e.h.state.query='ort';e.h.render();
 assert.equal(e.h.state.cards.size,1);assert.ok(e.h.state.cards.has(first.id));
 await e.flush();assert.equal(e.db.data.size,2);
});
test('QA-002 · gemeinsame Auswahl eines identischen Dateiobjekts erzeugt nur den Ordnerfilm',async()=>{
 const e=await boot(),a=single();
 await e.h.addFiles([a,{file:a,relative:'Film/C.mov'}]);
 assert.equal(e.h.state.items.length,1);assert.equal(e.h.state.items[0].folder,'Film');
});

import {webcrypto} from 'node:crypto';
for(const [version,js] of [['HTML',source],['Paket',packaged]]){
 test('UX-01/02 · '+version+' · leer, zwei Quellen, langer Name, unabhängige Ordnerfilter und Zurück',async()=>{
  const {h,$,pick,c}=await boot(fakeDB(),js);
  const label=$('libraryLabel'),chips=$('chips'),menu=$('libraryMenu');
  assert.equal(label.hidden,true);assert.equal(label.textContent,'');assert.equal(chips.children.length,0);
  const name='Reisen & <Italien> ' + 'Südtirol'.repeat(12);
  await pick([movie(name+'/Nord/A.mov'),movie(name+'/Süd/B.mov'),movie('Winter/Ost/C.mov')]);
  assert.equal(label.hidden,false);assert.equal(label.textContent,'Alle Mediatheken');
  assert.equal(chips.children[0].textContent,'Alle');assert.equal(chips.children[0]['aria-current'],'location');
  assert.equal(h.state.cards.size,3);
  menu.children.find(b=>b.textContent===name).click();
  assert.equal(label.textContent,name);assert.ok($('libraryButton')['aria-label'].includes(name));
  assert.equal($('libraryButton').title,name);
  assert.equal(menu.children.filter(b=>b['aria-checked']==='true').length,1);
  assert.equal(h.state.cards.size,2);
  assert.ok(!chips.children.some(x=>x.textContent==='Ost'));
  const n=h.state.history.length;chips.children[0].click();assert.equal(h.state.history.length,n);
  chips.children.find(b=>b.textContent==='Nord').click();
  assert.equal(chips.children[0].textContent,'Alle');assert.equal(chips.children.find(c=>c.textContent==='Nord')['aria-current'],'location');
  assert.equal(chips.children[0]['aria-current'],'false');assert.equal(h.state.cards.size,1);
  h.state.query='A';$('searchInput').value='A';h.render();chips.scrollLeft=37;
  c.window.scrollY=127;c.window.scrollTo=pos=>c.window.scrollY=pos.top;
  chips.children[0].click();assert.equal(h.state.root,name);assert.equal(h.state.folder,null);
  assert.equal(h.state.cards.size,2);assert.equal($('searchInput').value,'');
  assert.equal(chips.children[0]['aria-current'],'location');assert.equal(chips.scrollLeft,0);
  $('back').click();assert.equal(h.state.folder,name+'/Nord');assert.equal($('searchInput').value,'A');
  assert.equal(label.textContent,name);assert.equal(c.window.scrollY,127);assert.equal(chips.scrollLeft,37);
  h.goBack();h.goBack();assert.equal(label.textContent,'Alle Mediatheken');
  assert.equal(h.state.root,null);assert.equal(h.state.cards.size,3);
 });
 test('UX-02 · '+version+' · Startsuche mit Alle zurücksetzen, vorherige Suche und Liste wiederherstellen',async()=>{
  const {h,$,pick}=await boot(fakeDB(),js);
  await pick([movie('A/Ort/Clip.mov'),movie('B/Ort/Test.mov')]);$('viewButton').click();
  const button=$('chips').children[0];
  $('searchInput').events.input({target:{value:'Clip'}});h.render();
  assert.equal(h.state.cards.size,1);assert.equal(button['aria-current'],'location');
  assert.equal(button,$('chips').children[0]);button.click();
  assert.equal(h.state.cards.size,2);assert.equal(h.state.view,'list');assert.equal(button['aria-current'],'location');
  h.goBack();assert.equal(h.state.query,'Clip');assert.equal(h.state.cards.size,1);assert.equal(h.state.view,'list');
 });
 test('UX-03 · '+version+' · Deckung beim App-Wechsel, Abbruch, falsche und richtige PIN',async()=>{
  const {h,$,pick,c,events}=await boot(fakeDB(),js);
  c.crypto=c.window.crypto=webcrypto;c.window.isSecureContext=true;
  await pick([movie('Urlaub/Nord/Strand.mov')]);h.openFolder('Urlaub/Nord');
  $('settingsButton').click();const form=$('pinState').children[0];
  form.children[0].value=form.children[1].value='0426';
  await form.events.submit({preventDefault(){}});
  assert.ok(c.localStorage.getItem('mediathek.pin'));
  const root=c.document.documentElement,lock=$('lockDialog'),pin=$('unlockPin');
  c.document.visibilityState='hidden';events.visibilitychange();
  assert.equal(root.dataset.locked,'true');assert.equal(lock.open,true);assert.ok(!$('settingsDialog').open);
  assert.equal($('libraryMenu').hidden,true);assert.equal($('toast').hidden,true);
  let prevented=false;lock.events.cancel({preventDefault(){prevented=true;}});assert.ok(prevented);
  c.document.visibilityState='visible';events.visibilitychange();
  const submit=async value=>{pin.value=value;await $('unlockForm').events.submit({preventDefault(){}});};
  await submit('5999');assert.ok($('unlockError').textContent);assert.equal(lock.open,true);
  assert.equal(root.dataset.locked,'true');assert.equal(pin.value,'');
  await submit('0426');assert.equal(lock.open,false);assert.equal(h.state.locked,false);
  assert.equal(root.dataset.locked,undefined);assert.equal(h.state.folder,'Urlaub/Nord');assert.equal(pin.value,'');
  c.document.visibilityState='hidden';events.visibilitychange();assert.equal(lock.open,true);
  await submit('0426');assert.equal(root.dataset.locked,'true');assert.equal(lock.open,true);
  pin.value='123';events.visibilitychange();assert.equal(pin.value,'');
  c.document.visibilityState='visible';events.visibilitychange();
  const pending=submit('0426');
  c.document.visibilityState='hidden';events.visibilitychange();
  c.document.visibilityState='visible';events.visibilitychange();
  await pending;assert.equal(lock.open,true);assert.equal(root.dataset.locked,'true');
  await submit('0426');assert.equal(lock.open,false);
 });
}
test('UX-01/02/06 · fünf Sprachen ohne Dateien-Hinweis und Text-Chips',async()=>{
 for(const [lang,chip,notice] of [['de','Alle','keine Ordner direkt'],['en','All','open folders directly'],['fr','Tous','ouvrir de dossier directement'],['it','Tutti','aprire cartelle direttamente'],['es','Todos','abrir carpetas directamente']]){
  const {h,$,pick,c}=await boot(fakeDB(),source,lang);await pick([movie('A/Eins/Film.mov')]);
  assert.equal($('chips').children[0].textContent,chip);
  assert.ok($('chips').children.every(chip=>chip.children.length===0));
  assert.equal($('libraryLabel').textContent,vm.runInContext("tr('all')",c));
  assert.ok(!source.includes(notice));
  h.selectRoot('A');assert.equal($('libraryLabel').textContent,'A');
 }
});
test('UX-03 · PIN beim Start mit gespeichertem Katalog, Sperre bleibt auch nach asynchroner Wiederherstellung',async()=>{
 const initial=await boot();await initial.pick([movie()]);await initial.flush();
 const {context:c}=init(readFileSync,import.meta.url);
 c.window.indexedDB=c.indexedDB=initial.db;
 c.localStorage.setItem('mediathek.pin',JSON.stringify({version:1,salt:[0],hash:[1]}));
 vm.runInNewContext(source+';globalThis.h={state};',c);
 const lock=c.document.getElementById('lockDialog');
 assert.equal(lock.open,true);assert.equal(c.document.documentElement.dataset.locked,'true');
 for(let i=0;c.h.state.restoring && i<100;i++)await new Promise(r=>setTimeout(r,3));
 assert.equal(c.h.state.items.length,1);assert.equal(c.h.state.locked,true);
 assert.equal(lock.open,true);assert.equal(c.document.documentElement.dataset.locked,'true');
});

import {generateKeyPairSync,sign,createHash} from 'node:crypto';
const submitEvent={preventDefault(){}};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function titles($){
 const out=[];
 function read(n){
   if(n.className==='video-title')out.push(n.textContent);
   for(const child of n.children||[])read(child);
 }
 read($('catalog'));return out;
}
for(const [version,js] of [['Web',packaged],['Einzeldatei',source]]){
 test(version+' · Name, Zeit, Gleichstand, unbekannt, globale Suche und Ordnerhierarchie',async()=>{
   const {h,$,pick,c,db,flush}=await boot(fakeDB(),js);
   await pick([movie('A/Süd/Clip 12.mp4',2,1),movie('A/Nord/Clip 2.mp4',3,90),
     movie('A/Nord/Clip 10.mp4',4,90),movie('A/Nord/Clip 1.mp4',3,0),
     movie('A/Nord/Clip 4.mp4',3,100),movie('A/Süd/Clip 3.mp4',1,null)]);
   assert.deepEqual(titles($),['Clip 1','Clip 2','Clip 4','Clip 10','Clip 3','Clip 12']);
   const chips=$('chips').children.slice();
   $('sortButton').click();assert.equal($('sortMenu').hidden,false);
   assert.equal($('sortName')['aria-checked'],'true');$('sortDate').click();
   assert.equal($('sortMenu').hidden,true);assert.equal($('sortDate')['aria-checked'],'true');
   assert.deepEqual(titles($),['Clip 4','Clip 2','Clip 10','Clip 1','Clip 12','Clip 3']);
   assert.ok(chips.every((n,i)=>n===$('chips').children[i]));
   assert.equal(c.localStorage.getItem('mediathek.sort'),'date');
   $('viewButton').click();assert.equal(h.state.view,'list');
   h.state.query='Clip';h.render();
   assert.deepEqual(titles($),['Clip 4','Clip 2','Clip 10','Clip 12','Clip 1','Clip 3']);
   h.openFolder('A/Nord');const history=h.state.history.length;
   assert.deepEqual(titles($),['Clip 4','Clip 2','Clip 10','Clip 1']);
   $('sortName').click();assert.equal(h.state.history.length,history);
   assert.equal(h.state.folder,'A/Nord');
   assert.deepEqual(titles($),['Clip 1','Clip 2','Clip 4','Clip 10']);
   h.goBack();assert.equal(h.state.query,'Clip');
   assert.deepEqual(titles($),['Clip 1','Clip 2','Clip 3','Clip 4','Clip 10','Clip 12']);
   $('sortDate').click();await flush();
   const restarted=await boot(db,"localStorage.setItem('mediathek.sort','date');\n"+js);
   assert.equal(restarted.h.state.sort,'date');
   assert.deepEqual(titles(restarted.$),['Clip 4','Clip 2','Clip 10','Clip 1','Clip 12','Clip 3']);
 });
 test(version+' · ohne 12er- oder 48er-Grenze in Karussell, Galerie und Liste',async()=>{
   const {h,$,pick,c}=await boot(fakeDB(),js);
   await pick(Array.from({length:61},(_,i)=>movie('A/Film '+(61-i)+'.mp4',8,61-i)));
   const observer=vm.runInContext('slotObserver',c);
   for(const action of [()=>{},()=>h.openFolder('A'),()=>$('viewButton').click(),()=>{h.state.query='Film';h.render();}]){
     action();
     for(const [id,first,last] of [['sortName','Film 1','Film 61'],['sortDate','Film 61','Film 1']]){
       $(id).click();const positions=[...observer.targets];assert.equal(positions.length,61);
       assert.equal(titles($)[0],first);assert.ok(h.state.cards.size<30);
       observer.emit(positions.map(target=>({target,isIntersecting:true})));
       assert.equal(titles($).length,61);assert.equal(titles($).at(-1),last);
     }
   }
 });
 test(version+' · Einstellungen nur bei echtem Außentipp schließen',async()=>{
   const {h,$}=await boot(fakeDB(),js);
   $('settingsButton').click();const panel=$('settingsDialog');
   $('themeControl').onclick({target:{closest:()=>({dataset:{theme:'dark'}})}});
   let stopped=false,prevented=false;
   const evt=(clientX,clientY)=>({clientX,clientY,target:panel,button:0,stopPropagation(){stopped=true},preventDefault(){prevented=true}});
   const inside=evt(650,430),outside=evt(0,0);
   panel.events.pointerdown(inside);panel.events.click(outside);assert.ok(panel.open);
   panel.events.pointerdown(inside);panel.events.click(inside);assert.ok(panel.open);
   panel.events.pointerdown(outside);panel.events.pointercancel();panel.events.click(outside);assert.ok(panel.open);
   $('deviceDialog').showModal();panel.events.pointerdown(outside);panel.events.click(outside);
   assert.ok(panel.open && $('deviceDialog').open);$('deviceDialog').close();
   panel.events.pointerdown(outside);panel.events.click(outside);assert.equal(panel.open,false);
   assert.ok(stopped && prevented);assert.equal(h.state.theme,'dark');
 });
}
async function authSetup(available=true){
 const env=await boot(fakeDB(),packaged);const {c,$,h,events}=env;
 c.crypto=c.window.crypto=webcrypto;c.window.isSecureContext=true;
 c.location=new URL('https://example.test/reelattic/');
 Object.assign(c,{TextDecoder,atob,btoa});
 const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const sha=value=>createHash('sha256').update(value).digest();
 const origin=c.location.origin;
 const rawId=Buffer.from('test-credential');
 let user,mode='ok',creates=0;
 const build=(options,create)=>{
    if(mode==='cancel')throw Error('Cancelled');
    const p=options.publicKey;
    assert.equal(create?p.authenticatorSelection.userVerification:p.userVerification,'required');
    if(create)user=p.user.id;
    const clientDataJSON=Buffer.from(JSON.stringify({type:create?'webauthn.create':'webauthn.get',
      origin:mode==='origin'?'https://elsewhere.test':origin,
      challenge:mode==='challenge'?'stale':Buffer.from(p.challenge).toString('base64url')}));
    const auth=Buffer.alloc(create?56+rawId.length:37);
    sha(mode==='rp'?'elsewhere.test':c.location.hostname).copy(auth);
    auth[32]=(mode==='noUV'?1:5)|(create?64:0);
    if(create){auth.writeUInt16BE(rawId.length,53);rawId.copy(auth,55);}
    const signature=sign('sha256',Buffer.concat([auth,sha(clientDataJSON)]),privateKey);
    if(mode==='signature')signature[signature.length-1]^=1;
    if(mode==='legacy' && create){
      const xy=publicKey.export({format:'jwk'});
      const cose=Buffer.concat([Buffer.from('a5010203262001215820','hex'),Buffer.from(xy.x,'base64url'),Buffer.from('225820','hex'),Buffer.from(xy.y,'base64url')]);
      const data=Buffer.concat([auth.subarray(0,-1),cose]);
      const attestationObject=Buffer.concat([Buffer.from('a363666d74646e6f6e656761747453746d74a068617574684461746158','hex'),Buffer.from([data.length]),data]);
      return {type:'public-key',rawId,authenticatorAttachment:'platform',response:{clientDataJSON,attestationObject}};
    }
    return {type:'public-key',rawId:mode==='id'?Buffer.from('other'):rawId,authenticatorAttachment:'platform',
      response:{getAuthenticatorData:()=>auth,getPublicKey:()=>publicKey.export({format:'der',type:'spki'}),
      getPublicKeyAlgorithm:()=>-7,authenticatorData:auth,clientDataJSON,signature,userHandle:user}};
 };
 c.window.PublicKeyCredential={isUserVerifyingPlatformAuthenticatorAvailable:async()=>available};
 c.window.AuthenticatorAttestationResponse={prototype:{getPublicKey(){},getPublicKeyAlgorithm(){},getAuthenticatorData(){}}};
 c.navigator.credentials={create:async o=>{creates++;return build(o,true)},get:async o=>build(o,false)};
 $('settingsButton').click();await tick();
 assert.equal($('deviceToggle').disabled,true);
 const form=$('pinState').children[0];form.children[0].value=form.children[1].value='0426';
 await form.events.submit(submitEvent);await tick();
 const send=async value=>{$('devicePin').value=value;await $('deviceForm').events.submit(submitEvent);};
 const hide=()=>{c.document.visibilityState='hidden';events.visibilitychange();};
 const show=()=>{c.document.visibilityState='visible';events.visibilitychange();};
 return {...env,send,hide,show,mode:x=>mode=x,creates:()=>creates,
  enable:async()=>{$('deviceToggle').click();await send('0426');await send('');assert.equal($('deviceToggle')['aria-checked'],'true')}};
}
test('Ohne Plattform-Authentifizierung bleibt Schalter aus und deaktiviert',async()=>{
 const {$}=await authSetup(false);
 assert.equal($('deviceToggle').disabled,true);assert.equal($('deviceToggle')['aria-checked'],'false');
 assert.match($('deviceHint').textContent,/nicht verfügbar/);
});
test('Falsche PIN, abgebrochene Einrichtung und fehlende Verifikation aktivieren nichts',async()=>{
 const {$,send,mode,creates}=await authSetup();
 $('deviceToggle').click();await send('1234');assert.equal(creates(),0);
 await send('0426');assert.equal(creates(),0);
 for(const failure of ['cancel','noUV','origin','challenge','rp']){
   mode(failure);await send('');assert.equal($('deviceToggle')['aria-checked'],'false');assert.ok($('deviceError').textContent);
 }
 $('deviceCancel').click();assert.ok(!$('deviceDialog').open);
});
test('Passkey-Simulation mit echter ES256-Signatur, Negativfällen und Deaktivierung',async()=>{
 const {$,h,send,mode,enable,hide,show}=await authSetup();
 await enable();mode('cancel');hide();show();await tick();assert.equal($('deviceUnlock').hidden,false);
 for(const failure of ['cancel','origin','challenge','rp','id','noUV','signature']){
   mode(failure);await $('deviceUnlock').onclick();assert.equal(h.state.locked,true);assert.ok($('unlockError').textContent);
 }
 mode('ok');await $('deviceUnlock').onclick();assert.equal(h.state.locked,false);
 $('settingsButton').click();$('deviceToggle').click();await send('0426');
 assert.equal($('deviceToggle')['aria-checked'],'false');hide();assert.equal($('deviceUnlock').hidden,true);
});
test('App-Wechsel entwertet Anmeldung, danach entsperrt die PIN',async()=>{
 const {$,h,enable,hide,show,mode}=await authSetup();
 await enable();mode('cancel');hide();show();await tick();
 mode('ok');const pending=$('deviceUnlock').onclick();hide();show();await pending;
 assert.equal(h.state.locked,true);$('unlockPin').value='0426';await $('unlockForm').events.submit(submitEvent);
 assert.equal(h.state.locked,false);
});
test('Passkey nach Entfernen der PIN und bei Neueinrichtung nicht mehr aktiv',async()=>{
 const {$,enable,c}=await authSetup();await enable();
 const form=$('pinState').children[0];form.children[0].value='0426';await form.events.submit(submitEvent);
 assert.equal(c.localStorage.getItem('mediathek.pin'),null);assert.equal($('deviceToggle').disabled,true);
 const next=$('pinState').children[0];next.children[0].value=next.children[1].value='3579';await next.events.submit(submitEvent);
 assert.equal($('deviceToggle')['aria-checked'],'false');assert.ok($('deviceUnlock').hidden);
});
test('Keine nachträgliche Aktivierung nach App-Wechsel während der Passkey-Einrichtung',async()=>{
 const {$,send,hide,show,h}=await authSetup();
 $('deviceToggle').click();await send('0426');const task=send('');hide();show();await task;
 assert.equal(h.state.locked,true);assert.equal($('deviceToggle')['aria-checked'],'false');assert.ok(!$('deviceDialog').open);
});
test('Sortiermenü übersetzt, Navigation mit Pfeiltasten und Escape',async()=>{
 for(const [lang,label] of [['de','Sortieren'],['en','Sort'],['fr','Trier'],['it','Ordina'],['es','Ordenar']]){
   const {$,c}=await boot(fakeDB(),packaged,lang);
   assert.equal(vm.runInContext("tr('sort')",c),label);
   $('sortButton').click();const menu=$('sortMenu');
   menu.events.keydown({key:'ArrowDown',target:$('sortName'),preventDefault(){}});
   assert.equal($('sortReverse').focused,true);menu.events.keydown({key:'Escape',preventDefault(){}});
   assert.ok(menu.hidden && $('sortButton').focused);
 }
});

test('1.8 · alle vier Reihenfolgen in Start, Galerie, Liste und Suche, Neustart',async()=>{
 const {h,$,db,pick,flush}=await boot(fakeDB(),packaged);
 await pick([movie('A/Ort/Clip 12.mp4',2,3),movie('A/Ort/Clip 1.mp4',2,0),movie('A/Ort/Clip 4.mp4',2,1),movie('A/Ort/Clip 2.mp4',2,3)]);
 const modes={sortName:[1,2,4,12],sortReverse:[12,4,2,1],sortDate:[2,12,4,1],sortOld:[4,2,12,1]};
 for(const next of [()=>{},()=>h.openFolder('A/Ort'),()=>$('viewButton').click(),()=>{h.state.query='Clip';h.render();}]){
   next();
   for(const [id,numbers] of Object.entries(modes)){
     $(id).click();assert.deepEqual(titles($),numbers.map(n=>'Clip '+n));
     assert.deepEqual(Object.keys(modes).filter(key=>$(key)['aria-checked']==='true'),[id]);
   }
 }
 await flush();
 const re=await boot(db,"localStorage.setItem('mediathek.sort','old');\n"+packaged);
 assert.deepEqual(titles(re.$),modes.sortOld.map(n=>'Clip '+n));
});
function askRemove($,name){
 $('libraryMenu').children.at(-1).click();assert.ok($('manageDialog').open);
 const button=$('sourcesList').children.map(row=>row.children.at(-1)).find(b=>b['aria-label']===name+' entfernen');
 assert.ok(button,name);button.click();assert.ok($('removeDialog').open);
 assert.ok($('removeTitle').textContent.includes(name));
}
async function checkAssignmentFailure(js){
 const {h,$,db,pick,c,flush}=await boot(fakeDB(),js);
 const files=['A/Nord/1.mp4','A/Nordsee/2.mp4','B/Nord/3.mp4'].map(x=>Object.freeze(movie(x)));
 await pick(files);
 const item=h.state.items[0];
 item.favorite=true;item.position=23;
 assert.ok(await h.persistence.save(item));await flush();
 h.openFolder('A/Nord');
 const before=savedAll(h),history=JSON.stringify(h.state.history),records=structuredClone(db.data);
 const save=h.persistence.saveMany;
 h.persistence.saveMany=async()=>false;
 askRemove($,'A/Nord');await $('removeSource').onclick();
 assert.deepEqual(savedAll(h),before);
 assert.equal(JSON.stringify(h.state.history),history);
 assert.equal(item.favorite,true);assert.ok(!item.detached);
 assert.deepEqual(db.data,records);assert.equal($('toast').hidden,false);
 assert.equal($('toast').textContent,vm.runInContext("tr('saveFail')",c));
 const restart=await boot(db,js);
 const restored=restart.h.state.items.find(i=>i.key===item.key);
 assert.equal(restored.position,23);assert.equal(restored.favorite,true);
 assert.equal(restart.h.state.items.length,3);
 const write=Promise.withResolvers();
 h.persistence.saveMany=()=>write.promise;
 askRemove($,'A/Nord');const pending=$('removeSource').onclick();
 assert.deepEqual(savedAll(h),before);
 await vm.runInContext('toggleFavorite(state.items[0])',c);
 assert.equal($('toast').textContent,vm.runInContext("tr('importBusy')",c));
 write.reject(Error('aborted'));await pending;
 assert.deepEqual(savedAll(h),before);assert.deepEqual(db.data,records);
 assert.equal($('toast').textContent,vm.runInContext("tr('saveFail')",c));
 h.persistence.saveMany=save;
 askRemove($,'A/Nord');await $('removeSource').onclick();
 assert.deepEqual(Array.from(h.state.items,i=>i.folder),['A/Nordsee','B/Nord']);
 assert.equal(item.detached,true);assert.equal(db.data.has(item.key),false);
 assert.equal(h.state.items[1].file,files[2]);
 const after=await boot(db,js);
 assert.deepEqual(Array.from(after.h.state.items,i=>i.folder),['A/Nordsee','B/Nord']);
 assert.equal(files[0].webkitRelativePath,'A/Nord/1.mp4');
}
async function checkClearAndLateArtwork(js){
 const {h,$,db,pick,c,flush}=await boot(fakeDB(),js);
 await pick([movie('A/1.mp4'),movie('B/2.mp4')]);await flush();
 const before=savedAll(h),records=structuredClone(db.data);
 const clear=()=>{
  vm.runInContext('showSources()',c);$('clearLibrary').click();return $('removeSource').onclick();
 };
 db.abortNextWrite();await clear();
 assert.equal($('toast').textContent,vm.runInContext("tr('clearFail')",c));
 assert.deepEqual(savedAll(h),before);assert.deepEqual(db.data,records);
 assert.equal((await boot(db,js)).h.state.items.length,2);
 const target=h.state.items[0],save=h.persistence.saveMany;
 const release=Promise.withResolvers(),committed=Promise.withResolvers();
 h.persistence.saveMany=async(...args)=>{assert.ok(await save(...args));committed.resolve();return await release.promise;};
 askRemove($,'A');const action=$('removeSource').onclick();await committed.promise;
 h.persistence.saveMany=save;
 release.resolve(true);
 for(let i=0;i<5;i++){
  await Promise.resolve();
  if(h.state.items.includes(target))vm.runInContext('saveArtwork(state.items[0])',c);
 }
 await action;await flush();
 assert.equal(db.data.has(target.key),false);
 assert.equal((await boot(db,js)).h.state.items.length,1);
 await clear();
 assert.equal(db.data.size,0);assert.equal(h.state.items.length,0);
}
test('1.8 · Unterordner einschließlich tiefer Ebenen, Abbruch, Neuabgleich, Neustart, neu hinzufügen, letzter Ordner',async()=>{
 for(const js of [packaged,source]){await checkAssignmentFailure(js);await checkClearAndLateArtwork(js);}
 const {h,$,pick,flush,db}=await boot(fakeDB(),packaged);
 const files=['A/Nord/U/1.mp4','A/Nord/2.mp4','A/Nordsee/3.mp4','B/Nord/4.mp4'].map(x=>Object.freeze(movie(x)));
 await pick(files);h.openFolder('A/Nord/U');
 askRemove($,'A/Nord');$('keepSource').click();assert.equal(h.state.items.length,4);
 askRemove($,'A/Nord');await $('removeSource').onclick();
 assert.equal(h.state.folder,null);assert.equal(h.state.root,'A');
 assert.deepEqual(Array.from(h.state.items,i=>i.folder),['A/Nordsee','B/Nord']);
 await flush();
 const re=await boot(db,packaged);assert.equal(re.h.state.items.length,2);
 await re.refresh(files.slice(0,3));await re.choose(0);assert.equal(re.h.state.items.length,2);
 assert.equal(re.h.state.items.find(i=>i.root==='A').file,files[2]);
 await re.pick([movie('Nord/2.mp4')]);assert.equal(re.h.state.items.length,3);
 for(const name of ['Nord','A','B']){askRemove(re.$,name);await re.$('removeSource').onclick();}
 assert.equal(re.$('emptyState').hidden,false);await re.flush();assert.equal(db.data.size,0);
 assert.equal(files[1].webkitRelativePath,'A/Nord/2.mp4');
});
test('1.8 · gleichnamige Zuordnungen getrennt, Suchbegriff, Verlauf',async()=>{
 const {h,$,pick,choose,flush,db}=await boot(fakeDB(),packaged);
 await pick([movie('X/A.mp4')]);await pick([movie('X/B.mp4')]);await choose(0);
 h.selectRoot('X');h.openFolder('X');h.state.query='B';h.render();
 askRemove($,'X');await $('removeSource').onclick();
 assert.equal(h.state.query,'B');assert.equal(h.state.root,null);assert.equal(h.state.folder,null);
 assert.deepEqual(titles($),['B']);assert.ok(h.state.history.every(x=>x.root!=='X'));
 await flush();const re=await boot(db,packaged);assert.equal(re.h.state.items[0].root,'X (2)');
});
test('1.8 · Herunterziehen nur oben, vertikal, ausreichend weit und ohne Sperre',async()=>{
 const {events,$,pick,c,h}=await boot(fakeDB(),packaged);
 await pick([movie()]);$('libraryMenu').hidden=true;let calls=0;
 $('refreshInput').webkitdirectory=true;$('refreshInput').click=()=>calls++;
 const gesture=(x,y)=>{
   const a={clientX:240,clientY:120,identifier:1},b={...a,clientX:240+x,clientY:120+y};
   events.touchstart({target:$('catalog'),touches:[a]});events.touchmove({touches:[b]});
   events.touchend({touches:[],changedTouches:[b]});
 };
 gesture(5,45);gesture(130,92);gesture(0,-95);c.window.scrollY=25;gesture(0,100);c.window.scrollY=0;
 h.state.locked=true;gesture(0,100);h.state.locked=false;assert.equal(calls,0);
 gesture(1,95);assert.equal(calls,1);assert.equal($('reconnectBar').hidden,true);assert.equal($('pullHint').hidden,true);
});
test('1.8 · erneutes Lesen mit vorhandener Ordnerberechtigung, nur ausgewählte Mediathek',async()=>{
 const {h,c,$}=await boot(fakeDB(),packaged);
 const make=name=>({name,files:['Eins.mp4'],async *values(){
   for(const n of this.files)yield {name:n,kind:'file',getFile:async()=>movie(name+'/'+n)};
 }});
 const a=make('A'),b=make('B');
 for(const dir of [a,b]){c.window.showDirectoryPicker=async()=>dir;await $('chooseFolder').onclick();}
 a.files.push('Zwei.mp4');b.files.push('Drei.mp4');h.selectRoot('A');await $('refreshButton').onclick();
 assert.deepEqual(titles($),['Eins','Zwei']);assert.equal(h.state.items.length,3);
 h.selectRoot(null);await $('refreshButton').onclick();assert.equal(h.state.items.length,4);
});
test('1.8 · statische Fokusziele, klebende Filter und Toolbar',()=>{
 for(const id of ['settings','add','manage','remove','info','source']){
  const markup=release.split('<dialog id="'+id+'Dialog"')[1].split('</dialog>')[0];
  assert.match(markup,/<h2 [^>]*autofocus/);assert.doesNotMatch(markup,/<button[^>]*autofocus/);
 }
 const css=read('../dist/app.css');assert.match(css,/\.section-top\{position:sticky;top:var\(--bar-height\)/);
 assert.match(css,/\.chips\{[^}]*overflow-x:auto/);assert.match(css,/\.topbar\{[^}]*position:sticky/);
});
test('1.9.1 · gemischte Berechtigungen lesen gültige Ordner und bieten erneute Auswahl per Tipp an',async()=>{
 const {h,c,$,pick}=await boot(fakeDB(),packaged);
 const a={name:'A',files:['Eins.mp4'],async *values(){
   for(const name of this.files)yield {name,kind:'file',getFile:async()=>movie('A/'+name)};
 }};
 c.window.showDirectoryPicker=async()=>a;await $('chooseFolder').onclick();
 delete c.window.showDirectoryPicker;
 await pick([movie('B/Eins.mp4')]);a.files.push('Zwei.mp4');
 await $('refreshButton').onclick();assert.equal(h.state.items.length,3);
 assert.equal($('reconnectBar').hidden,true);assert.equal($('refreshChoice').hidden,false);
 $('refreshInput').webkitdirectory=true;let count=0;$('refreshInput').click=()=>count++;
 await $('refreshChoice').onclick();assert.equal(count,1);
});
test('iPad · negative Browser-Vorabprüfung ohne Prototyp-Methoden, binäre Registrierung und signierte Entsperrung',async()=>{
 const {$,c,mode,enable,h,hide,show}=await authSetup(false);
 c.navigator.platform='MacIntel';c.navigator.maxTouchPoints=5;
 delete c.window.AuthenticatorAttestationResponse;
 $('settingsButton').click();await tick();assert.equal($('deviceToggle').disabled,false);
 mode('legacy');await enable();mode('cancel');hide();show();await tick();
 mode('ok');await $('deviceUnlock').onclick();assert.equal(h.state.locked,false);
});
test('iPad · fehlende WebAuthn-API und eingebettete Ansicht bleiben gesperrt',async()=>{
 const {$,c}=await authSetup();c.navigator.userAgent='iPad';
 c.window.top={};$('settingsButton').click();await tick();
 assert.equal($('deviceToggle').disabled,true);
 delete c.window.top;delete c.navigator.credentials;
 $('settingsButton').click();await tick();assert.equal($('deviceToggle').disabled,true);
});
test('PIN mit führender Null: automatisch genau bei voller Länge, Fehlversuch und erneute Eingabe',async()=>{
 const {$,h,hide,show}=await authSetup();hide();show();
 const input=$('unlockPin'),form=$('unlockForm');let count=0,promise;
 form.requestSubmit=()=>{count++;promise=form.events.submit(submitEvent);};
 const enter=v=>{input.value=v;input.events.input({});};
 enter('0');enter('04');enter('042');assert.equal(count,0);
 enter('0425');await promise;assert.equal(h.state.locked,true);assert.equal(input.value,'');
 enter('0426');await promise;assert.equal(count,2);assert.equal(h.state.locked,false);
});
test('PIN vor 1.9 · Länge erst nach erfolgreichem manuellen Entsperren speichern',async()=>{
 const {$,c,hide,show}=await authSetup();
 const key='mediathek.pin',cfg=JSON.parse(c.localStorage.getItem(key));delete cfg.digits;
 c.localStorage.setItem(key,JSON.stringify(cfg));hide();show();
 const input=$('unlockPin'),form=$('unlockForm');let count=0;
 form.requestSubmit=()=>count++;input.value='0426';input.events.input({});assert.equal(count,0);
 await form.events.submit(submitEvent);assert.equal(JSON.parse(c.localStorage.getItem(key)).digits,4);
 hide();show();input.value='0426';input.events.input({});assert.equal(count,1);
});
test('PIN · 6 und 8 Stellen sowie Bestätigung für die Einrichtung der Geräteanmeldung',async()=>{
 for(const value of ['045623','00345678']){
  const {$,c,hide,show,h}=await authSetup();c.localStorage.removeItem('mediathek.pin');
  $('settingsButton').click();const form=$('pinState').children[0];let promise;
  form.requestSubmit=()=>{promise=form.events.submit(submitEvent);};
  form.children[0].value=form.children[1].value=value;form.children[1].events.input({});await promise;
  assert.equal(JSON.parse(c.localStorage.getItem('mediathek.pin')).digits,value.length);
  $('deviceToggle').click();const dev=$('deviceForm');dev.requestSubmit=()=>{promise=dev.events.submit(submitEvent);};
  $('devicePin').value=value;$('devicePin').events.input({});await promise;
  assert.equal($('devicePin').hidden,true);$('deviceCancel').click();hide();show();
  const unlock=$('unlockForm');unlock.requestSubmit=()=>{promise=unlock.events.submit(submitEvent);};
  $('unlockPin').value=value;$('unlockPin').events.input({});await promise;assert.equal(h.state.locked,false);
 }
});
test('10.000 Filme · durchgängige Liste mit begrenzten aktiven Kacheln beim Scrollen',async()=>{
 const {h,$,c,pick}=await boot(fakeDB(),packaged);
 const films=Array.from({length:10000},(_,i)=>movie('Videos/Film '+(i+1)+'.mp4'));
 await pick(films);h.openFolder('Videos');const start=performance.now();$('viewButton').click();
 const firstRender=performance.now()-start;
 const observer=vm.runInContext('slotObserver',c);
 const positions=[...observer.targets];assert.equal(positions.length,10000);assert.equal(h.state.cards.size,24);
 const begin=performance.now();
 for(let i=24;i<positions.length;i+=24){
   observer.emit(positions.slice(i-24,i).map(target=>({target,isIntersecting:false})));
   observer.emit(positions.slice(i,i+24).map(target=>({target,isIntersecting:true})));
   assert.ok(h.state.cards.size<=24);
 }
 const travel=performance.now()-begin;
 assert.equal(titles($).at(-1),'Film 10000');
 assert.equal($('catalog').children.length,1);
 console.log('DOM double · first list '+firstRender.toFixed(1)+' ms · all batches '+travel.toFixed(1)+' ms');
});

test('1.9.1 · Browser ohne Ordnerverweise, ein Hinweis je Ansicht, kein Badge, Wiederverbinden und Einzeldateien',async()=>{
 const db=fakeDB(),a=await boot(db,packaged);
 await a.pick([movie('A/01/eins.mp4'),movie('A/02/zwei.mp4')]);await a.pickOne(single());await a.flush();
 const {$,h,refresh,choose}=await boot(db,packaged);
 assert.equal($('autoReconnect')['aria-checked'],'true');assert.match($('autoHint').textContent,/keinen dauerhaften/);
 assert.equal($('reconnectBar').hidden,false);assert.equal($('reconnectFolder').textContent,'Mediathek verbinden');
 assert.equal($('selectionHint').hidden,true);assert.doesNotMatch(packaged,/access-badge/);
 assert.equal((release.match(/id="reconnectBar"/g)||[]).length,1);
 let n=0;$('refreshInput').webkitdirectory=true;$('refreshInput').click=()=>n++;await $('reconnectFolder').onclick();assert.equal(n,1);
 await refresh([movie('A/01/eins.mp4'),movie('A/02/zwei.mp4')]);await choose(0);
 assert.equal(h.state.items.filter(i=>i.file).length,2);
 assert.equal($('reconnectFolder').textContent,'Videos verbinden');
 $('filesInput').click=()=>n++;$('reconnectFolder').click();assert.equal(n,2);
 h.selectRoot('A');assert.equal($('reconnectBar').hidden,true);
});
async function withFolder(){
 const db=fakeDB(),a=await boot(db,packaged);
 let count=0,permit='granted',reads=0,matched=0;
 const dir={kind:'directory',name:'A',async queryPermission(opt){assert.equal(opt.mode,'read');count++;return permit;},
 async getDirectoryHandle(name){assert.equal(name,'Unterordner');matched++;return this;},
 async getFileHandle(name){reads++;return {getFile:async()=>movie('A/Unterordner/'+name,name==='anders.mp4'?123:3)};}};
 await a.pick([movie('A/Unterordner/eins.mp4'),movie('A/Unterordner/zwei.mp4'),movie('A/Unterordner/anders.mp4')]);await a.flush();
 const id=a.h.state.items[0].sourceId;db.data.set('directory:'+id,{key:'directory:'+id,sourceId:id,handle:dir});
 return {db,dir,id,stats:()=>[count,reads,matched],set:v=>permit=v};
}
test('1.9.1 · erlaubte Verweise nach Neustart, Unterordner einmal geöffnet, geänderte Datei bleibt getrennt',async()=>{
 const {db,stats}=await withFolder(),a=await boot(db,packaged);
 await tick();assert.deepEqual(stats(),[1,3,1]);assert.equal(a.h.state.items.filter(i=>i.file).length,2);
 assert.equal(a.h.state.items.find(i=>i.fileName==='anders.mp4').file,null);
 assert.equal(a.$('reconnectBar').hidden,false);assert.equal(a.$('reconnectFolder').hidden,false);
 a.$('autoReconnect').click();await a.flush();
 assert.equal(a.c.localStorage.getItem('mediathek.autoReconnect'),'off');assert.equal(db.data.size,3);
 assert.ok([...db.data.values()].every(row=>!row.file && !row.handle));
});
test('1.9.1 · Erstzugriff nach PIN, bei Widerruf bzw. Rückfrage keine Leseversuche',async()=>{
 for(const mode of ['denied','prompt','granted']){
   const {db,stats,set}=await withFolder();set(mode);
   const env=await boot(db,"localStorage.setItem('mediathek.pin',JSON.stringify({version:1,salt:[0],hash:[1]}));\n"+packaged);
   assert.equal(env.h.state.locked,true);assert.deepEqual(stats(),[0,0,0]);
   vm.runInContext('unlockApp()',env.c);await tick();
   assert.deepEqual(stats(),mode==='granted'?[1,3,1]:[1,0,0]);assert.equal(env.h.state.items.length,3);
 }
});
test('1.9.1 · gespeicherte Einstellung aus unterbindet auch bei vorhandenem Verweis jeden Zugriff',async()=>{
 const {db,stats}=await withFolder();
 const a=await boot(db,"localStorage.setItem('mediathek.autoReconnect','off');\n"+packaged);
 assert.equal(a.$('autoReconnect')['aria-checked'],'false');assert.deepEqual(stats(),[0,0,0]);
 assert.ok(a.h.state.items.every(i=>!i.file));assert.equal(a.$('reconnectBar').hidden,false);
});
test('1.9.1 · Verweis beim Import getrennt gespeichert und beim Entfernen gelöscht',async()=>{
 const a=await boot(fakeDB(),packaged),{$,c,db,h}=a;
 class Directory{
   constructor(){this.kind='directory';this.name='Urlaub';}
   async queryPermission(){return 'granted';}
   async *values(){yield {kind:'file',name:'A.mp4',getFile:async()=>movie()};}
 }
 c.window.showDirectoryPicker=async()=>new Directory();await $('chooseFolder').onclick();await a.flush();
 const id=h.state.items[0].sourceId;assert.deepEqual(db.data.get('directory:'+id).handle,{kind:'directory',name:'Urlaub'});
 $('removeDialog').open=true;await vm.runInContext("removeAssignment({root:'Urlaub',path:'Urlaub'})",c);await a.flush();assert.equal(db.data.size,0);
});
test('1.9.1 · kompakte PIN-Höhe, verschobene Tastatur und aktives Feld im Dialog',async()=>{
 const {c,$}=await boot(fakeDB(),packaged),doc=c.document,vars={};
 doc.documentElement.style={setProperty:(name,value)=>vars[name]=value};
 const panel=$('settingsDialog');panel.scrollTop=0;panel.getBoundingClientRect=()=>({top:100,bottom:350});
 doc.activeElement={matches:()=>true,closest:()=>panel,getBoundingClientRect:()=>({top:322,bottom:370})};
 c.window.visualViewport={offsetLeft:0,offsetTop:96,width:820,height:260};
 vm.runInContext('fitPinViewport()',c);assert.equal(vars['--pin-height'],'260px');assert.equal(vars['--pin-top'],'96px');
 assert.equal(doc.documentElement.dataset.pinLayout,'small');assert.equal(panel.scrollTop,32);
 for(const [height,layout] of [[420,'compact'],[890,'full']]){
   c.window.visualViewport.height=height;vm.runInContext('fitPinViewport()',c);assert.equal(doc.documentElement.dataset.pinLayout,layout);
 }
});
test('1.9.1 · Fokus auf neutraler Fläche, keine automatische Vorauswahl von Aktionen',async()=>{
 const {$}=await boot(fakeDB(),packaged);
 $('sortButton').click();assert.equal($('sortMenu').focused,true);assert.ok(!$('sortName').focused);
 $('sortReverse').click();assert.ok(!$('sortButton').focused);
 for(const section of release.matchAll(/<dialog [\s\S]*?<\/dialog>/g)){
   assert.match(section[0],/<(?:input|h2|div) [^>]*autofocus/);assert.doesNotMatch(section[0],/<button [^>]*autofocus/);
 }
});

test('QA-004 / 005 · fünf Sprachen, Tooltip und Name, keine Übersetzung echter Ordner',async()=>{
 for(const lang of ['en','de','it','fr','es']){
   const {c,$,pickOne,pick}=await boot(fakeDB(),packaged,lang);
   assert.doesNotMatch(vm.runInContext("tr('browserReady')",c),/Safari/);
   await pickOne(single());const auto=$('chips').children[2];
   assert.equal(auto.title,auto.textContent);assert.equal(auto['aria-label'],vm.runInContext("tr('openFolder',displayFolder('Dateiauswahl 1'))",c));
   if(lang==='en')assert.equal(auto['aria-label'],'Open folder Selected files 1');
   await pick([movie('Dateiauswahl 2/Dateiauswahl 3/m.mp4')]);
   const physical=$('chips').children.find(e=>e.title==='Dateiauswahl 2/Dateiauswahl 3');
   assert.equal(physical.textContent,'Dateiauswahl 3');
   assert.equal(physical['aria-label'],vm.runInContext("tr('openFolder','Dateiauswahl 2/Dateiauswahl 3')",c));
 }
});
test('UX191-02 · Verwaltung aus Einstellungen, Ausschluss rückgängig und bestätigtes Entfernen',async()=>{
 const {$,h,pick,refresh,choose,flush,db}=await boot(fakeDB(),packaged);
 const files=[movie('A/1.mp4'),movie('A/B/2.mp4')];await pick(files);
 askRemove($,'A/B');await $('removeSource').onclick();
 $('settingsButton').click();$('manageSettings').click();
 assert.ok(!$('settingsDialog').open && $('manageDialog').open);
 await $('excludedList').children[1].children[1].onclick();$('manageDialog').close();
 await refresh(files);await choose(0);assert.equal(h.state.items.length,2);
 $('settingsButton').click();$('manageSettings').click();$('clearLibrary').click();
 assert.equal($('removeDialog').open,true);$('keepSource').click();assert.equal(h.state.items.length,2);
 $('clearLibrary').click();await $('removeSource').onclick();await flush();
 assert.equal(db.data.size,0);assert.equal(h.state.items.length,0);assert.ok(!$('manageDialog').open);
 const settings=release.split('<dialog id="settingsDialog"')[1].split('</dialog>')[0];
 assert.equal((settings.match(/<h3/g)||[]).length,8);
 assert.match(settings,/id="demoHelp".*id="demoSettings"/);
 assert.equal((settings.match(new RegExp(JSON.parse(read('../dist/version.json')).version.replaceAll('.', '[.]'),'g'))||[]).length,1);assert.ok(!settings.includes('clearLibrary'));
});
test('UX191-03 · erneutes Verbinden behält fehlende Einträge, überspringt fremde und geänderte, je Ansicht ein Hinweis',async()=>{
 const db=fakeDB(),old=await boot(db,packaged);
 await old.pick([movie('A/X/1.mp4'),movie('A/Y/2.mp4'),movie('A/Z/3.mp4'),movie('B/b.mp4')]);await old.flush();
 const {$,h,choose}=await boot(db,packaged);
 assert.equal($('reconnectTitle').textContent,'Mediathek nicht verbunden');
 const input=$('refreshInput');input.webkitdirectory=true;
 const connect=files=>{$('reconnectFolder').click();input.files=files;input.events.change({target:input});};
 connect([movie('A/X/1.mp4')]);$('sourceCancel').click();assert.ok(h.state.items.every(i=>!i.file));
 connect([movie('A/X/1.mp4'),movie('A/Y/2.mp4',35),movie('A/neu.mp4')]);await choose(0);
 assert.equal(h.state.items.length,4);assert.equal(h.state.items.filter(i=>i.file).length,1);
 assert.equal($('reconnectTitle').textContent,'Einige Videos sind nicht verbunden');
 assert.equal(h.state.currentVideo,null);h.openFolder('A/X');assert.ok($('reconnectBar').hidden);h.goBack();
 connect([movie('A/Y/2.mp4'),movie('A/Z/3.mp4')]);await choose(0);
 assert.equal($('reconnectTitle').textContent,'Einige Ordner sind nicht verbunden');
 h.selectRoot('A');assert.equal($('reconnectBar').hidden,true);
});
test('UX191-03 · Einzeldatei gezielt verbinden, ohne Duplikate oder automatische Wiedergabe',async()=>{
 const db=fakeDB(),old=await boot(db,packaged);
 await old.pickOne(single());await old.pickOne(single('B.mov'));await old.flush();
 const {$,h,choose}=await boot(db,packaged);const input=$('filesInput');
 h.openPlayer(h.state.items[0]);input.files=[single(),single('other.mov')];input.events.change({target:input});
 assert.equal($('sourceOptions').children.length,1);await choose(0);
 assert.equal(h.state.items.length,2);assert.equal(h.state.currentVideo,null);
 assert.equal($('reconnectTitle').textContent,'Einige Videos sind nicht verbunden');
});
test('UX191-05 · Geräteanmeldung ohne Autofokus im PIN-Feld, PIN-only fokussiert Eingabe',async()=>{
 const a=await authSetup();await a.enable();a.mode('cancel');a.hide();a.show();await tick();
 assert.ok(!a.$('deviceUnlock').hidden);assert.ok(!a.$('deviceUnlock').focused);assert.ok(!a.$('unlockPin').focused);
 const b=await authSetup();b.hide();b.show();assert.equal(b.$('unlockPin').focused,true);
 assert.match(release,/<h2 id="lockTitle"[^>]*autofocus/);assert.doesNotMatch(release,/<input id="unlockPin"[^>]*autofocus/);
});
test('UX191-06 · Ordnerquelle auch außerhalb von iPadOS ohne Dateien-Aktion',async()=>{
 const {$,h,pick,c}=await boot(fakeDB(),packaged);await pick([movie()]);
 vm.runInContext('showActions(state.items[0])',c);assert.equal($('actionJump').hidden,false);
 assert.doesNotMatch(release,/actionFiles|filesReason|filesJump/);
});

// Exercise the actual shipped assets with controlled network/cache failures.
const enabledHTML=read('../demo-on.html');
const enabledWeb=packaged.replace('const DEMO_ENABLED = false;', 'const DEMO_ENABLED = true;');
async function demoEnv(lang='de'){
 const env=await boot(fakeDB(),enabledWeb,lang),{c,$}=env;
 const requests=[],cache=new Map(),mode={offline:false,bad:false};
 const loader=read('../dist/offline.js').split('// Demo media are optional.')[1];
 const ctx={window:c.window,crypto:webcrypto,Response,File,URL,location:{href:'https://test.invalid/reelattic/index.html?private'},
  caches:{open:async()=>({match:async k=>cache.get(k)?.clone(),put:async(k,r)=>cache.set(k,r)})},
  fetch:async(url,options)=>{
   assert.match(url,/^https:\/\/test\.invalid\/reelattic\/demo-0[1-9]\.mp4$/);
   assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert.ok(!options.body);
   requests.push(url);
   if(mode.offline)throw Error('offline');
   return new Response(mode.bad?'oops':readFileSync(new URL('../dist/'+url.split('/').pop(),import.meta.url)));
  }};
 vm.runInNewContext(loader.slice(loader.indexOf('(()=>')),ctx);
 c.window.scrollTo=({top})=>c.window.scrollY=top;
 const start=()=> $('demoStart').onclick(),next=()=>$('demoNext').onclick(),exit=()=>$('leaveDemo').click();
 return {...env,cache,requests,mode,start,next,exit};
}
test('Demo · Erststart, echte Clipdaten, vier Sortierungen, Demo-Suche, Langdruck und bewusster Abschluss',async()=>{
 const {h,$,db,c,next,exit,start,requests,cache,flush}=await demoEnv();
 const s=h.state;
 let picks=0;$('folderInput').onclick=()=>{assert.equal(s.demo,null);picks++};
 assert.equal(s.demo,null);assert.equal(requests.length,0);
 await start();
 assert.equal(s.demo.phase,'ready');assert.equal(requests.length,9);assert.equal(cache.size,9);
 assert.equal(s.items.length,9);assert.ok(s.items.every(i=>i.file instanceof File && i.demo));
 assert.deepEqual(Array.from(new Set(s.items.map(x=>x.root))),['Namibia','Natur','Südtirol']);
 assert.equal($('libraryLabel').textContent,'Demo-Mediathek');assert.ok($('demoPrev').hidden);
 h.openFolder('Natur');assert.equal(titles($).length,3);next();assert.equal(s.folder,null);
 h.openFolder('Namibia');
 for(const [id,names] of Object.entries({sortName:['Deadvlei','Etosha','Sossusvlei'],sortReverse:['Sossusvlei','Etosha','Deadvlei'],sortDate:['Deadvlei','Sossusvlei','Etosha'],sortOld:['Etosha','Sossusvlei','Deadvlei']})){
   $(id).click();assert.deepEqual(titles($),names);
 }
 $('viewButton').click();assert.equal(s.view,'list');$('searchInput').events.input({target:{value:'deadvlei'}});h.render();
 assert.deepEqual(titles($),['Deadvlei']);next();assert.equal(s.demo.step,3);
 const img=s.cards.get(s.items[0].id)[0].image;
 const timers=c.setTimeout;c.setTimeout=(f,n)=>{if(n===550)f();return 0;};
 img.events.pointerdown({button:0,clientX:0,clientY:0});c.setTimeout=timers;
 assert.ok(vm.runInContext('!!inlinePreview',c));img.events.pointerup();img.click();
 assert.ok(!vm.runInContext('inlinePreview',c));assert.equal(s.currentVideo,null);
 next();assert.equal(s.demo.step,4);
 h.openPlayer(s.items[0]);assert.equal($('cinema').dataset.native,'false');next();
 assert.equal(s.demo.step,5);assert.equal(s.currentVideo,null);assert.equal(s.folder,null);assert.equal(s.query,'');
 $('demoPrev').click();assert.equal(s.demo.step,4);next();assert.equal(picks,0);
 next();assert.equal(picks,1);assert.equal(s.items.length,0);assert.ok(!$('emptyState').hidden);
 await flush();assert.equal(db.data.size,0);
 await start();assert.equal(s.demo.step,1);exit();assert.equal(picks,1);
});
test('Demo · Einstellungen, Originale, Katalog, PIN, Verlauf, Suchfeld, Wiedergabe und Scrollposition bleiben getrennt',async()=>{
 const env=await demoEnv(),{h,$,db,c,exit,pick,flush}=env;
 const s=h.state;
 await pick([movie('Natur/A.mp4')]);const first=s.items[0];
 playAt(env,first,36);h.selectRoot(first.root);h.openFolder('Natur');$('sortOld').click();$('viewButton').click();
 $('searchInput').events.input({target:{value:'A'}});h.render();
 $('useNative').click();c.window.scrollY=392;$('chips').scrollLeft=39;
 await flush();const backup=structuredClone([...db.data]),history=s.history,items=s.items;
 $('settingsButton').click();await $('demoSettings').onclick();
 assert.ok(!$('settingsDialog').open);assert.equal(s.view,'grid');assert.equal(s.sort,'name');assert.equal(s.history.length,0);
 let picks=0;c.window.showDirectoryPicker=()=>{picks++;};
 for(const id of ['refreshButton','addButton','settingsButton'])$(id).click();
 assert.equal(picks,0);assert.ok(!$('settingsDialog').open && !$('addDialog').open);
 h.selectRoot(s.items[0].root);h.selectRoot(null);
 assert.equal(c.localStorage.getItem('mediathek.lastSource'),first.sourceId);
 h.openFolder('Natur');$('sortReverse').click();$('viewButton').click();$('viewButton').click();
 await pick([movie('Unwanted/A.mp4')]);assert.equal(s.items.length,9);
 h.openPlayer(s.items[0]);assert.equal($('cinema').dataset.native,'false');
 const player=$('player');Object.assign(player,{duration:12,readyState:2,videoWidth:640,videoHeight:360,paused:false,ended:false});player.events.loadedmetadata();player.currentTime=5;
 exit();await flush();
 assert.deepEqual([...db.data],backup);assert.equal(s.items,items);assert.equal(s.history,history);
 assert.equal(s.folder,'Natur');assert.equal(s.query,'A');assert.equal($('searchInput').value,'A');assert.equal(s.view,'list');assert.equal(s.sort,'old');
 assert.equal(c.window.scrollY,392);assert.equal($('chips').scrollLeft,39);assert.equal(first.position,36);
 assert.equal(c.localStorage.getItem('mediathek.view'),'list');assert.equal(c.localStorage.getItem('mediathek.sort'),'old');
 h.openPlayer(first);assert.equal($('cinema').dataset.native,'true');h.closePlayer();
 const fresh=await boot(db,packaged);assert.equal(fresh.h.state.items.length,1);assert.equal(fresh.h.state.demo,null);
});
test('Demo · fehlende Assets, Wiederholung, defekte Daten, Offline-Cache und gezieltes Nachladen',async()=>{
 const {h,$,cache,mode,requests,start,next,exit}=await demoEnv();
 mode.offline=true;await start();assert.equal(h.state.demo.phase,'error');assert.equal($('demoNext').textContent,'Erneut versuchen');
 mode.offline=false;mode.bad=true;await next();assert.equal(h.state.demo.phase,'error');assert.equal(cache.size,0);
 mode.bad=false;await next();assert.equal(h.state.demo.phase,'ready');exit();
 mode.offline=true;requests.length=0;await start();assert.equal(h.state.demo.phase,'ready');assert.equal(requests.length,0);exit();
 cache.set([...cache.keys()][0],new Response('wrong'));mode.offline=false;
 await start();assert.equal(requests.length,1);exit();
});
test('Demo · Sperre hat Vorrang, auch bei verspäteter Antwort',async()=>{
 const {h,c,events,$,start,exit}=await demoEnv();
 const pin=JSON.stringify({version:1,salt:[1],hash:[2],digits:4});c.localStorage.setItem('mediathek.pin',pin);
 await start();h.openPlayer(h.state.items[0]);c.document.visibilityState='hidden';events.visibilitychange();
 assert.ok(h.state.locked && $('lockDialog').open && $('coach').hidden);assert.equal(h.state.currentVideo,null);
 assert.equal(h.state.demo,null);await start();exit();assert.ok(h.state.locked);
 assert.equal(c.localStorage.getItem('mediathek.pin'),pin);
 const x=await demoEnv();let resolve;
 x.c.window.loadDemoMovies=()=>new Promise(r=>resolve=r);
 const task=x.start();x.exit();resolve([{name:'late'}]);await task;
 assert.equal(x.h.state.items.length,0);assert.equal(x.h.state.demo,null);
});
test('Demo · Texte, bewusste Schritte, Abbruch in jeder Phase in allen Sprachen',async()=>{
 for(const lang of ['en','de','it','fr','es']){
  const {start,$,next,h,exit}=await demoEnv(lang);
  for(let n=1;n<=5;n++){
   await start();
   for(let i=1;i<n;i++)next();
   assert.match($('coachStep').textContent,new RegExp(n+'.*5'));assert.ok($('coachTitle').textContent && $('coachText').textContent);
   exit();assert.ok($('coach').hidden);assert.equal(h.state.demo,null);
  }
 }
});
async function singleDemo(){
 const env=await boot(fakeDB(),enabledHTML.split('<script>')[1].split('</script>')[0]),{c,$}=env;
 const slots=Array.from(enabledHTML.matchAll(/<template id="(sample-demo-\d\d\.mp4)">([^<]+)<\/template>/g));
 assert.equal(slots.length,9);
 let decoded=0;
 c.atob=s=>{decoded++;return atob(s)};c.File=File;
 for(const [,key,value] of slots)$(key).content={textContent:value};
 return {...env,count:()=>decoded};
}
test('Lokale Demo · eingebettete Originalclips, beide Einstiege und Ausgangskatalog ohne Netzwerk',async()=>{
 const env=await singleDemo(),{h,$,db,pick,count,flush}=env;
 assert.equal(count(),0);assert.equal($('demoStart').hidden,false);assert.equal($('demoHelp').hidden,false);
 assert.doesNotMatch(standalone,/id="(?:updateCheck|updateApply|offlinePanel)"/);
 await $('demoStart').onclick();
 assert.equal(h.state.demo.phase,'ready');assert.equal(count(),9);
 for(const i of h.state.items)assert.deepEqual(Buffer.from(await i.file.arrayBuffer()),readFileSync(new URL('../dist/'+i.id,import.meta.url)));
 for(let step=1;step<4;step++)$('demoNext').click();
 assert.equal(h.state.demo.step,4);
 playAt(env,h.state.items[0],5);
 $('demoNext').click();assert.equal(h.state.demo.step,5);
 $('leaveDemo').click();await flush();assert.equal(db.data.size,0);
 await pick([movie('Originale/Deadvlei.mp4')]);await flush();const backup=structuredClone([...db.data]);
 $('settingsButton').click();await $('demoSettings').onclick();
 assert.equal(h.state.items.length,9);assert.equal(h.state.items[0].position,0);
 $('leaveDemo').click();await flush();assert.deepEqual([...db.data],backup);
 assert.equal(h.state.items[0].root,'Originale');
});
test('Lokale Demo · Abbruch und fehlender Clip erlauben Rückkehr zur App',async()=>{
 const {h,$,count}=await singleDemo();
 const start=$('demoStart').onclick();$('leaveDemo').click();await start;
 assert.equal(count(),0);assert.equal(h.state.demo,null);
 $('sample-demo-02.mp4').content.textContent='AA==';await $('demoStart').onclick();
 assert.equal(h.state.demo.phase,'error');assert.equal(h.state.items.length,0);
 assert.match($('coachText').textContent,/HTML/);$('leaveDemo').click();assert.equal(h.state.demo,null);
});
for(const [version,js] of [['HTML',source],['Web',packaged]]){
 test('Privacy · '+version+' · disclosure while locked does not unlock or allow deletion',async()=>{
  const {h,$,c,events}=await boot(fakeDB(),js);
  $('welcomePrivacy').click();assert.ok($('legalDialog').open);$('legalDialog').close();
  const pin=JSON.stringify({version:1,salt:[1],hash:[2],digits:4});c.localStorage.setItem('mediathek.pin',pin);
  c.document.visibilityState='hidden';events.visibilitychange();c.document.visibilityState='visible';
  $('unlockPin').value='12';$('lockPrivacy').click();
  assert.ok($('lockDialog').open && $('legalDialog').open && h.state.locked);
  assert.equal($('unlockPin').value,'');
  for(const name of ['privacy','notice','licence','privacy']){
   $(name+'Tab').click();
   for(const p of ['notice','privacy','licence'])assert.equal($(p+'Page').hidden,p!==name);
  }
  $('legalDialog').close();$('resetOpen').click();await $('resetConfirm').onclick();
  assert.ok(!$('resetDialog').open && $('lockDialog').open && h.state.locked);
  assert.equal(c.localStorage.getItem('mediathek.pin'),pin);
 });
 for(const blocked of [true,false])test('Privacy · '+version+' · cancel, then '+(blocked?'blocked deletion retains PIN':'confirmed scoped deletion'),async()=>{
  const {h,$,c,db,pick,flush}=await boot(fakeDB(),js);
  const scope='https://test.invalid/reelattic/';
  const foreign=scope+'other/page.js',cacheName='mediathek-ipad-shell-180';
  const entries=new Set([scope+'.installed-shell',scope+'app.js',foreign,'https://test.invalid/other/index.html']);
  const names=new Set([cacheName,'reelattic-bundle:'+scope+'1.10.1','reelattic-demo-v1:'+scope,'other-cache','reelattic-bundle:'+scope+'other/1.10.1']);
  let unregistered=0,deleted='';
  c.sessionStorage=c.window.sessionStorage=c.localStorage;
  if(js===packaged){
    $('resetDialog').dataset.web='yes';c.location={href:scope};c.URL=URL;c.window.reelDemoWrites=new Set();
    c.caches=c.window.caches={keys:()=>Array.from(names),delete:k=>names.delete(k),open:()=>({keys:()=>Array.from(entries,url=>({url})),delete:req=>entries.delete(req.url)})};
    c.navigator.serviceWorker={getRegistration:async()=>({scope,active:{scriptURL:scope+'sw.js'},unregister:async()=>++unregistered})};
    const sw=read('../dist/offline.js');vm.runInContext(sw.slice(sw.indexOf('window.eraseOfflineData=')),c);
  }
  const original=Object.freeze(movie());await pick([original]);await flush();assert.equal(db.data.size,1);
  const data=c.localStorage;
  const keys=['theme','view','size','sort','playerMode','autoReconnect','folderLinks','lastSource','pinDelay','pinFailures','pin'].map(n=>'mediathek.'+n);
  keys.push('mediathek.ready.180');
  if(js===packaged)keys.push('reelattic.available:'+scope);
  for(const k of [...keys,'foreign'])data.setItem(k,'value');
  data.setItem('mediathek.pin',JSON.stringify({version:1,salt:[1],hash:[2],digits:4}));
  db.deleteDatabase=name=>{deleted=name;const req={};queueMicrotask(()=>{if(blocked)req.onblocked();else{db.data.clear();req.onsuccess();}});return req;};
  $('settingsButton').click();
  for(const key of ['Notice','Privacy','Licence']){$('open'+key).click();assert.ok($('legalDialog').open);$('legalDialog').close();}
  $('resetOpen').click();assert.ok($('resetDialog').open);$('resetCancel').click();await $('resetConfirm').onclick();
  assert.equal(deleted,'');assert.equal(db.data.size,1);assert.equal(h.state.items[0].file,original);
  $('resetOpen').click();void h.persistence.save(h.state.items[0]);await $('resetConfirm').onclick();
  assert.equal(deleted,'mediathek-lokal-katalog-v1');
  assert.equal(data.getItem('foreign'),'value');assert.equal($('resetRestart').hidden,false);
  if(blocked){
   assert.match($('resetStatus').textContent,/unvollständig/);assert.ok(data.getItem('mediathek.pin'));assert.equal(db.data.size,1);assert.equal(unregistered,0);return;
  }
  assert.match($('resetStatus').textContent,/Daten gelöscht/);assert.equal(db.data.size,0);
  for(const key of keys)assert.equal(data.getItem(key),null,key);
  assert.equal(h.state.items.length,0);assert.equal(original.name,'A.mp4');
  if(js===packaged){
   assert.equal(unregistered,1);assert.deepEqual([...entries],[foreign,'https://test.invalid/other/index.html']);
   assert.deepEqual([...names],[cacheName,'other-cache','reelattic-bundle:'+scope+'other/1.10.1']);
  }
  const fresh=await boot(db,js);assert.equal(fresh.h.state.items.length,0);assert.ok(!fresh.h.state.locked);
 });
}
for(const [v,script] of [['Web',packaged],['HTML',source]]){
 test('1.12 RA-009 · '+v+' · direkte Wechsel, gleiche Blattnamen, Verlauf, Suche und Ansichtswechsel',async()=>{
   const {h,$,pick,c}=await boot(fakeDB(),script);
   await pick([movie('A/Ort/Clip.mp4'),movie('B/Ort/Film.mp4'),movie('A/Z/Test.mp4')]);
   const line=$('chips'),buttons=[...line.children];
   assert.deepEqual(buttons.map(b=>b.textContent),['Alle','Favoriten','A','Ort','Z','B','Ort']);
   assert.notEqual(buttons[3]['aria-label'],buttons[6]['aria-label']);
   for(const i of [3,4,6,0]){
     buttons[i].click();
     assert.equal(buttons[i]['aria-current'],'location');
     assert.equal(line.children.filter(b=>b['aria-current']==='location').length,1);
     assert.ok(buttons.every((b,j)=>b===line.children[j]));
   }
   h.goBack();assert.equal(h.state.folder,'B/Ort');$('viewButton').click();
   $('searchInput').events.input({target:{value:'Film'}});h.render();
   assert.equal(h.state.cards.size,1);assert.equal(line.children.length,7);
   h.openPlayer(h.state.items.find(i=>i.root==='B'));assert.equal(c.document.documentElement.dataset.player,'active');
   h.closePlayer();assert.ok(!c.document.documentElement.dataset.player);assert.equal(buttons[6]['aria-current'],'location');
 });
 test('1.12 RA-016 · '+v+' · OFF verhindert Start und alle Medienabrufe, auch nach erneutem Start',async()=>{
  for(let n=0;n<2;n++){
   const {$,h,c}=await boot(fakeDB(),script);let calls=0;c.window.loadDemoMovies=async()=>{calls++};
   assert.equal(c.window.reelDemoEnabled,false);
   $('demoStart').click();$('demoSettings').click();vm.runInContext('beginDemo()',c);
   assert.equal(h.state.demo,null);assert.equal(calls,0);
  }
  assert.doesNotMatch(standalone,/<template id="sample-demo-|window.loadDemoMovies=async/);
  for(const id of ['demoHelp','demoStart','demoLabel','demoDock'])assert.ok(release.includes('id="'+id+'" hidden'));
 });
 test('1.12 RA-008/010 · '+v+' · erst abgelehnt, danach erneute Freigabe und vollständige Verbindung',async()=>{
   const {db,dir,stats,set}=await withFolder();set('prompt');
   const {h,c,events,$}=await boot(db,script);await tick();assert.deepEqual(stats(),[1,0,0]);
   assert.ok(!$('reconnectBar').hidden);
   dir.getFileHandle=async name=>({getFile:async()=>movie('A/Unterordner/'+name)});
   set('granted');c.document.visibilityState='visible';events.visibilitychange();await tick();
   assert.ok(h.state.items.every(i=>i.file));assert.ok($('reconnectBar').hidden);
   events.visibilitychange();await tick();assert.equal(stats()[0],2);
 });
}
test('1.12 RA-012 · erfolgreiche automatische Geräteanmeldung genau einmal nach Rückkehr',async()=>{
 const a=await authSetup();await a.enable();
 const get=a.c.navigator.credentials.get;let attempts=0;
 a.c.navigator.credentials.get=async o=>{attempts++;return get(o)};
 a.hide();await tick();assert.equal(attempts,0);a.show();
 for(let i=0;i<80 && a.h.state.locked;i++)await new Promise(r=>setTimeout(r,3));
 assert.equal(a.h.state.locked,false);assert.equal(attempts,1);a.show();await tick();assert.equal(attempts,1);
});
test('1.12 RA-012 · kein automatischer Prompt-Loop, PIN und manuelle Anmeldung bleiben verfügbar',async()=>{
 const a=await authSetup();await a.enable();a.mode('cancel');let attempts=0;
 const get=a.c.navigator.credentials.get;a.c.navigator.credentials.get=async o=>{attempts++;return get(o)};
 a.hide();a.show();await tick();a.show();await tick();assert.equal(attempts,1);
 assert.ok(a.h.state.locked && !a.$('deviceUnlock').disabled);
 a.$('unlockPin').value='0426';await a.$('unlockForm').events.submit(submitEvent);assert.ok(!a.h.state.locked);
});
test('1.12 RA-018 · späte Abbruchereignisse beim Wechsel, echter Medienfehler und Wiederholung',async()=>{
 const {h,$,start,exit}=await demoEnv();
 for(let n=0;n<5;n++){
   await start();h.openPlayer(h.state.items[0]);const p=$('player');
   p.error={code:1};p.events.error();assert.ok($('playerHint').hidden);exit();p.error={code:4};p.events.error();
   assert.ok($('playerHint').hidden && $('retryMovie').hidden);
 }
 await start();const item=h.state.items[0];h.openPlayer(item);const p=$('player');
 p.error={code:4};p.events.error();assert.ok($('playerHint').textContent.includes(item.name));assert.ok(!$('retryMovie').hidden);
 let retries=0;p.load=()=>{retries++;p.error=null};$('retryMovie').click();assert.equal(retries,1);assert.ok($('retryMovie').hidden);
 exit();
});
async function checkFavoriteRecovery(js){
 const {h,$,db,pick,c}=await boot(fakeDB(),js);
 await pick([movie('A/1.mp4'),movie('B/2.mp4')]);
 const [first,other]=h.state.items;
 first.position=31;assert.ok(await h.persistence.save(first));
 c.TextDecoder=TextDecoder;$('backupMain').classList.toggle=()=>{};
 $('settingsButton').click();
 const input=$('backupFile');
 const read=text=>{
  const bytes=new TextEncoder().encode(text);
  input.files=[{size:bytes.length,arrayBuffer:async()=>bytes.buffer}];
  return input.events.change();
 };
 const ref=vm.runInContext('referenceFor(state.items[0])',c);
 const payload=row=>JSON.stringify({format:'ReelAttic.favorites',version:1,favorites:[row]});
 await read(payload({...ref,path:'../1.mp4'}));
 assert.equal($('backupStatus').textContent,vm.runInContext("tr('backupInvalid')",c));
 assert.ok(!$('backupDialog').open);
 await read(payload(ref));assert.ok($('backupDialog').open);
 $('backupCancel').click();assert.ok(!$('backupDialog').open);
 assert.ok(!first.favorite && !db.data.get(first.key).favorite);
 await read(payload(ref));db.abortNextWrite();
 await $('backupMain').onclick();
 assert.equal($('backupFeedback').textContent,vm.runInContext("tr('saveFail')",c));
 assert.ok($('backupDialog').open && !$('backupMain').disabled);
 assert.ok(!first.favorite && !db.data.get(first.key).favorite);
 await $('backupMain').onclick();
 assert.ok(first.favorite && !$('backupDialog').open);
 assert.ok(!other.favorite);assert.equal(db.data.get(first.key).position,31);
 const after=await boot(db,js);
 assert.deepEqual(Array.from(after.h.state.items,i=>!!i.favorite),[true,false]);
 assert.equal(after.h.state.items[0].position,31);
}
for(const [v,script] of [['Web',packaged],['HTML',source]]){
 test('1.13 '+v+' · eight sorts, dates unknown, ties and metadata with search',async()=>{
   const {h,$,pick,c}=await boot(fakeDB(),script);
   await pick([movie('A/A.mp4',2,0),movie('A/B.mp4',2,40),movie('A/C.mp4',2,12),movie('A/D.mp4',2,12)]);
   const [a,b,d,e]=h.state.items;a.duration=12;b.duration=24;d.duration=12;e.duration=NaN;
   a.addedAt=null;b.addedAt=100;d.addedAt=200;e.addedAt=200;e.watchedAt=30;b.watchedAt=5;
   h.state.query='A';
   for(const [id,expected] of Object.entries({Name:'ABCD',Reverse:'DCBA',Old:'CDBA',Date:'BCDA',Recent:'DBAC',Added:'CDBA',Long:'BACD',Short:'ACBD'})){
     $('sort'+id).click();h.render();
     assert.equal(vm.runInContext('state.items.slice().sort(compareVideos).map(i=>i.name).join("")',c),expected);
     assert.equal(Array.from(h.state.cards.keys(),id=>h.state.items.find(i=>i.id===id).name).join(''),expected);
   }
 });
 test('1.13 '+v+' · same names, real folder Favoriten, scopes and back, confirmation, exclusion, restart',async()=>{
   const {h,$,pick,c,flush,db}=await boot(fakeDB(),script);
   const files=['A/Favoriten/1.mp4','A/Ort/1.mp4','B/Ort/1.mp4'].map(x=>movie(x));await pick(files);
   const fav=n=>vm.runInContext('toggleFavorite(state.items['+n+'])',c);
   await fav(0);await fav(2);h.selectRoot('A');h.openFolder('A/Ort');
   const chips=$('chips').children;
   const virtual=chips[1],physical=chips.find(i=>i.title==='A/Favoriten');
   assert.equal(virtual.textContent,physical.textContent);virtual.click();
   assert.equal(h.state.cards.size,1);assert.ok(h.state.cards.has(h.state.items[0].id));
   h.goBack();assert.equal(h.state.folder,'A/Ort');assert.equal(h.state.favorites,false);
   physical.click();assert.equal(h.state.folder,'A/Favoriten');
   askRemove($,'A/Favoriten');$('keepSource').click();$('manageDialog').close();
   assert.equal(h.state.items[0].favorite,true);
   askRemove($,'A/Favoriten');await $('removeSource').onclick();await flush();
   const after=await boot(db,script);
   assert.equal(after.h.state.items.length,2);
   assert.equal(after.h.state.items.find(i=>i.favorite).root,'B');
   askRemove(after.$,'B');await after.$('removeSource').onclick();await after.flush();
   assert.ok(![...db.data.values()].some(i=>i.favorite));
 });
 test('1.13 '+v+' · reconnect, refresh, absent originals, replacement and return',async()=>{
   const {h,$,pick,c,flush,db,refresh,choose}=await boot(fakeDB(),script);
   c.confirm=()=>true;
   const one=()=>movie('A/B/one.mp4',99,12),two=()=>movie('A/two.mp4');
   await pick([one(),two()]);const first=h.state.items[0],added=first.addedAt;
   await vm.runInContext('toggleFavorite(state.items[0])',c);
   await refresh([one(),two()]);await choose(0);await flush();
   assert.equal(first.addedAt,added);assert.equal(first.favorite,true);
   await refresh([two()]);await choose(0);await flush();
   assert.equal(first.unavailable,true);assert.ok(!first.file);assert.ok(first.favorite);
   await refresh([one(),two()]);await choose(0);await flush();assert.ok(first.file);assert.equal(first.addedAt,added);
   await refresh([movie('A/B/one.mp4',92,33),two()]);await choose(0);await flush();
   assert.ok(!first.favorite);assert.equal(h.state.items.filter(i=>i.favorite && i.unavailable).length,1);
   const after=await boot(db,script);
   await after.refresh([one(),two()]);await after.choose(0);await after.flush();
   assert.equal(after.h.state.items.length,2);const restored=after.h.state.items.find(i=>i.favorite);
   assert.equal(restored.addedAt,added);assert.equal(restored.size,99);assert.ok(restored.file);
 });
 test('1.13 '+v+' · no success after failed save, queued playback updates retain favorite',async()=>{
   await checkFavoriteRecovery(script);
   const {h,$,pick,c,flush,db}=await boot(fakeDB(),script);
   await pick([movie('A/one.mp4')]);const first=h.state.items[0];
   const toggle=()=>vm.runInContext('toggleFavorite(state.items[0])',c);
   const busy=toggle();first.position=20;await h.persistence.save(first);await busy;
   assert.equal(db.data.get(first.key).favorite,true);
   h.persistence.saveMany=async()=>false;await toggle();
   assert.equal(first.favorite,true);assert.match($('toast').textContent,/konnte nicht gespeichert/);
 });
}
