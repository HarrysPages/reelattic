// Run from any path with node qa/privacy.mjs [optional path to the single-file edition].
// This is a regression check, not a substitute for inspecting traffic on target devices.
import {readFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
const root=new URL('../',import.meta.url);
const file=n=>readFileSync(new URL(n,root));
const src=n=>file(n).toString('utf8');
const sha=b=>createHash('sha256').update(b).digest('hex');
const app=['app.js','reel-player.js','catalog-model.js','languages.js'].map(src).join('\n');
const page=src('index.html'),offline=src('offline.js'),worker=src('sw.js');
const manifest=JSON.parse(src('DEMO_MANIFEST.json')),version=JSON.parse(src('version.json'));
const legal=html=>html.split('<article lang="de" id="noticePage"')[1].split('</dialog>')[0];
test('Closed list of runtime files, no analytics, remote components, forms or writable original files',()=>{
 const assets=['app.js','app.css','index.html','catalog-model.js','languages.js','offline.js','reel-player.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','filmstreifen-16.png','filmstreifen-32.png','filmstreifen-48.png','filmstreifen-64.png'];
 assert.deepEqual(Object.keys(version.files).sort(),assets.sort());
 for(const key of assets)assert.equal(sha(file(key)),version.files[key]);
 assert.deepEqual(readdirSync(root).filter(n=>/\.(js|css|html|woff2?|ttf|svg|png)$/i.test(n)).sort(),[...assets.filter(n=>!n.endsWith('.webmanifest')),'sw.js'].sort());
 assert.doesNotMatch(app+worker+offline,/document\s*\.\s*cookie|XMLHttpRequest|sendBeacon|WebSocket|EventSource|\.createWritable\(|\.removeEntry\(|localStorage\.clear\(|sessionStorage\.clear\(|indexedDB\.databases\(/i);
 assert.doesNotMatch(app,/\bfetch\s*\(|\bimport\s*\(|\bhttps:\/\//);
 assert.doesNotMatch(src('app.css'),/url\s*\(|@import|@font-face/i);
 assert.match(page,/connect-src 'self'/);
 assert.doesNotMatch(page,/<(?:iframe|embed|object)\b|\s(?:src|action)="(?:\/\/|https?:)|<link[^>]*href="(?:\/\/|https?:)/i);
 for(const a of page.matchAll(/<a href="https:[^>]*>/g))assert.match(a[0],/noopener noreferrer.*no-referrer/);
});
test('Only same-scope update and demo GETs, no credentials. Check extensions to the storage inventory manually.',()=>{
 assert.equal((offline.match(/\bfetch\(/g)||[]).length,2);
 for(const line of offline.split('\n').filter(l=>l.includes('fetch(')))assert.match(line,/credentials:'omit'.*redirect:'error'/);
 assert.match(offline,/manifest=scope\+'version.json'/);
 assert.match(offline,/const url=scope\+asset/);
 assert.equal((worker.match(/\bfetch\(/g)||[]).length,1);
 assert.match(worker,/if\(!allowed.has\(url\)\)return/);
 const names=Array.from(new Set(Array.from(app.matchAll(/store\.(?:get|set|del)\('([^']+)'/g),m=>m[1]))).sort();
 assert.deepEqual(names,['autoReconnect','folderLinks','lastSource','pin','pinDelay','pinFailures','playerMode','size','sort','theme','view']);
 for(const name of names)assert.ok(app.slice(app.indexOf('async function wipeData()')).includes("'"+name+"'"));
 assert.deepEqual([...app.matchAll(/indexedDB\.open\('([^']+)'/g)].map(m=>m[1]),['mediathek-lokal-katalog-v1']);
 assert.match(app,/deleteDatabase\('mediathek-lokal-katalog-v1'\)/);
 assert.match(offline,/worker\?\.scope===scope/);
});
test('Legal pages, privacy on lock, demo disclosure and immutable hashes',()=>{
 assert.ok(!page.includes('Interner Freigabehinweis'));
 assert.equal((legal(page).match(/<article /g)||[]).length,2);
 assert.ok(legal(page).includes(version.version));
 assert.ok(page.split('<dialog id="lockDialog"')[1].split('</dialog>')[0].includes('lockPrivacy'));
 assert.ok(page.includes('id="aiNotice"'));
 assert.doesNotMatch(app+page,/actionFiles|filesJump|filesReason|shareddocuments:/i);
 assert.match(page,/id="actionJump"/);
 for(const id of ['demoStart','demoHelp','demoDock','demoLabel'])assert.ok(page.includes('id="'+id+'" hidden'));
 assert.match(app,/if\(!DEMO_ENABLED \|\| window.reelErasing\)return/);
 assert.match(offline,/if\(window.reelDemoEnabled!==true \|\| signal.aborted\)/);
 assert.ok(app.includes('KI-generierte Beispielvideos. Keine realen Reiseaufnahmen.'));
 assert.equal(manifest.files.length,9);
 assert.equal(sha(file('DEMO_MANIFEST.json')),'4dace10bd49a0ea6affb937c891a75b9e0d7cb27110b1bff5c22e68e55d4f4ad');
 const samples=JSON.parse(offline.split('const demoMedia = ')[1].split('];')[0]+']');
 assert.equal(samples.length,9);
 manifest.files.forEach((m,i)=>{
   const asset='demo-0'+(i+1)+'.mp4';
   assert.equal(samples[i].asset,asset);assert.equal(samples[i].hash,m.sha256);
   assert.equal(sha(file(asset)),m.sha256);assert.ok(src('DEMO_LICENSE.md').includes(m.path));
 });
});
if(process.argv[2])test('Local HTML has the same legal pages and matches the release demo setting, without update checks',()=>{
 const html=readFileSync(process.argv[2],'utf8');
 assert.equal(legal(html),legal(page));assert.match(html,/connect-src 'none'/);
 assert.doesNotMatch(html,/\bfetch\s*\(|serviceWorker\.register|<script[^>]+src=|id="updateApply"|XMLHttpRequest|sendBeacon/);
 const clips=[...html.matchAll(/<template id="sample-demo-0(\d)\.mp4">([^<]+)<\/template>/g)];
 const flag=app.match(/^const DEMO_ENABLED = (true|false);$/m);
 assert.ok(flag && html.includes(flag[0]));
 assert.equal(clips.length,flag[1]==='true'?9:0);
 if(flag[1]==='false')assert.doesNotMatch(html,/const localClips=|window.loadDemoMovies=async/);
 for(const [,n,encoded] of clips)assert.equal(sha(Buffer.from(encoded,'base64')),manifest.files[Number(n)-1].sha256);
});
test('Reset only removes cache entries and the worker for the current app scope, and reports errors',async()=>{
 const {runInNewContext}=await import('node:vm');
 const scope='https://example.invalid/reelattic/',outside='https://example.invalid/elsewhere/';
 const shell='mediathek-ipad-shell-180',demo='reelattic-demo-v1:',bundle='reelattic-bundle:';
 const names=new Set([shell,demo+scope,demo+outside,bundle+scope+'1.10.1',bundle+outside+'1.10.1']);
 const urls=new Set([scope+'.installed-shell',scope+'app.js',outside+'index.html',scope+'other.html']);
 const key='reelattic.available:',storage=new Set([key+scope,key+outside]);
 const caches={keys:()=>Array.from(names),delete:k=>names.delete(k),open:()=>({
   keys:()=>Array.from(urls,url=>({url})),delete:req=>urls.delete(req.url)
 })};
 const window={caches,reelDemoWrites:new Set()};
 const localStorage={removeItem:k=>storage.delete(k),getItem:k=>storage.has(k)?'yes':null};
 let removed=0;
 const registration={scope,active:{scriptURL:scope+'sw.js'},unregister:async()=>++removed};
 const navigator={serviceWorker:{getRegistration:async()=>registration}};
 const marker='window.eraseOfflineData=';
 assert.ok(offline.includes(marker));
 runInNewContext(offline.slice(offline.indexOf(marker)),{URL,location:{href:scope+'index.html'},navigator,window,caches,localStorage,Promise});
 await window.eraseOfflineData();
 assert.equal(removed,1);
 assert.deepEqual([...urls],[outside+'index.html',scope+'other.html']);
 assert.deepEqual([...names],[shell,demo+outside,bundle+outside+'1.10.1']);
 assert.deepEqual([...storage],[key+outside]);
 registration.scope=outside;
 names.add(demo+scope);caches.delete=()=>false;
 await assert.rejects(window.eraseOfflineData());
 assert.equal(removed,1);
});
