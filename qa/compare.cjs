const {start}=require('./lab.cjs'),assert=require('node:assert/strict'),fs=require('node:fs');
async function profile(root,local){
 const {p,version,finish}=await start(root,local);
 try{
 return await p.evaluate(async version=>{
  const {state:s}=lab,all=[];
  for(const root of ['A','B']){
   for(let i=1;i<=61;i++)all.push(movie(root+'/Film'+i+'.mp4',i));
   all.push(movie(root+'/Teil/F.mp4'));
  }
  const startup=performance.now();
  await lab.addFiles(all);
  const canvas=document.createElement('canvas');canvas.getContext('2d').fillRect(0,0,50,50);const poster=canvas.toDataURL('image/jpeg');
  for(const item of s.items)Object.assign(item,{poster,verified:true,duration:40});
  const settle=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
  await settle();
  if(s.items.length!==124)throw Error('catalog size');
  if(s.items.length!==124)throw Error('catalog');
  const times={initial:[Math.round((performance.now()-startup)*10)/10]},order=[],calls=[];
  await new Promise(r=>setTimeout(r,500));
  for(const root of ['A','B']){
   const {sourceId}=s.items.find(i=>i.root===root);
   lab.sessionFolders.set(sourceId,{name:root,async *values(){
    calls.push(root);
    for(const entry of all.filter(e=>e.relative.startsWith(root+'/')&&e.relative.split('/').length===2))
     yield {kind:'file',name:entry.file.name,getFile:()=>entry.file};
    yield {name:'Teil',kind:'directory',async *values(){yield {kind:'file',name:'F.mp4',getFile:()=>all.find(e=>e.relative.startsWith(root+'/Teil/')).file}}};
   }});
  }
  const done=async()=>{while(lab.busy)await settle()};
  document.querySelector('#refreshButton').click();await done();lab.pull();await done();
  if(calls.join('')!=='ABAB')throw Error('refresh '+calls);
  for(const mode of ['reverse','date','old','recent','added','short','long','name']){
   lab.setSort(mode);order.push(lab.libraryIndex().grouped.get('A').map(i=>i.name).join());
  }
  const measure=async(k,fn)=>{
   const t=performance.now();fn();await settle();
   (times[k]??=[]).push(Math.round((performance.now()-t)*10)/10);
  };
  for(let n=0;n<11;n++){
   await measure('overview',()=>lab.render());
   if(document.querySelector('[data-folder="A"]').children.length!==61)throw Error('limit');
   await measure('search',()=>{s.query='Film3';lab.render()});
   if(document.querySelector('.video-grid').children.length!==22)throw Error('search');
   s.query='xyz';lab.render();if(document.querySelector('#noResults').hidden)throw Error('empty');
   s.query='';lab.render();
   await measure('filter',()=>lab.openFolder('A'));
   await measure('sort',()=>lab.setSort(n%2?'name':'reverse'));
   lab.goBack();
   await measure('source',()=>lab.selectRoot('B'));
   lab.openPlayer(s.items.find(i=>i.root==='B'));await settle();
   await measure('return',()=>lab.closePlayer());
   if(s.root!=='B'||s.currentVideo)throw Error('return');
   lab.goBack();
  }
  document.querySelector('#viewButton').click();
  if(![...document.querySelectorAll('.video-list')].some(l=>l.children.length===61))throw Error('list');
  return {version,calls,times,order};
 },version);
 }finally{await finish()}
}
(async()=>{
 for(const local of [false,true]){
  const out=await profile(process.argv[2],local);
  for(let n=1;n<Number(process.argv[4]||1);n++){
   const repeat=await profile(process.argv[2],local);
   assert.deepEqual(out.order,repeat.order);
   for(const k of Object.keys(out.times))out.times[k].push(...repeat.times[k]);
  }
  fs.writeFileSync(process.argv[3]+(local?'-html':'-web')+'.json',JSON.stringify(out,null,1));
 }
})().catch(e=>{console.error(e);process.exitCode=1});
