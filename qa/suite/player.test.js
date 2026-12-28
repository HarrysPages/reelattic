import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {catalogRecord,restoreRecord} from '../dist/catalog-model.js';

// Simulate the published, single-file app with a controlled clock and media events.
const script=readFileSync(new URL('../local.html',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0];
const fixture=readFileSync(new URL('startup.test.js',import.meta.url),'utf8');
const env=fixture.slice(fixture.indexOf('class NodeDouble'),fixture.indexOf("test('Startlogik"))
 .replaceAll('import.meta.url','base')
 ;
const setup=env.slice(0,env.indexOf('  const source='))+ `
  vm.runInNewContext(src+';globalThis.ctrl={state,openPlayer,closePlayer,restoreCatalog,addFiles,refreshFolder,lockApp}',context);
  return {context,elements,events};
}
return startApp();`;
const create=new Function('vm','readFileSync','base','src',setup);
async function run(){
 const {context:c,elements,events}=create(vm,readFileSync,import.meta.url,script);
 const h=c.ctrl,$=c.document.getElementById;await h.restoreCatalog();
 const jobs=new Map();let seq=0,now=0;
 c.setTimeout=(fn,ms)=>{jobs.set(++seq,{fn,t:now+ms});return seq;};c.clearTimeout=id=>jobs.delete(id);
 function tick(ms){
   const end=now+ms;
   for(let i=0;i<500;i++){
    const job=Array.from(jobs).filter(([,v])=>v.t<=end).sort((a,b)=>a[1].t-b[1].t)[0];
    if(!job){now=end;return;}
    jobs.delete(job[0]);now=job[1].t;job[1].fn();
   }
   throw Error('timer loop');
 }
 const urls=new Set();
 c.URL.createObjectURL=()=>{const url='blob:'+ ++seq;urls.add(url);return url;};
 c.URL.revokeObjectURL=url=>assert.ok(urls.delete(url));
 const file=n=>({name:n+'.mov',webkitRelativePath:'A/Meer/'+n+'.mov',type:'video/quicktime',size:10,lastModified:2});
 h.addFiles([file('eins'),file('zwei')],'A',true);
 const [a,b]=h.state.items;
 const pad=$('gesturePad'),range=$('seekInput'),rail=$('seekRail'),p=$('player'),sample=$('sampleVideo');
 for(const element of [p,sample]){
  Object.assign(element,{readyState:0,paused:true,duration:NaN,currentTime:0,ended:false,
    pause(){this.paused=true;this.events.pause?.();},
    play(){this.paused=false;this.ended=false;this.events.playing?.();return Promise.resolve();},
    removeAttribute(k){delete this[k];},
    load(){this.currentTime=0;this.readyState=0;this.duration=NaN;this.ended=false;this.error=null;}});
 }
 for(const element of [pad,rail]){
  element.getBoundingClientRect=()=>({left:0,width:1000});element.clientWidth=1000;
 }
 function point(element,kind,x,y=200,id=1){
  element.events['pointer'+kind]({button:0,pointerId:id,clientX:x,clientY:y,isPrimary:true,preventDefault(){}});
 }
 function tap(x){point(pad,'down',x);point(pad,'up',x);}
 function open(f=a,duration=120){
  h.openPlayer(f);Object.assign(p,{readyState:3,duration,videoWidth:1920,videoHeight:1080});
  p.events.loadedmetadata();
 }
 return {h,$,events,c,tick,point,tap,open,p,pad,range,rail,sample,a,b,urls,file};
}
test('Lokale HTML-Ausgabe startet eigenen Player und stellt den früheren Bildschirm wieder her',async()=>{
 const {h,$,open,p,urls,a}=await run();h.state.query='Meer';open();
 assert.equal($('playerTitle').textContent,'eins');assert.equal(p.controls,false);assert.equal(p.paused,false);
 assert.equal(p.src,a.url);assert.equal(urls.size,1);assert.equal($('length').textContent,'2:00');
 $('closePlayer').click();assert.equal(h.state.currentVideo,null);assert.equal(h.state.query,'Meer');
 assert.equal(urls.size,0);assert.equal(p.src,undefined);assert.equal($('playerDialog').open,false);
});
test('Einzeltipp mittig oder am Rand und automatische Ausblendung nach 2,9 Sekunden',async()=>{
 const {open,p,tap,tick,$}=await run();open();tick(3000);assert.equal($('cinema').dataset.quiet,'true');
 for(const x of [500,100,850]){
   tap(x);assert.equal(p.paused,false);assert.equal($('cinema').dataset.quiet,'false');
   tick(300);assert.equal(p.paused,false);tap(x);tick(3100);assert.equal(p.paused,false);
   assert.equal($('cinema').dataset.quiet,'true');
 }
 tap(500);$('playToggle').click();assert.equal(p.paused,true);
 tap(300);tick(4000);assert.equal($('cinema').dataset.quiet,'false');assert.equal(p.paused,true);
 $('playToggle').click();assert.equal(p.paused,false);
});
test('Doppeltipp erhält den Wiedergabestatus, begrenzt Sprünge an beiden Enden',async()=>{
 const {open,p,tap,tick,$}=await run();open();p.currentTime=22;
 tap(90);tick(120);tap(100);tick(400);assert.equal(p.currentTime,12);assert.equal(p.paused,false);
 p.pause();tap(900);tap(890);assert.equal(p.currentTime,22);assert.equal(p.paused,true);
 p.currentTime=116;tap(850);tap(850);assert.equal(p.currentTime,120);
 p.currentTime=4;tap(100);tap(100);assert.equal(p.currentTime,0);
 assert.equal($('jumpNote').dataset.side,'left');tick(800);assert.equal($('jumpNote').hidden,true);
});
test('Vertikalwischen, Randgeste, abgebrochene Geste und Escape',async()=>{
 const {h,open,p,point,pad,$}=await run();open();
 point(pad,'down',400);point(pad,'cancel',400);point(pad,'up',400,440);assert.ok(h.state.currentVideo);
 point(pad,'down',400);point(pad,'up',600,310);assert.ok(h.state.currentVideo);assert.equal(p.paused,false);
 point(pad,'down',400);point(pad,'up',430,360);assert.equal(h.state.currentVideo,null);
 open();point(pad,'down',10);point(pad,'up',160,215);assert.equal(h.state.currentVideo,null);
 open();$('playerDialog').events.cancel({preventDefault(){}});assert.equal(h.state.currentVideo,null);
});
test('Spulen trennt Vorschau und Hauptfilm. Kein zusätzliches Video-Objekt im Katalog',async()=>{
 const {open,p,point,range,sample,urls,$,a}=await run();open();p.currentTime=11;
 assert.equal(sample.src,undefined);point(range,'down',250);
 assert.equal(p.paused,true);assert.equal(sample.muted,true);assert.equal(sample.src,p.src);assert.equal(urls.size,1);
 sample.readyState=1;sample.events.loadedmetadata();assert.equal(sample.currentTime,30);
 sample.readyState=2;sample.events.seeked();assert.equal($('seekPreview').dataset.frame,'true');
 point(range,'move',750);assert.equal(p.currentTime,11);assert.equal($('sampleTime').textContent,'1:30');
 point(range,'up',750);assert.equal(p.currentTime,90);assert.equal(a.position,90);assert.equal(p.paused,false);
 assert.equal(sample.src,undefined);assert.equal($('seekPreview').hidden,true);
});
test('Sehr schnelle Bewegungen greifen nur die letzte angeforderte Stelle ab und aktualisieren danach weiter',async()=>{
 const {open,point,range,sample,tick,$}=await run();open();point(range,'down',100);
 sample.readyState=1;sample.events.loadedmetadata();assert.equal(sample.currentTime,12);
 for(let i=101;i<=900;i++)point(range,'move',i);
 tick(60);assert.equal(sample.currentTime,12);
 sample.readyState=2;sample.events.seeked();tick(45);assert.equal(sample.currentTime,108);
 sample.events.seeked();
 point(range,'move',500);tick(60);assert.equal(sample.currentTime,60);
 sample.events.seeked();assert.equal($('seekPreview').dataset.frame,'true');
});
test('Vorschaufehler lässt Zeit und Regler nutzbar. Pausierte Wiedergabe bleibt pausiert',async()=>{
 const {open,p,point,range,sample,$}=await run();open();p.currentTime=40;p.pause();
 point(range,'down',750);sample.error={code:4};sample.events.error();
 assert.equal($('seekPreview').dataset.frame,'false');assert.equal($('sampleTime').textContent,'1:30');
 point(range,'up',750);assert.equal(p.currentTime,90);assert.equal(p.paused,true);
 point(range,'down',500);point(range,'cancel',650);assert.equal(p.currentTime,90);assert.equal(p.paused,true);
});
test('Position pro Film, Fortsetzen, Neustart und Filmende',async()=>{
 const {h,open,p,$,a,b}=await run();open();p.currentTime=51.6;h.closePlayer();
 assert.equal(a.position,51.6);open(b);assert.equal(p.currentTime,0);h.closePlayer();
 const loaded=restoreRecord(catalogRecord(a),'restored');assert.equal(loaded.position,51.6);assert.equal(loaded.file,null);
 open();assert.equal(p.currentTime,51.6);assert.equal($('restartMovie').hidden,false);
 $('restartMovie').click();assert.equal(p.currentTime,0);assert.equal(a.position,0);
 p.currentTime=100;p.events.timeupdate();assert.equal(a.position,100);
 p.currentTime=120;p.ended=true;p.events.ended();assert.equal(a.position,0);
 h.closePlayer();open();assert.equal(p.currentTime,0);
});
test('Ersetzte Originaldatei startet vorn. Gleiche Datei behält ihre Position',async()=>{
 const {h,open,p,a,file,$}=await run();open();p.currentTime=62;h.closePlayer();
 h.refreshFolder([file('eins'),file('zwei')]);$('sourceOptions').children[0].click();assert.equal(a.position,62);
 h.refreshFolder([{...file('eins'),size:25},file('zwei')]);assert.equal(a.position,62);$('sourceOptions').children[0].click();assert.equal(a.position,0);
});
test('Geschwindigkeit, Stummschaltung, Tastatur und Systemplayer',async()=>{
 const {h,open,p,$}=await run();open();
 const speed=$('speedMenu');assert.equal(speed.children.length,7);speed.value='1.5';speed.events.change();
 assert.equal(p.playbackRate,1.5);$('sound').click();assert.equal(p.muted,true);
 const key=key=>$('playerDialog').events.keydown({key,target:$('cinema'),preventDefault(){}});
 key('ArrowRight');assert.equal(p.currentTime,10);key(' ');assert.equal(p.paused,true);
 h.closePlayer();$('useNative').click();open();assert.equal(p.controls,true);
 assert.equal($('cinema').dataset.native,'true');assert.equal(p.muted,false);
 h.closePlayer();$('useReel').click();open();assert.equal(p.controls,false);
});
test('Hintergrund während Spulen stoppt Wiedergabe, PIN schließt Player und gibt Quellen frei',async()=>{
 const {events,c,p,point,range,sample,h,open,urls,$}=await run();open();p.currentTime=18;point(range,'down',890);
 c.document.visibilityState='hidden';events.visibilitychange();assert.equal(p.currentTime,18);
 assert.equal(p.paused,true);assert.equal(sample.src,undefined);
 c.localStorage.setItem('mediathek.pin',JSON.stringify({version:1,salt:[0],hash:[1]}));
 h.lockApp();assert.equal(h.state.currentVideo,null);assert.equal(urls.size,0);assert.equal($('lockDialog').open,true);
});
test('Schließen entfernt ausstehende Gesten, spätes Play-Versprechen eines alten Films bleibt folgenlos',async()=>{
 const {open,p,h,tap,tick,$,b}=await run();let reject;
 const play=p.play;p.play=()=>new Promise((res,rej)=>{reject=rej;});open();tap(30);h.closePlayer();
 p.play=play;open(b);reject(new Error('blocked'));await new Promise(r=>setImmediate(r));tick(500);
 assert.equal(p.paused,false);assert.equal($('playerHint').hidden,true);
});
test('Bei abgelehnter Wiedergabe folgt ein Hinweis, beim erneuten Start verschwindet er',async()=>{
 const {p,open,$}=await run();const play=p.play;p.play=()=>Promise.reject({name:'NotAllowedError'});
 open();await new Promise(r=>setImmediate(r));assert.equal($('playerHint').hidden,false);assert.equal(p.paused,true);
 p.play=play;$('playToggle').click();assert.equal($('playerHint').hidden,true);assert.equal(p.paused,false);
});
test('Vollbild mit unterstütztem Container, bei Ablehnung und ohne Schnittstelle',async()=>{
 const {c,$,h,open}=await run();const box=$('cinema'),button=$('expand');
 open();assert.equal(button.hidden,true);h.closePlayer();
 c.document.exitFullscreen=async()=>{c.document.fullscreenElement=null;};
 box.requestFullscreen=async()=>{c.document.fullscreenElement=box;};
 open();assert.equal(button.hidden,false);await button.onclick();assert.equal(c.document.fullscreenElement,box);
 await button.onclick();assert.equal(c.document.fullscreenElement,null);
 box.requestFullscreen=async()=>{throw new Error('denied');};
 await button.onclick();assert.equal($('playerHint').hidden,false);assert.ok(h.state.currentVideo);
});
test('Kein ungültiger Zeitwert bei fehlenden Metadaten oder defektem Video',async()=>{
 const {h,a,p,$,point,range}=await run();h.openPlayer(a);p.duration=Infinity;p.readyState=1;p.events.loadedmetadata();
 assert.equal(range.disabled,true);point(range,'down',890);assert.equal($('seekPreview').hidden,true);
 p.error={code:4};p.events.error();assert.equal($('playerHint').hidden,false);
 assert.equal($('cinema').dataset.quiet,'false');h.closePlayer();assert.equal(p.src,undefined);
});
test('Fortsetzungsposition wird bei kurzen oder abgeschlossenen Filmen verworfen und bei Pause gesichert',async()=>{
 const {a,p,h,open}=await run();a.position=200;open(a,40);assert.equal(p.currentTime,0);
 p.currentTime=1.5;p.pause();assert.equal(a.position,0);h.closePlayer();open();
 p.currentTime=28.3;p.pause();assert.equal(a.position,28.3);
});
test('Zeitleiste begrenzt das Vorschaubild am Rand. Freigabe und Abbruch bereinigen Medien',async()=>{
 const {h,point,range,sample,open,$,urls,tick}=await run();open();
 for(const x of [-40,1200]){
   point(range,'down',x);sample.readyState=1;sample.events.loadedmetadata();
   sample.readyState=2;sample.events.seeked();
   assert.equal($('seekPreview').style.left,x<0?'0px':'704px');
   point(range,'cancel',x);assert.equal(sample.src,undefined);
 }
 point(range,'down',650);h.closePlayer();tick(5000);
 assert.equal(sample.src,undefined);assert.equal(urls.size,0);assert.equal($('seekPreview').hidden,true);
});
test('Speichern und erneutes Laden mit eigenem und Systemplayer verwenden denselben Zeitwert',async()=>{
 const {h,a,open,p,$}=await run();open();p.currentTime=45;h.closePlayer();$('useNative').click();
 open();assert.equal(p.controls,true);assert.equal(p.currentTime,45);p.currentTime=79;h.closePlayer();
 $('useReel').click();open(a);assert.equal(p.currentTime,79);
});
test('Statische Kontrolle der mobilen Spieleransicht und Vorschauberechnung für Hoch- und Querformat',()=>{
 const css=readFileSync(new URL('../dist/app.css',import.meta.url),'utf8');
 assert.match(css,/#seekPreview\{[^}]*width:min\(420px,100%,81.77dvh\);aspect-ratio:16\/9/);
 assert.match(css,/#seekInput\{[^}]*touch-action:none/);
 assert.match(css,/#cinema\[data-native=true\] #gesturePad/);
 for(const [w,h] of [[320,568],[375,667],[390,844],[844,390],[568,320],[768,1024],[1024,768],[1366,1024],[1024,1366]]){
  const small=w<=540||h<=460;
  const rail=w-2*(small?12:22)-16;
  const width=Math.min(h<=460?340:420,rail,(h<=460?.65:.8177)*h);
  const height=width*9/16;
  assert.ok(width<=rail && height+34+46+23+28<h);
 }
});
test('Ziehen auf der Pausetaste darf den Player weder schließen noch pausieren',async()=>{
 const {h,open,point,$}=await run();open();
 point($('playToggle'),'down',500,180);point($('playToggle'),'up',502,295);
 $('playToggle').click();assert.ok(h.state.currentVideo);assert.equal($('playerDialog').open,true);assert.equal($('player').paused,false);
});
test('Drei zentrale Bedienelemente springen in beiden Richtungen und belassen Pause oder Wiedergabe',async()=>{
 const {$,open,p,tick}=await run();open();
 p.currentTime=12;$('skipBack').click();assert.equal(p.currentTime,2);assert.equal(p.paused,false);
 $('skipBack').click();assert.equal(p.currentTime,0);
 $('skipAhead').click();assert.equal(p.currentTime,10);
 tick(3100);assert.equal($('cinema').dataset.quiet,'true');
 p.pause();$('skipAhead').click();assert.equal(p.currentTime,20);assert.equal(p.paused,true);
 assert.equal($('cinema').dataset.quiet,'false');
 p.currentTime=119;$('skipAhead').click();assert.equal(p.currentTime,120);
});
test('Systemplayer: Wischen schließt, kurze und seitliche Gesten sowie die Zeitleiste bleiben unberührt',async()=>{
 const {h,$,point,p,open,urls}=await run();$('useNative').click();open();
 p.getBoundingClientRect=()=>({top:70,bottom:750});
 const swipe=(x,y,dy)=>{point(p,'down',300,y);point($('cinema'),'up',x,y+dy);};
 swipe(311,200,45);swipe(650,120,115);swipe(300,695,110);assert.ok(h.state.currentVideo);
 swipe(301,200,150);assert.equal(h.state.currentVideo,null);assert.equal(urls.size,0);
});
test('Bild in Bild beim App-Wechsel mit WebKit, PIN bleibt aktiv, keine zweite Filmquelle',async()=>{
 const {h,$,events,c,open,p,tick,urls}=await run();
 const modes=[];p.webkitSupportsPresentationMode=()=>true;
 p.webkitSetPresentationMode=mode=>{modes.push(mode);p.webkitPresentationMode=mode;p.events.webkitpresentationmodechanged();};
 open();p.currentTime=31;c.localStorage.setItem('mediathek.pin',JSON.stringify({version:1,salt:[0],hash:[1]}));
 c.document.visibilityState='hidden';events.visibilitychange();tick(4000);
 assert.deepEqual(modes,['picture-in-picture']);assert.equal(p.paused,false);
 assert.equal(urls.size,1);assert.equal(h.state.locked,true);assert.ok($('lockDialog').open);
 c.document.visibilityState='visible';events.visibilitychange();p.webkitSetPresentationMode('inline');
 assert.equal(p.paused,true);assert.equal(h.state.locked,true);
 h.closePlayer();assert.equal(urls.size,0);
});
test('Bild in Bild mit Standard-API, Abbruch, keine unsichtbare Wiedergabe, manuelles Öffnen und Schließen',async()=>{
 const {h,$,events,c,open,p,tick}=await run();let calls=0;
 p.requestPictureInPicture=async()=>{calls++;throw Error('NotAllowedError');};
 open();c.document.visibilityState='hidden';events.visibilitychange();await new Promise(resolve=>setImmediate(resolve));tick(1800);
 assert.equal(calls,1);assert.ok(p.paused);
 c.document.visibilityState='visible';events.visibilitychange();await p.play();
 p.requestPictureInPicture=async()=>{c.document.pictureInPictureElement=p;p.events.enterpictureinpicture();};
 c.document.exitPictureInPicture=async()=>{delete c.document.pictureInPictureElement;p.events.leavepictureinpicture();};
 await $('pipToggle').onclick();assert.equal(c.document.pictureInPictureElement,p);
 c.document.visibilityState='hidden';events.visibilitychange();tick(2000);assert.equal(p.paused,false);
 h.closePlayer();assert.equal(c.document.pictureInPictureElement,undefined);
});
test('Pausierter Film startet beim Wechsel nicht selbst und Spulen öffnet kein PiP',async()=>{
 const {open,p,c,events,point,range}=await run();let calls=0;
 p.requestPictureInPicture=async()=>{calls++;};open();p.pause();
 c.document.visibilityState='hidden';events.visibilitychange();assert.equal(calls,0);
 c.document.visibilityState='visible';events.visibilitychange();await p.play();
 point(range,'down',600);c.document.visibilityState='hidden';events.visibilitychange();
 assert.equal(calls,0);assert.ok(p.paused);
});

test('1.9.1 · manueller Safari-Aufruf wählt WebKit bei zwei Schnittstellen, Standardweg hätte abgelehnt',async()=>{
 const {p,open,$}=await run();let calls=0;
 p.requestPictureInPicture=async()=>{calls++;throw Error('NotAllowedError');};
 p.webkitSetPresentationMode=m=>{p.webkitPresentationMode=m;p.events.webkitpresentationmodechanged();};
 open();await $('pipToggle').onclick();assert.equal(calls,0);assert.equal(p.webkitPresentationMode,'picture-in-picture');
 assert.equal($('pipToggle')['aria-pressed'],'true');await $('pipToggle').onclick();assert.equal(p.webkitPresentationMode,'inline');
});
test('1.9.1 · WebKit wirft, Standardweg öffnet im selben Klick',async()=>{
 const {p,c,open,$}=await run();let calls=0;
 p.webkitSetPresentationMode=()=>{throw Error('rejected');};
 p.requestPictureInPicture=async()=>{calls++;c.document.pictureInPictureElement=p;p.events.enterpictureinpicture();};
 open();const done=$('pipToggle').onclick();assert.equal(calls,1);await done;
 assert.equal($('pipToggle')['aria-pressed'],'true');assert.equal($('pipToggle').disabled,false);
});
test('1.9.1 · WebKit ohne Moduswechsel, Zeitlimit und alternativer Weg beim nächsten Tipp',async()=>{
 const {p,c,open,$,tick}=await run();
 p.webkitSetPresentationMode=()=>{};
 p.requestPictureInPicture=async()=>{c.document.pictureInPictureElement=p;p.events.enterpictureinpicture();};
 open();await $('pipToggle').onclick();tick(1250);
 assert.equal($('pipToggle').disabled,false);assert.equal($('pipToggle')['aria-pressed'],'false');assert.ok(!$('playerHint').hidden);
 await $('pipToggle').onclick();assert.equal($('pipToggle')['aria-pressed'],'true');
});
test('1.9.1 · verzögerter Moduswechsel, kein Fehlhinweis nach Erfolg oder Filmwechsel',async()=>{
 const {p,open,$,tick,h}=await run();
 p.webkitSetPresentationMode=()=>{};
 open();await $('pipToggle').onclick();tick(400);p.webkitPresentationMode='picture-in-picture';p.events.webkitpresentationmodechanged();
 tick(1300);assert.equal($('playerHint').hidden,true);assert.equal($('pipToggle').disabled,false);
 p.webkitPresentationMode='inline';p.events.webkitpresentationmodechanged();await $('pipToggle').onclick();h.closePlayer();open();
 tick(1500);assert.equal($('playerHint').hidden,true);
});
test('UX191-01 · horizontale und vertikale Rückkehr bei simuliertem Layoutwechsel über X und Wischen',async()=>{
 const {c,open,$,point,pad}=await run(),row={scrollLeft:14602},chips=$('chips');
 c.document.querySelectorAll=sel=>sel==='.carousel'?[row]:[];
 c.window.scrollTo=opt=>{c.window.scrollY=opt.top;};
 for(const swipe of [false,true]){
   c.window.scrollY=3447;chips.scrollLeft=96;open();
   c.window.scrollY=3083;chips.scrollLeft=0;row.scrollLeft=0;
   if(swipe){point(pad,'down',418);point(pad,'up',420,395);}else $('closePlayer').click();
   assert.equal(c.window.scrollY,3447);assert.equal(row.scrollLeft,14602);assert.equal(chips.scrollLeft,96);
 }
});
test('UX191-04 · aktive PiP-Anzeige und Rückkehr im selben Player',async()=>{
 const {open,p,$}=await run();p.webkitSetPresentationMode=m=>{p.webkitPresentationMode=m;p.events.webkitpresentationmodechanged();};
 open();await $('pipToggle').onclick();assert.equal($('cinema').dataset.pip,'true');assert.equal($('pipToggle').title,'Return to player');
 await $('pipToggle').onclick();assert.equal($('cinema').dataset.pip,'false');assert.equal($('pipToggle').title,'Picture in Picture');
});
test('Ausgeblendete Taste löst bei einem ersten Klick keine Pause aus',async()=>{
 const {open,p,tick,$}=await run();open();tick(3200);$('playToggle').click();
 assert.equal($('cinema').dataset.quiet,'false');assert.ok(!p.paused);$('playToggle').click();assert.ok(p.paused);
});
test('1.11.0 · Mausbewegung vor Klick in die ausgeblendete Mitte aktiviert keinen Button',async()=>{
 const {p,open,$,tick,tap}=await run();open();tick(3200);const pane=$('cinema'),button=$('playToggle');
 assert.equal(pane.dataset.quiet,'true');
 pane.events.pointermove({pointerType:'mouse'});assert.equal(pane.dataset.quiet,'true');
 tap(500);assert.equal(pane.dataset.quiet,'false');assert.equal(p.paused,false);
 button.onclick({detail:1});assert.equal(p.paused,false);
 button.events.pointerdown({clientX:500,clientY:200});button.events.pointerup({clientX:500,clientY:200});
 button.onclick({detail:1});assert.equal(p.paused,true);
 button.onclick({detail:0});assert.equal(p.paused,false);
});
