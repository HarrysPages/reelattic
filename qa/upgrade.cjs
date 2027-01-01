const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs'),url=require('node:url');
let basedir,requests=[],errors=[],browser,page,origin;
const server=http.createServer((req,res)=>{
 let name=new URL(req.url,'http://localhost/').pathname.slice('/reelattic/'.length)||'index.html';
 requests.push(req.method+' '+req.url);
 if(!/^[a-z0-9.-]+$/.test(name)||!fs.existsSync(basedir+'/'+name)){res.writeHead(404);res.end();return}
 let t={js:'text/javascript',json:'application/json',html:'text/html',css:'text/css',mp4:'video/mp4',png:'image/png',webmanifest:'application/manifest+json'}[name.split('.').pop()];
 res.writeHead(200,{'Content-Type':t+'; charset=utf-8','Cache-Control':'no-store'});res.end(fs.readFileSync(basedir+'/'+name));
});
async function open(dir,local=false){
 if(page)await page.context().close();
 requests=[];errors=[];basedir=dir;
 const ctx=await browser.newContext({locale:'de-DE',colorScheme:'light',viewport:{width:1363,height:800}});
 page=await ctx.newPage();page.setDefaultTimeout(4800);
 ctx.on('request',r=>{if(/^https?:/.test(r.url())&&(!r.url().startsWith(origin)||local))errors.push(r.url())});
 page.on('pageerror',e=>{errors.push(e.message);console.log('JS error',e.message)});
 await page.goto(local?url.pathToFileURL(path.resolve(dir)).href:origin);
 await page.waitForFunction(()=>!document.querySelector('#refreshButton').disabled);
 if(!local)await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
}
const click=selector=>page.locator(selector).first().click(),show=sel=>page.locator(sel).first().isVisible(),chips=()=>page.locator('#chips button').allTextContents();
const before=process.argv[2],after=process.argv[3];
async function snapshot(){
 return page.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('mediathek-lokal-katalog-v1');
  req.onsuccess=()=>{
   const db=req.result,x=db.transaction('videos').objectStore('videos').getAll();
   x.onsuccess=()=>{db.close();resolve([localStorage['mediathek.sort'],x.result.map(r=>[r.key,r.sourceId,r.folder,r.position,r.favorite])])};
   x.onerror=reject;
  };
 }));
}
async function run(local){
 const target=path.resolve(after,'../swap-'+process.pid+'.html');
 if(local)fs.copyFileSync(before+'/local.html',target);
 await open(local?target:before+'/dist',local);
 await page.evaluate(async()=>{
  const data=new DataTransfer();
  for(const name of ['A','B']){
   const file=new File(['synthetic'],'F.mp4',{type:'video/mp4',lastModified:700});
   Object.defineProperty(file,'webkitRelativePath',{value:name+'/Ort/F.mp4'});
   data.items.add(file);
  }
  const input=document.querySelector('#folderInput');input.files=data.files;input.dispatchEvent(new Event('change'));
 });
 await page.waitForSelector('.movie-more');await click('.movie-more');await click('#actionFavorite');
 await page.waitForSelector('#movieActions',{state:'hidden'});await click('#sortButton');await click('#sortAdded');
 await page.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('mediathek-lokal-katalog-v1');
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction('videos','readwrite'),os=tx.objectStore('videos'),x=os.getAll();
   x.onsuccess=()=>x.result.forEach((v,i)=>os.put({...v,position:11+i}));
   tx.oncomplete=()=>{db.close();resolve()};tx.onabort=reject;
  };
 }));
 const original=await snapshot();
 assert.equal(original[0],'added');assert.equal(original[1].length,2);
 assert.equal(original[1].filter(r=>r[4]).length,1);assert.notEqual(original[1][0][1],original[1][1][1]);
 if(local){
  fs.copyFileSync(after+'/local.html',target);await page.reload();
 }else{
  basedir=after+'/dist';await click('#settingsButton');await click('#updateCheck');await page.waitForSelector('#updateApply');
  await Promise.all([page.waitForNavigation(),click('#updateApply')]);
 }
 await page.waitForFunction(()=>document.querySelector('#settingsDialog').textContent.includes('1.16.2')&&!document.querySelector('#refreshButton').disabled);
 assert.deepEqual(await snapshot(),original);
 if(!local)await page.waitForSelector('#offlineStatus[data-ready="yes"]',{state:'attached',timeout:13000});
 await page.context().setOffline(true);await page.reload();await page.waitForSelector('.favorite-shelf');
 assert.deepEqual(await snapshot(),original);
 assert.equal(await page.locator('.favorite-shelf .video-card').count(),1);
 const icons=await page.evaluate(async()=>Promise.all([...document.querySelectorAll('link[rel="icon"]')].map(async link=>{
  const img=new Image();img.src=link.href;await img.decode();return img.naturalWidth;
 })));
 assert.deepEqual(icons.sort((a,b)=>a-b),[16,32,48,64,local?180:192]);
 assert.deepEqual(errors,[]);
 console.log(local?'HTML':'Web','1.16.1 → 1.16.2 offline, 2 sources, sort, heart, progress PASS');
 if(local)fs.unlinkSync(target);
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port+'/reelattic/';
 browser=await require('playwright').chromium.launch({executablePath:process.env.CHROME,args:['--disable-dev-shm-usage','--disable-gpu']});
 try{await run(false);await run(true)}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
