// Run with node --test qa/catalog.mjs. No files or browser data are required.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogRecord,restoreRecord,catalogKey,compareCatalogVideos} from '../catalog-model.js';
const collator=new Intl.Collator('de',{numeric:true});
const items=[
  {fileName:'A.mp4',duration:35,lastModified:0},
  {fileName:'B.mp4',duration:71,lastModified:10,addedAt:30,watchedAt:1},
  {fileName:'C.mp4',duration:35,lastModified:5,addedAt:40},
  {fileName:'D.mp4',duration:NaN,lastModified:5,addedAt:40,watchedAt:3}
];
for(const [mode,order] of Object.entries({
  name:'ABCD',reverse:'DCBA',date:'BCDA',old:'CDBA',recent:'DBAC',added:'CDBA',short:'ACBD',long:'BACD'
})){
  test('RA-006 '+mode,()=>{
    const result=items.slice().reverse().sort((a,b)=>compareCatalogVideos(a,b,mode,collator));
    assert.equal(result.map(i=>i.fileName[0]).join(''),order);
  });
}
test('RA-013 old records do not get fake dates or hearts',()=>{
  const row=restoreRecord({root:'R',folder:'R/A',name:'Clip',key:'old'},'id');
  assert.equal(row.favorite,false);
  assert.equal(row.watchedAt,null);
  assert.equal(row.addedAt,null);
});
test('RA-013 distinct local IDs and metadata round trip, no video copy',()=>{
  const key=(source,path)=>catalogKey('R','R/'+path,'Clip.mov',source);
  assert.equal(new Set([key('a','1'),key('a','2'),key('b','1')]).size,3);
  const item={key:key('a','1'),sourceId:'a',root:'R',folder:'R/1',name:'Clip',
    fileName:'Clip.mov',favorite:true,addedAt:3,watchedAt:6,file:{data:'private'},url:'blob:private'};
  const record=catalogRecord(item);
  assert.equal('file' in record,false);
  assert.equal('url' in record,false);
  const again=restoreRecord(record,'next');
  for(const key of ['favorite','watchedAt','addedAt','key'])assert.equal(again[key],item[key]);
});
