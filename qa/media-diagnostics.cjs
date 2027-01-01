// Optional QA-B014 investigation. Run in a fresh qa/prepare.py output directory.
// Keep the original B013/B014 test and the release gate independent of this probe.
const fs=require('node:fs'),{spawnSync}=require('node:child_process');
const log=entry=>console.log(JSON.stringify(entry));

async function probe(local){
 const {start}=require('./lab.cjs');
 let crashed=false,errors=0,rejections=0,env;
 try{
  env=await start(process.cwd(),local,async page=>{
   page.on('crash',()=>{crashed=true;log({event:'crash'})});
   page.on('pageerror',()=>{errors++;log({event:'pageerror'})});
   await page.exposeFunction('mediaSample',sample=>{
    if(sample.event==='unhandledrejection')rejections++;
    log(sample);
   });
   await page.addInitScript(()=>{
    window.addEventListener('unhandledrejection',()=>void window.mediaSample({event:'unhandledrejection'}));
   });
  });
  log({event:'browser',version:env.version});
  const clean=await env.p.evaluate(async()=>{
   const wait=ms=>new Promise(r=>setTimeout(r,ms));
   const live=new Set(),create=URL.createObjectURL,revoke=URL.revokeObjectURL;
   URL.createObjectURL=file=>{const url=create(file);live.add(url);return url};
   URL.revokeObjectURL=url=>{live.delete(url);revoke(url)};
   async function sample(event,cycle){
    const previews=document.querySelectorAll('.inline-preview').length;
    const player=!!lab.state.currentVideo;
    await window.mediaSample({event,cycle,previews,player,blobs:live.size,
     domElements:document.querySelectorAll('*').length,videoElements:document.querySelectorAll('video').length,
     jsHeapBytes:performance.memory?.usedJSHeapSize??null});
    return !live.size && !previews && !player;
   }
   await lab.addFiles([movie('A/a.mp4'),movie('B/b.mp4')]);
   for(let i=0;i<150&&!lab.state.items.every(v=>v.verified);i++)await wait(40);
   if(lab.state.items.length!==2||!lab.state.items.every(v=>v.poster))throw Error('thumbnails');
   await sample('baseline',0);
   for(let i=0;i<20;i++){
    const item=lab.state.items[i%2];
    lab.selectRoot(item.root);
    const img=document.querySelector('.artwork');
    lab.startInlinePreview(item,img);await wait(50);
    if(!img.querySelector('video'))throw Error('preview');
    lab.stopInlinePreview();lab.openPlayer(item);await wait(60);
    if(lab.state.currentVideo!==item)throw Error('player');
    lab.closePlayer();
    await sample('closed',i+1);
   }
   await wait(300);
   return sample('final',20);
  });
  if(!clean)throw Error('resources');
 }catch(error){
  const reason=['thumbnails','preview','player','resources'].find(key=>error.message.endsWith('Error: '+key)||error.message===key);
  log({event:'failure',reason:reason||(crashed?'crash':env?'evaluation':'startup')});
  process.exitCode=env||crashed?1:2;
 }finally{
  if(env)try{await env.finish()}catch{log({event:'cleanup-or-page-error'});process.exitCode=1}
  if(errors||rejections||crashed)process.exitCode=1;
 }
}

async function run(){
 const {chromium}=require('playwright');
 for(const name of ['dist/index.html','local.html','color.mp4'])fs.accessSync(name);
 const meta={event:'environment',node:process.version,platform:process.platform,
  version:JSON.parse(fs.readFileSync('dist/version.json')).version,playwright:require('playwright/package.json').version};
 log(meta);
 try{
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--disable-dev-shm-usage','--disable-gpu']});
  await browser.close();
 }catch{
  log({status:'BLOCKED',reason:'chromium-launch',attempts:0});
  process.exitCode=2;return;
 }
 for(const variant of ['Web','HTML']){
  let firstFailure=null;
  for(let attempt=1;attempt<=10;attempt++){
   const result=spawnSync(process.execPath,[__filename,'--probe',variant],{timeout:45000,encoding:'utf8',killSignal:'SIGKILL'});
   const trace=(result.stdout||'').trim().split('\n').filter(Boolean).map(line=>{
    try{return JSON.parse(line)}catch{return {event:'invalid-output'}}
   });
   const complete=trace.some(s=>s.event==='final'&&s.cycle===20)&&trace.filter(s=>s.event==='closed').length===20;
   const status=result.error||result.status===2?'BLOCKED':result.status===0&&complete?'PASS':'FAIL';
   if(status!=='PASS'){firstFailure??=attempt;process.exitCode=1}
   log({variant,attempt,status,firstFailure,signal:result.signal,timeout:result.error?.code==='ETIMEDOUT',trace});
  }
 }
}
if(process.argv[2]==='--probe')probe(process.argv[3]==='HTML').catch(()=>{process.exitCode=2});
else run().catch(()=>{log({status:'BLOCKED',reason:'setup'});process.exitCode=2});
