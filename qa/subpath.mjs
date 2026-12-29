import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,readdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {once} from 'node:events';
const file=name=>readFileSync(new URL('./dist/'+name,import.meta.url));
test('Echte HTTP-Abrufe über Loopback, dann simulierte Offline-Antworten nach Serverstopp',async t=>{
 const allowed=new Set(readdirSync(new URL('./dist/',import.meta.url)));
 const server=createServer((req,res)=>{
   if(!req.url.startsWith('/reelattic/')){res.writeHead(404);res.end();return;}
   const name=req.url.slice('/reelattic/'.length);
   if(!allowed.has(name)){res.writeHead(404);res.end();return;}
   res.end(file(name));
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
 const scope='http://127.0.0.1:'+server.address().port+'/reelattic/';
 const handlers={},storage=new Map();
 const self={registration:{scope},location:new URL(scope),addEventListener:(k,v)=>handlers[k]=v,clients:{claim(){}},skipWaiting(){}};
 const cache={async addAll(requests){
   for(const req of requests){
    const res=await fetch(req);
    assert.ok(res.ok);
    storage.set(req.url,Buffer.from(await res.arrayBuffer()));
   }
 },match:url=>storage.get(url),keys:()=>Array.from(storage.keys(),url=>({url}))};
 const caches={open:async()=>cache,keys:async()=>[]};
 const sw=await fetch(scope+'sw.js');
 vm.runInNewContext(await sw.text(),{self,caches,URL,Request,fetch});
 const run=(type,data={})=>new Promise((yes,no)=>handlers[type]({...data,waitUntil:p=>p.then(yes,no)}));
 await run('install');await run('activate');
 await new Promise(resolve=>server.close(resolve));
 assert.equal(storage.size,15);
 let check;
 const checkReady=()=>run('message',{data:'check-180',ports:[{postMessage:msg=>check=msg}]});
 await checkReady();assert.equal(check,'mediathek-ready-180');
 function get(url,method='GET'){
   let response;handlers.fetch({request:{url,method},respondWith:p=>response=p});return response;
 }
 for(const name of allowed){
   if(name.endsWith('.mp4')){assert.equal(get(scope+name),undefined);continue;}
   if(name!=='sw.js' && name!=='version.json')assert.deepEqual(await get(scope+name),file(name));
 }
 assert.deepEqual(await get(scope),file('index.html'));
 assert.deepEqual(await get(scope+'index.html?x=1'),file('index.html'));
 for(const url of ['blob:'+scope+'1',scope+'videos/A.mp4','https://example.invalid/index.html'])assert.equal(get(url),undefined);
 assert.equal(get(scope,'POST'),undefined);
 storage.delete(scope+'app.css');await checkReady();assert.equal(check,'missing');
});
test('Startseite und vollständige lokale Icon-Dateien in drei Größen',()=>{
 const manifest=JSON.parse(file('manifest.webmanifest'));
 assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'./index.html');
 for(const size of [180,192,512]){
  const png=file('icon-'+size+'.png');assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);
 }
 assert.match(file('index.html').toString(),/rel="apple-touch-icon" href=".\/icon-180\.png\?v=e3f14b37"/);
});
test('Offline-Status im simulierten Standalone-Fenster und bei fehlender Unterstützung',async()=>{
 for(const swReady of [true,false]){
  const note={},status={};
  class MessageChannel {constructor(){this.port1={close(){}};this.port2={reply:data=>this.port1.onmessage({data})};}}
  const location=new URL('http://127.0.0.1:48162/reelattic/index.html');
  const controller={scriptURL:new URL('sw.js',location).href,postMessage:(msg,ports)=>ports[0].reply('mediathek-ready-180')};
  const navigator={language:"de",standalone:true,serviceWorker:{getRegistration:async()=>({active:controller}),controller,ready:Promise.resolve()}};
  vm.runInNewContext(file('languages.js').toString()+'\n'+file('offline.js').toString(),{location,window:{isSecureContext:swReady},MessageChannel,URL,navigator,document:{documentElement:{},querySelectorAll:()=>[],getElementById:id=>id==='installNote'?note:status},setTimeout:()=>0,clearTimeout(){}});
  await new Promise(r=>setImmediate(r));
  assert.match(status.textContent,swReady?/Offline bereit/:/nicht bestätigt/);
 }
});
