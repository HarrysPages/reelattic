const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
// Only modifies disposable copies. Same adapter on both sides of the comparison.
const adapter=`
globalThis.lab={state,addFiles,planImport,store,persistence,autoConnect,requestRefresh,sessionFolders,storedFolders,
 selectRoot,setSort,openFolder,goBack,render,openPlayer,closePlayer,toggleFavorite,showActions,libraryIndex,startInlinePreview,stopInlinePreview,
 get busy(){return !!state.scanning||typeof importJob!=='undefined'&&!!importJob},
 get pending(){return favoriteWrites.size},get connecting(){return connecting},
 get project(){return typeof projectView==='function'?projectView:null},
 async records(){return persistence.load()},
 pull(){
  window.scrollTo(0,0);
  for(const [type,y] of [['touchstart',200],['touchmove',320],['touchend',325]]){
   const f=new Touch({identifier:4,target:document.body,clientX:240,clientY:y});
   document.body.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches:type==='touchend'?[]:[f],changedTouches:[f]}));
  }
 }
};`;
async function start(root,local,setup,plain=false){
 const tmp=fs.mkdtempSync(path.join(process.cwd(),'lab-'));
 fs.cpSync(path.join(root,'dist'),tmp,{recursive:true});
 if(!plain)fs.appendFileSync(tmp+'/app.js',adapter);
 const html=fs.readFileSync(path.join(root,'local.html'),'utf8');
 const end=html.lastIndexOf('</script>');
 fs.writeFileSync(tmp+'/index-local.html',plain?html:html.slice(0,end)+adapter+html.slice(end));
 const server=http.createServer((req,res)=>{
  const n=path.basename(req.url.split('?')[0])||'index.html';
  if(!/^[a-zA-Z0-9._-]+$/.test(n)||!fs.statSync(tmp+'/'+n,{throwIfNoEntry:false})?.isFile()){res.writeHead(404);res.end();return}
  res.setHeader('content-type',({js:'text/javascript',html:'text/html',css:'text/css',json:'application/json',png:'image/png',webmanifest:'application/manifest+json'})[n.split('.').pop()]||'application/octet-stream');
  res.end(fs.readFileSync(tmp+'/'+n));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--disable-dev-shm-usage','--disable-gpu']});
 const ctx=await browser.newContext({locale:'de-DE',hasTouch:true,viewport:{width:1024,height:768},serviceWorkers:'block'});
 const p=await ctx.newPage(),errors=[];
 p.setDefaultTimeout(7500);
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 ctx.on('request',r=>{if(/^https?:/.test(r.url())&&(local||!r.url().startsWith(origin+'/')))errors.push('external')});
 await p.addInitScript(bytes=>{
  window.__hits=new Set();window.__cov=id=>__hits.add(id);
  const clip=Uint8Array.from(atob(bytes),c=>c.charCodeAt(0));
  window.movie=(relative,stamp=100)=>({file:new File([clip],relative.split('/').pop(),{type:'video/mp4',lastModified:stamp}),relative});
 },fs.readFileSync(path.join(root,'color.mp4')).toString('base64'));
 if(setup)await setup(p);
 const hits=new Set();
 const save=async()=>{for(const id of await p.evaluate(()=>[...__hits]))hits.add(id)};
 const load=async()=>{await p.waitForFunction(raw=>raw?!document.querySelector('#refreshButton').disabled:window.lab&&!lab.state.restoring,plain)};
 const reload=async()=>{await save();await p.reload();await load()};
 async function finish(){
  try{await p.waitForTimeout(120);await save();if(hits.size)fs.writeFileSync('hits-'+path.basename(tmp)+'.json',JSON.stringify([...hits]));assert.deepEqual(errors,[])}
  finally{await browser.close();server.close();fs.rmSync(tmp,{recursive:true})}
 }
 try{await p.goto(local?'file://'+tmp+'/index-local.html':origin+'/');await load()}
 catch(e){await finish();throw e}
 return {p,reload,finish,version:browser.version()};
}
module.exports={start};
