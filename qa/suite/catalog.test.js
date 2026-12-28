import test from 'node:test';
import assert from 'node:assert/strict';
import {isVideo,pathParts,collectFolders,matchItems,formatTime,makePreviewSegments} from '../dist/catalog-model.js';

test('erkennt Formate anhand MIME-Typ oder Dateiendung',()=>{
  assert.equal(isVideo({name:'clip.MOV',type:''}),true);
  assert.equal(isVideo({name:'clip.mp4',type:'application/octet-stream'}),true);
  assert.equal(isVideo({name:'photo.jpg',type:'image/jpeg'}),false);
});
test('Ordnerstruktur aus relativen Pfaden und Dateiauswahl als Fallback',()=>{
  assert.deepEqual(pathParts('Familie/Urlaub/Tag/film.mov','Auswahl'),{root:'Familie',folder:'Familie/Urlaub/Tag',folderName:'Tag'});
  assert.deepEqual(pathParts('','Dateiauswahl 1'),{root:'Dateiauswahl 1',folder:'Dateiauswahl 1',folderName:'Dateiauswahl 1'});
});
test('Ordner inklusive Vorfahren, dedupliziert und sortiert',()=>{
  const folders=collectFolders([{folder:'Filme/A/B'},{folder:'Filme/A/C'},{folder:'Filme/A/B'}]).map(x=>x.path);
  assert.deepEqual(folders,['Filme','Filme/A','Filme/A/B','Filme/A/C']);
});
test('Suche berücksichtigt Unterordner, aber keine ähnlich beginnenden Pfade',()=>{
  const files=[{name:'Sommer',root:'R',folder:'R/A'},{name:'Sommer',root:'R',folder:'R/A/B'},{name:'Sommer',root:'R',folder:'R/ABC'}];
  assert.equal(matchItems(files,'R','R/A','sommer').length,2);
  assert.equal(matchItems(files,'R','R/A','').length,1);
  assert.equal(matchItems(files,'X',null,'').length,0);
});
test('Fünf Vorschau-Ausschnitte sind innerhalb des Videos',()=>{
  for(const duration of [2,14,100]){
    const clips=makePreviewSegments(duration);assert.equal(clips.length,5);
    for(const clip of clips){assert.ok(clip.start>=0);assert.ok(clip.start+clip.duration<=duration+1e-10);}
    assert.ok(Math.abs(clips.at(-1).start+clips.at(-1).duration-duration)<1e-10);
  }
  assert.deepEqual(makePreviewSegments(NaN),[]);assert.deepEqual(makePreviewSegments(0),[]);
});
test('Laufzeiten werden für Minuten und Stunden ausgegeben',()=>{
  assert.equal(formatTime(65),'1:05');assert.equal(formatTime(3661),'1:01:01');assert.equal(formatTime(NaN),'–:––');
});

test('Katalog speichert Metadaten und Bild, aber weder Video-Objekt noch URL', async()=>{
  const {catalogKey,catalogRecord,restoreRecord}=await import('../dist/catalog-model.js');
  const item={key:catalogKey('Filme','Filme/A','eins.mov'),root:'Filme',folder:'Filme/A',folderName:'A',name:'eins',fileName:'eins.mov',size:42,lastModified:7,duration:31,poster:'data:image/jpeg;base64,abc',file:{privateVideoBytes:'not allowed'},url:'blob:private'};
  const record=catalogRecord(item);
  assert.equal('file' in record,false);assert.equal('url' in record,false);
  assert.equal(JSON.stringify(record).includes('privateVideoBytes'),false);
  const restored=restoreRecord(record,'new-id');
  assert.equal(restored.file,null);assert.equal(restored.url,null);assert.equal(restored.poster,item.poster);
});
test('K06/K07 · Kandidatenvergleich berücksichtigt Metadaten, Katalogschlüssel die Quellen-ID',async()=>{
 const {stamp,catalogKey}=await import('../dist/catalog-model.js');
 const file={name:'eins.mov',size:42,lastModified:7};
 const item={fileName:'eins.mov',size:42,lastModified:7};
 assert.equal(stamp(file),stamp(item));
 assert.notEqual(stamp(file),stamp({...item,lastModified:11}));
 assert.notEqual(stamp(file),stamp({...item,size:41}));
 assert.notEqual(stamp(file),stamp({...file,name:'zwei.mov'}));
 assert.notEqual(catalogKey('A','A/C','x.mov','eins'),catalogKey('A','A/C','x.mov','zwei'));
 assert.equal(catalogKey('A','A/C','x.mov','eins'),catalogKey('A (2)','A (2)/C','x.mov','eins'));
});
