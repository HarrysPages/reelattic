// Hashes of the three locally resized versions of the approved RA-019 artwork.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=file=>readFileSync(new URL('../'+file,import.meta.url));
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
 const icon=read('icon-180.png').toString('base64');
 for(const rel of ['icon','apple-touch-icon']){
  assert.ok(html.includes('rel="'+rel+'" href="data:image/png;base64,'+icon+'"'));
 }
});
