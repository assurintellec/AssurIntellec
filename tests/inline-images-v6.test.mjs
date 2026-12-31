import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../cloudflare-worker/src/index.js',import.meta.url),'utf8');
const context=vm.createContext({});
const fn=vm.runInContext(src.slice(src.indexOf('function normalizeInlineImages('),src.indexOf('async function fetchInlineLogo('))+'\nnormalizeInlineImages',context);
test('Footer image validation retains the total cap and rejects oversized, duplicate or unknown items',()=>{
 const icons=['instagram','facebook','linkedin','youtube','whatsapp_channel','telegram','threads','x','google'];
 const make=(name,n)=>({cid:'assur_social_'+name,contentType:'image/png',base64:'iVBORw0KGgo'.padEnd(n,'A')});
 assert.equal(fn(icons.map(k=>make(k,12000))).length,9);
 assert.throws(()=>fn(icons.map(k=>make(k,12004))),/Invalid/);
 assert.throws(()=>fn([make('x',13004)]),/Invalid/);
 assert.throws(()=>fn([make('x',120),make('x',120)]),/Invalid/);
 assert.throws(()=>fn([make('other',120)]),/Invalid/);
});
