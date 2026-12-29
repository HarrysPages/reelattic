// Hashes of the three locally resized versions of the approved RA-019 artwork.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const tabs={
  "filmstreifen-16.png": "81d503e6e6f3a2eed430a5523c5f923beafc414337d26e005fe72a4dddfaf8d0",
  "filmstreifen-32.png": "e1eb03ebc301454867ec31f0733dd1b9b40e921ff96c2715a271c18046dd900d",
  "filmstreifen-48.png": "e518cff7b0d40c97e6766f0a9e06c49e908a2efd979e5cfa652e4e06195d3dff",
  "filmstreifen-64.png": "0fe37edcbb1fcd30e28022be4ed1972d342a293ac259ff8b409fce0356ad09cd"
};
const approved={
  180:'e3f14b378dcecee299486cd7f44818cd3b918260699bb6a4cacccff4b78f167b',
  192:'f73030ae71617ae2c0e7feb76355003790b390e5a8e8145d1c7f4976c9c1b8e9',
  512:'1de885373bd0213ce5d47d1c6d14bdc6678b42226bc59ba2fb88e2be62370459'
};
test('RA-019 · approved icon sizes and shell references',()=>{
 const assets=JSON.parse(read('version.json')).files;
 for(const [size,expected] of Object.entries(approved)){
  const name='icon-'+size+'.png',bytes=read(name);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),expected);
  assert.equal(assets[name],expected);
  for(const offset of [16,20])assert.equal(bytes.readUInt32BE(offset),Number(size));
 }
 for(const [name,hash] of Object.entries(tabs)){
  const bytes=read(name),n=Number(name.match(/\d+/)[0]);
  assert.equal(assets[name],hash);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
  for(const off of [16,20])assert.equal(bytes.readUInt32BE(off),n);
  assert.ok(read('index.html').includes('rel="icon" href="./'+name+'" sizes="'+n+'x'+n+'"'));
 }
 const icons=JSON.parse(read('manifest.webmanifest')).icons;
 assert.deepEqual(icons.map(i=>[i.src,i.sizes]),[192,512].map(n=>['./icon-'+n+'.png?v='+approved[n].slice(0,8),n+'x'+n]));
 const page=read('index.html').toString();
 const manifest=JSON.parse(read('manifest.webmanifest'));
 assert.equal(manifest.id,'./');
 assert.equal(manifest.start_url,'./index.html');
 assert.ok(page.includes('rel="manifest" href="./manifest.webmanifest?v='+assets['manifest.webmanifest'].slice(0,8)+'"'));
 assert.ok(page.includes('rel="icon" href="./icon-192.png?v='+approved[192].slice(0,8)+'"'));
 assert.ok(page.includes('rel="apple-touch-icon" href="./icon-180.png?v='+approved[180].slice(0,8)+'"'));
});
if(process.argv[2])test('RA-019 · embedded personal edition',()=>{
 const html=readFileSync(process.argv[2],'utf8');
 assert.doesNotMatch(html,/<link rel="manifest"|<link rel="(?:icon|apple-touch-icon)" href="(?!data:)/);
 for(const name of Object.keys(tabs)){
  assert.ok(html.includes('rel="icon" href="data:image/png;base64,'+read(name).toString('base64')+'"'));
 }
 const icon=read('icon-180.png').toString('base64');
 for(const rel of ['icon','apple-touch-icon']){
  assert.ok(html.includes('rel="'+rel+'" href="data:image/png;base64,'+icon+'"'));
 }
});
