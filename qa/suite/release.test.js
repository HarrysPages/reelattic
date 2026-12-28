import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
const src=n=>readFileSync(new URL('../dist/'+n,import.meta.url),'utf8');
const app=src('app.js'),html=src('index.html');
const logic=vm.runInNewContext(app.slice(app.indexOf('function frameTimes('),app.indexOf('function drawFrame('))+';({frameTimes,usableFrame})');
test('Automatische Sprachwahl, Regionen, Laufzeitwechsel, Ersatzsprache und vollständige Texte',()=>{
 const navigator={languages:['fr-CA','it']},handlers={};
 const el={dataset:{i:'addFolder'}};
 const document={documentElement:{},querySelectorAll:s=>s==='[data-i]'?[el]:[]};
 const m=vm.runInNewContext(src('languages.js')+';({strings,tr,preferredLanguage})',{document,navigator,window:{addEventListener:(k,fn)=>handlers[k]=fn}});
 assert.equal(el.textContent,'Ajouter un dossier');
 for(const [lang,expected] of [['es-MX','es'],['it-IT','it'],['en-GB','en'],['de-CH','de'],['zh-Hans','en']]){
  navigator.languages=[lang];handlers.languagechange();assert.equal(document.documentElement.lang,expected);
 }
 assert.equal(m.preferredLanguage({languages:['nl-NL','de-DE']}),'de');
 for(const entry of Object.values(m.strings)){
   assert.equal(entry.length,5);const tokens=s=>s.match(/\{\d+\}/g)?.sort().join()||'';
   for(const v of entry){assert.ok(v.trim());assert.equal(tokens(v),tokens(entry[0]));}
 }
 for(const hit of (app+src('reel-player.js')+src('offline.js')).matchAll(/\btr\('([A-Za-z]+)'/g))assert.ok(m.strings[hit[1]],hit[1]);
 for(const hit of html.matchAll(/data-i(?:-[a-z-]+)?="([^"]+)"/g))assert.ok(m.strings[hit[1]]);
});
test('Eigener Player und optionale Systemsteuerung, keine doppelten Sprungtasten. Name und Symbol sind eingebunden.',()=>{
 assert.match(html,/<video id="player" playsinline/);assert.match(html,/id="skipBack"/);assert.match(html,/id="skipAhead"/);assert.match(src("app.css"),/#cinema\[data-native=true\] \.movie-center\{display:none\}/);
 assert.match(src('reel-player.js'),/video.controls=native/);assert.match(html,/id="useNative"/);
 assert.match(html,/<title>ReelAttic<\/title>/);assert.equal(JSON.parse(src('manifest.webmanifest')).name,'ReelAttic');
 assert.match(html,/apple-mobile-web-app-title" content="ReelAttic"/);
});
test('Zeitpunkte sind bei kurzen Clips und langen Videos gültig, mit Vorrang für Sekunde 30',()=>{
 for(const seconds of [.05,.4,3.8,5,20,30,30.5,120,3500]){
  const ts=logic.frameTimes(seconds);
  assert.ok(ts.length<=5 && ts.length>0);
  assert.ok(ts.every(t=>t>=0 && t<seconds));
  if(seconds>=30.5)assert.equal(ts[0],30);
 }
});
test('FFmpeg decodiert MP4-Testframes. Schwarz bei Sekunde 30 wird verworfen, bunt akzeptiert, reines Schwarz bleibt ohne Treffer',()=>{
 const ff=args=>execFileSync('ffmpeg',['-v','error','-threads','1',...args],{maxBuffer:2e6});
 const ts=logic.frameTimes(40);
 function choose(name){
   return ts.find(time=>{const frame=ff(['-ss',String(time),'-i',name,'-vf','scale=32:18','-frames:v','1','-pix_fmt','rgba','-f','rawvideo','-']);
    assert.equal(frame.length,32*18*4);return logic.usableFrame(frame);
   });
 }
 assert.equal(choose('dark.mp4'),8.8);assert.equal(choose('color.mp4'),30);assert.equal(choose('black.mp4'),undefined);
});
test('Katalogname, Version der Datenbank, Einstellungspräfix, App-ID, Startpfad und Icons bleiben kompatibel mit 1.2',()=>{
 // Frozen public compatibility fields and icon SHA-256 values from 1.2.
 const oldApp="indexedDB.open('mediathek-lokal-katalog-v1', 1) localStorage.getItem('mediathek.'";
 const hashes={"icon-192.png": "5a02abc5d8e41f3f08d1c99ae72c0288e38821eb55e9f4c0fe95c08d91ec836c", "icon-512.png": "da2af8a70752c4175e47856cce1a8a89427b6c0eb8fc077db7a434036cd7f13f", "icon-180.png": "f27bba048dc4258b79e1e3b489844c40e77d6bdf28e1af8ce24a0c1f2bc53e0f"};
 for(const regex of [/indexedDB.open\('[^']+', \d+\)/,/localStorage.getItem\('[^']+'/]){
   assert.equal(app.match(regex)[0],oldApp.match(regex)[0]);
 }
 const m=JSON.parse(src('manifest.webmanifest')),o={"id": "./", "start_url": "./index.html", "scope": "./"};
 for(const key of ['id','start_url','scope'])assert.equal(m[key],o[key]);
 for(const size of [180,192,512]){
  const n='icon-'+size+'.png';const img=readFileSync(new URL('../dist/'+n,import.meta.url));assert.notEqual(createHash('sha256').update(img).digest('hex'),hashes[n]);assert.equal(img.readUInt32BE(16),size);assert.equal(img.readUInt32BE(20),size);
 }
});
test('Statischer und dynamischer Text in der eigenständigen Ausgabe, keine verwaisten Skriptlinks',()=>{
 const file=readFileSync(new URL('../local.html',import.meta.url),'utf8');
 assert.ok(file.includes(src('languages.js')));assert.match(file,/function frameTimes/);
 assert.equal((file.match(/<script>/g)||[]).length,1);
 new vm.Script(file.split('<script>')[1].split('</script>')[0]);
 assert.doesNotMatch(file,/<script[^>]+src=/);
});
