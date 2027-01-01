import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
const file=name=>readFileSync(new URL('../dist/'+name,import.meta.url));
const scope='https://test.invalid/reelattic/';
const current=JSON.parse(file('version.json'));
const sha=body=>createHash('sha256').update(body).digest('hex');
test('Paket · jede Datei im Versionsverzeichnis mit passender Prüfsumme',()=>{
 assert.equal(Object.keys(current.files).length,15);
 for(const [name,hash] of Object.entries(current.files))assert.equal(sha(file(name)),hash);
});
function mock(){
 const maps=new Map(),storage=new Map([['mediathek.pin','test'],['mediathek.sort','old'],['mediathek.lastSource','test-id']]);
 const caches={async open(name){
  if(!maps.has(name))maps.set(name,new Map());
  const m=maps.get(name);
  return {match:async url=>m.get(url)?.clone(),put:async(url,res)=>m.set(url,res.clone()),keys:async()=>Array.from(m.keys(),url=>({url}))};
 }};
 const localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const callbacks={},self={registration:{scope},location:new URL(scope),addEventListener:(k,fn)=>callbacks[k]=fn};
 vm.runInNewContext(file('sw.js').toString(),{caches,self,URL,Request});
 function read(path){
   let result;callbacks.fetch({request:{method:'GET',url:scope+path},respondWith:p=>result=p});return result;
 }
 const opt={network:true,corrupt:false,version:current.version,reloads:0};
 const fetch=async(url,args)=>{
   assert.equal(args.cache,'no-store');
   if(!opt.network)throw Error('offline');
   const name=url.slice(scope.length).split('?')[0];assert.equal(read(url.slice(scope.length)),undefined);
   const html=file('index.html').toString().replaceAll(current.version,opt.version);
   if(name==='version.json')return Response.json({version:opt.version,files:{...current.files,'index.html':sha(html)}});
   if(name==='index.html')return new Response(html);
   if(name==='app.css' && opt.corrupt)return new Response('partial');
   return new Response(file(name));
 };
 async function page(v=current.version){
  const nodes={};
  const get=id=>nodes[id]??={dataset:{},setAttribute(k,x){this[k]=x;}};
  get('appVersion').textContent=v;
  const js=file('offline.js').toString().split('// An available release')[1];
  const ctx={crypto:webcrypto,Response,localStorage,caches,fetch,AbortController,URL,setTimeout,clearTimeout,
    location:{href:scope,reload(){opt.reloads++;}},navigator:{serviceWorker:{controller:{scriptURL:scope+'sw.js'}}},
    window:{isSecureContext:true,addEventListener(){},setInterval(){}},tr:k=>k,
    document:{getElementById:get,addEventListener(){}}};
  vm.runInNewContext(js.slice(js.indexOf('(()=>')),ctx);
  await new Promise(r=>setImmediate(r));return nodes;
 }
 return {opt,page,read,storage,maps};
}
test('Update · kein Punkt ohne neuere Version, Fehler offline und Wiederholung',async()=>{
 const {opt,page}=mock();const n=await page();
 assert.equal(n.updateStatus.textContent,'noUpdate');assert.equal(n.settingsButton.dataset.update,'no');
 opt.network=false;await n.updateCheck.onclick();assert.equal(n.updateStatus.textContent,'updateError');
 assert.equal(n.updateApply.hidden,true);assert.equal(n.updateCheck.disabled,false);
 opt.network=true;opt.version='1.17.1';await n.updateCheck.onclick();
 assert.equal(n.settingsButton.dataset.update,'yes');assert.match(n.settingsButton['aria-label'],/hasUpdate/);
 assert.equal(n.updateApply.hidden,false);
});
test('Update · Fehler behält Punkt, Sperre und altes Paket, erfolgreiche Installation schaltet erst nach kompletter Prüfung um',async()=>{
 const {opt,page,read,storage,maps}=mock();opt.version='1.17.1';
 const n=await page();assert.equal(n.settingsButton.dataset.update,'yes');
 opt.corrupt=true;await n.updateApply.onclick();
 assert.equal(opt.reloads,0);assert.match(n.updateStatus.textContent,/installError/);
 assert.equal(n.settingsButton.dataset.update,'yes');
 assert.ok(!maps.get('mediathek-ipad-shell-180').has(scope+'.installed-shell'));
 opt.network=false;const offline=await page();assert.equal(offline.settingsButton.dataset.update,'yes');
 opt.network=true;opt.corrupt=false;
 const p=n.updateApply.onclick();assert.ok(n.updateApply.disabled);await n.updateApply.onclick();await p;
 assert.equal(opt.reloads,1);
 assert.match(await (await read('')).text(),/id="appVersion">1.17.1/);
 for(const name of Object.keys(current.files))assert.ok((await read(name)).ok);
 const after=await page(opt.version);assert.equal(after.settingsButton.dataset.update,'no');
 assert.equal(after.updateStatus.textContent,'noUpdate');assert.deepEqual([...storage],[['mediathek.pin','test'],['mediathek.sort','old'],['mediathek.lastSource','test-id']]);
});
