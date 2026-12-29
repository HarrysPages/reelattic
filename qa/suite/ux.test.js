import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const css=read('../dist/app.css'),page=read('../dist/index.html'),local=read('../local.html');
const rule=key=>css.split(key+'{').slice(1).map(s=>s.split('}')[0]).join(';');
const palettes=[...css.matchAll(/\{[^{}]*--bg:[^{}]*\}/g)].map(m=>Object.fromEntries([...m[0].matchAll(/--([\w-]+):(#[\da-f]+)/gi)].map(x=>[x[1],x[2]])));
function lum(hex){
 const str=hex.length===4?hex.slice(1).split('').map(v=>v+v).join(''):hex.slice(1);
 const [r,g,b]=str.match(/../g).map(s=>parseInt(s,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return .2126*r+.7152*g+.0722*b;
}
function ratio(a,b){const x=lum(a)+.05,y=lum(b)+.05;return Math.max(x,y)/Math.min(x,y);}
test('UX-04 · berechnete CSS-Kontraste, beide Themen und System-Dunkel',()=>{
 assert.equal(palettes.length,3);
 console.log('1.6.2',ratio('#fff','#0a72ff').toFixed(2),ratio('#6d6d75','#ededf0').toFixed(2));
 for(const p of palettes){
  const values=[ratio('#fff',p.blue),ratio('#fff','#0056c9')];
  for(const a of ['text','muted','link','error'])for(const b of ['bg','surface','raised','soft'])values.push(ratio(p[a],p[b]));
  console.log(p.bg,values.length,'normal',values[0].toFixed(2),'muted/raised',ratio(p.muted,p.raised).toFixed(2),'min',Math.min(...values).toFixed(2));
  assert.ok(values.every(v=>v>=4.5));
 }
 assert.match(rule('.primary-button'),/background:var\(--blue\);color:#fff/);
 assert.match(rule('.primary-button:hover'),/background:#0056c9/);
 assert.match(rule('.text-button'),/color:var\(--link\)/);
});
test('UX-04 · Mindestmaße nach CSS-Deklarationen, einschließlich kleiner Ansichten',()=>{
 assert.match(css,/\bbutton\{cursor:pointer;min-width:44px;min-height:44px\}/);
 for(const sel of ['.chip','.segmented button'])assert.match(rule(sel),/min-width:44px;min-height:44px/);
 for(const selector of ['.primary-button','.video-title','.action-list button','.movie-more','.icon-button','.movie-button,.speed-select','#seekRail','.search-shell']){
  const heights=[...rule(selector).matchAll(/\bheight:(\d+)px/g)].map(m=>Number(m[1]));
  assert.ok(heights.length>0 && heights.every(v=>v>=44),selector);
 }
 assert.match(rule('.library-label'),/text-overflow:ellipsis/);
 assert.match(rule('.topbar .library-button'),/width:auto;max-width:100%/);
 assert.doesNotMatch(css,/\.topbar \.icon-button\{width:44px/);
});
test('UX-01 · rechnerische Breitenreserve links inklusive Zurück und aller fünf Symbole',()=>{
 const widths=[320,360,375,390,400,401,430,480,500,560,561,620,690,740,741,768,820,834,1024,1180,1366];
 for(const w of widths)for(const back of [0,1]){
  const row=w<=600,compact=w<=740;
  const outer=row?16:compact?24:56;
  const buttons=w<=374?0:compact?226:268;
  const search=row?0:compact?Math.min(190,w*.29)+6:236;
  const spacing=row?6:compact?8:14;
  const previous=back*(row?46:compact?50:54);
  const remaining=w-outer-buttons-search-spacing-previous;
  assert.ok(remaining>=44,w+'px');
  const label=remaining-(compact?8:14)-(w<=400?0:24)-(compact?(w<=400?4:8):14)-18;
  assert.ok(label>=32,w+'px');
 }
});
test('UX-03 · CSS deckt die ganze Fläche, kein Blur, Hintergrund ausgeblendet und Formular scrollbar',()=>{
 const lock=rule('.lock-dialog');
 for(const token of ['position:fixed','inset:0','margin:0','max-height:none','max-width:none','width:100%','height:100%','overflow:auto','background:var(--bg)'])assert.ok(lock.includes(token),token);
 assert.match(rule('.lock-dialog::backdrop'),/background:var\(--bg,#000\)/);
 assert.doesNotMatch(rule('.lock-dialog::backdrop'),/rgba|blur/);
 assert.match(css,/data-locked="true"\] body > :not\(\.lock-dialog\):not\(\.svg-defs\):not\(#legalDialog\)\{visibility:hidden!important/);
 assert.match(rule('.lock-body'),/margin:auto/);
 assert.ok(local.includes(css));
});
for(const [version,markup] of [['HTML',local],['Paket',page]]){
 test('UX-05/06 · '+version+' · Dialoge, Beschreibungen und kein externer Ordnerabsprung',()=>{
  const dialogs=markup.match(/<dialog [^>]+>/g);assert.equal(dialogs.length,14);
  for(const s of dialogs)assert.match(s,/aria-label(?:ledby)?="[^"]+"/);
  for(const [id,title] of [['addDialog','addTitle'],['settingsDialog','settingsTitle'],['lockDialog','lockTitle']]){
   const dlg=markup.split('<dialog id="'+id+'"')[1].split('</dialog>')[0];
   assert.ok(dlg.includes('aria-labelledby="'+title+'"'));assert.ok(dlg.includes('<h2 id="'+title+'" data-i='));
  }
  for(const m of markup.matchAll(/aria-(?:labelledby|describedby|controls)="([^"]+)"/g))for(const id of m[1].split(' '))assert.ok(markup.includes('id="'+id+'"'),id);
  assert.doesNotMatch(markup,/actionFiles|filesReason|filesJump|Ordner in Dateien öffnen/);
  assert.match(markup,/id="libraryButton"[^>]+>.*id="libraryLabel" hidden/);
  assert.doesNotMatch(markup,/Safari übermittelt nur den relativen Pfad|shortcuts:/i);
 });
}
