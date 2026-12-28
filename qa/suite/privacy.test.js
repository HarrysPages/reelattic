import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const app=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
test('Anwendungscode enthält keinen Video-Upload oder Schreibzugriff',()=>{
  assert.doesNotMatch(app,/\bfetch\s*\(|XMLHttpRequest|sendBeacon|\.createWritable\s*\(|\.removeEntry\s*\(/);
  assert.match(app,/showDirectoryPicker\(\{mode:'read'\}\)/);
  assert.match(app,/URL\.createObjectURL\(file\)/);
});
test('Keine externen Skripte oder Dienste im HTML',()=>{
  assert.doesNotMatch(html,/<script[^>]+src=["']https?:/i);
  assert.match(html,/default-src 'self'/);
});
