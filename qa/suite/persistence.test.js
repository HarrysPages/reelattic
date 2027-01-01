import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {catalogRecord} from '../dist/catalog-model.js';

// A deterministic IndexedDB double exercises the application's storage code in Node;
// it does not claim to emulate or test Safari's IndexedDB implementation.
function fakeIndexedDB() {
  const data=new Map();let created=false,abortWrite=false;
  const db={
    objectStoreNames:{contains:()=>created},createObjectStore(){created=true;},
    transaction(store,mode){
      const tx={abort(){aborted=true;}};const ops=[];let reading=false,aborted=false;
      if(mode==='readwrite' && abortWrite){aborted=true;abortWrite=false;}
      tx.objectStore=()=>({
        getAll(){reading=true;const req={};setTimeout(()=>{req.result=[...data.values()];req.onsuccess?.();tx.oncomplete?.();},0);return req;},
        get(key){
          const req={};
          queueMicrotask(()=>{if(!aborted){req.result=structuredClone(data.get(key));req.onsuccess?.();}});
          return req;
        },
        put(value){ops.push(()=>data.set(value.key,structuredClone(value)));},
        delete(key){ops.push(()=>data.delete(key));},
        clear(){ops.push(()=>data.clear());}
      });
      setTimeout(()=>{if(reading)return;if(aborted)return tx.onabort?.();for(const op of ops)op();tx.oncomplete?.();},0);
      return tx;
    }
  };
  return {data,abortNextWrite(){abortWrite=true;},open(){const req={result:db};setTimeout(()=>{if(!created)req.onupgradeneeded?.();req.onsuccess?.();},0);return req;}};
}
function makeStore(db){
  const src=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
  const start=src.indexOf('const persistence = (() => {');
  const end=src.indexOf('const el = (tag,className,text)',start);
  assert.ok(start>=0&&end>start);
  const state={storageAvailable:null};
  const context={window:{indexedDB:db},indexedDB:db,state,catalogRecord,Promise,console,setTimeout,clearTimeout};
  const store=vm.runInNewContext(src.slice(start,end)+'\npersistence;',context);
  return {store,state};
}
function sample(key){return {key,root:'Filme',folder:'Filme/A',folderName:'A',name:'eins',fileName:'eins.mov',size:42,lastModified:5,duration:31,poster:'data:image/jpeg;base64,abc',file:{bytes:'private'},url:'blob:secret'};}

test('Katalog kann Metadaten und Vorschaubild ohne Video in neuer Instanz wiederherstellen',async()=>{
  const fake=fakeIndexedDB();const a=makeStore(fake);const item=sample('k');
  assert.equal(await a.store.save(item),true);
  const b=makeStore(fake);const records=await b.store.load();
  assert.equal(records.length,1);assert.equal(records[0].name,'eins');assert.equal(records[0].poster,item.poster);
  assert.equal('file' in records[0],false);assert.equal('url' in records[0],false);
});
test('Löschen wartet auf vorangegangene Schreibvorgänge und belebt Einträge nicht wieder',async()=>{
  const fake=fakeIndexedDB();const {store}=makeStore(fake);
  const save=store.saveMany([sample('a'),sample('b')]);const clear=store.clear();
  assert.equal(await save,true);assert.equal(await clear,true);assert.deepEqual(await store.load(),[]);
});
test('Fehlender Zugriff auf IndexedDB wird gemeldet',async()=>{
  const source=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
  const start=source.indexOf('const persistence = (() => {'),end=source.indexOf('const el = (tag,className,text)',start);
  const state={storageAvailable:null};const store=vm.runInNewContext(source.slice(start,end)+'\npersistence;',{window:{},state,catalogRecord,Promise});
  const values=await store.load();assert.equal(values.length,0);assert.equal(state.storageAvailable,false);assert.equal(await store.save(sample('c')),false);
});
test('Aktualisierung speichert neue und entfernt bestätigte Katalogeinträge gemeinsam',async()=>{
 const db=fakeIndexedDB(),{store}=makeStore(db);
 await store.saveMany([sample('alt'),sample('andererOrdner')]);
 await store.saveMany([sample('neu')],['alt']);
 assert.deepEqual((await store.load()).map(r=>r.key).sort(),['andererOrdner','neu']);
});
test('Verschiedene Wiedergabepositionen werden je Film ohne Video im simulierten IndexedDB gespeichert',async()=>{
 const db=fakeIndexedDB(),{store}=makeStore(db);
 const a={...sample('A'),position:31.6},b={...sample('B'),position:20};
 await store.saveMany([a,b]);a.position=0;await store.save(a);
 const records=await makeStore(db).store.load();
 assert.deepEqual(records.map(x=>x.position),[0,20]);
 assert.ok(records.every(x=>!('file' in x)&&!('url' in x)));
});
