import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const app=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../local.html',import.meta.url),'utf8');

test('Lokale Datei ist eigenständig und blockiert Netzverbindungen',()=>{
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html,/<script[^>]+src=/i);
  assert.doesNotMatch(html,/<link[^>]+href="(?!data:image\/png;base64,)/i);
  assert.doesNotMatch(html,/serviceWorker\.register/);
  assert.doesNotMatch(html,/\bfetch\s*\(|XMLHttpRequest|sendBeacon/);
});
test('Vorschau startet durch langes Drücken in der Kachel; kein Vorschau-Button',()=>{
  assert.match(app,/setTimeout\(\(\)=>\{held=true;startInlinePreview\(item,image\);\},550\)/);
  assert.match(app,/video\.className='inline-preview'/);
  assert.doesNotMatch(app,/el\('button','preview-button'/);
});
test('Vorschaubilder für sichtbare Kacheln werden begrenzt und aus Cache wiederhergestellt',()=>{
  assert.match(app,/IntersectionObserver/);assert.match(app,/posterRunning<2/);
  assert.match(app,/items\.map\(catalogRecord\)/);assert.match(app,/persistence\.save\(item\)/);
  assert.match(app,/duration>30\.1\?30/);
});
test('Zurück stellt den vorherigen Bildschirm und Suchtext wieder her',()=>{
  const start=app.indexOf('function goBack(){');const end=app.indexOf('\nfunction buildChips()',start);
  assert.ok(start>=0&&end>start);
  const source=app.slice(app.indexOf('function restoreRows('),app.indexOf('function capturePosition('))+app.slice(start,end);
  const state={history:[{root:'Alle',folder:'Filme/A',query:'test'}],root:'Alle',folder:'Filme/A/B',query:''};
  const field={value:''};let renders=0;
  const context={state,sourceVisit:0,$:()=>field,render:()=>renders++,window:{scrollTo:()=>{}}};
  vm.runInNewContext(source+'\ngoBack();',context);
  assert.equal(state.folder,'Filme/A');assert.equal(field.value,'test');assert.equal(renders,1);
  vm.runInNewContext('goBack();',context);
  assert.equal(state.folder,null);
});
