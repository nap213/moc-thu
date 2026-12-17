import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as core from '../public/illustrations-core.js';
import {illustrationBytes,validatePlacement} from '../lib/illustrations.js';
import {wordsOf,pageOffsets} from '../public/readalong-core.js';
const id='81a51dfc-0461-440f-aec0-8054febdb324',bookId='test',content='CHƯƠNG 1\r\n\r\nMột đoạn văn.\n'+Array.from({length:100},(_,i)=>'chữ'+i).join(' ')+'\nHết.';
const p=core.paragraphAnchors(content)[1],item={id,word:p.word,signature:p.signature,quote:p.quote,caption:'Minh họa'};
// Structural JPEG fixture (SOF dimensions, not a real picture).
const jpeg=Buffer.from('ffd8ffc0001108038404b003012200021101031101ffd9','hex').toString('base64');
test('paragraph coordinates match Read Along, and unique anchors survive insertion above',()=>{
  assert.equal(p.word,2);assert.equal(core.paragraphAnchors(content).at(-1).end,wordsOf(content).length);
  assert.equal(core.resolveIllustrations(content,[item]).anchored.get(p.word).id,id);
  assert.equal(core.resolveIllustrations('Mở đầu.\n'+content,[item]).anchored.get(p.word+2).id,id);
  assert.equal(core.resolveIllustrations(content.replace('Một đoạn văn.','Đã sửa.'),[item]).unplaced.length,1);
  assert.equal(core.resolveIllustrations('Thêm.\n'+content+'\nMột đoạn văn.',[item]).unplaced.length,1);
});
test('frame is 4:3, reserves caption space and refuses insufficient height',()=>{
  for(const [w,h,font] of [[320,450,17],[180,220,23],[520,800,14]]){const f=core.illustrationFrame(w,h,font,'Chú thích');assert.ok(f);assert.equal(f.width/f.height,4/3);assert.ok(f.width<w&&f.reserve<h);}
  assert.equal(core.illustrationFrame(200,95,23,'caption'),null);
});
test('validates caption, exact current paragraph and JPEG dimensions',()=>{
  assert.equal(illustrationBytes(jpeg).toString('base64'),jpeg);assert.throws(()=>illustrationBytes('AAAA'));assert.throws(()=>illustrationBytes(Buffer.from('ffd8ffc00011080001000103012200021101031101ffd9','hex').toString('base64')));
  assert.equal(validatePlacement(content,item).word,p.word);assert.throws(()=>validatePlacement(content,{...item,word:p.word+1}));assert.throws(()=>validatePlacement(content,{...item,caption:'x'.repeat(181)}));
});
const source=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
test('illustrated pagination preserves all words, no image-only page, one picture per page and captions outside text',()=>{
  const ctx=vm.createContext({normalizeVN:v=>String(v??'').normalize('NFC'),bookById:()=>({title:'Test'}),state:{currentId:bookId,prefs:{font:17},illustrationCore:core},escapeHTML:v=>String(v).replace(/</g,'&lt;'),illustrationURL:()=>'/test',getComputedStyle:()=>({paddingLeft:'0',paddingRight:'0',paddingTop:'0',paddingBottom:'0',fontSize:'17',lineHeight:'24',fontFamily:'serif',fontWeight:'400'}),$:s=>s==='#measureText'?{style:{}}:{clientWidth:250,clientHeight:400},input:content,core,item});
  vm.runInContext(source.slice(source.indexOf('  function normalizeParagraphs(content)'),source.indexOf('  function normalizeIndex(index)'))+'; fits=(paras,w,h)=>paras.reduce((n,p)=>n+Math.max(1,Math.ceil((p.match(/\\S+/gu)||[]).length/5))*24,0)<=h;',ctx);
  const pages=vm.runInContext('paginate(input,core.resolveIllustrations(input,[item]).anchored)',ctx),plain=vm.runInContext('paginate(input)',ctx);
  assert.deepEqual(Array.from(pages.flat().flatMap(wordsOf)),wordsOf(content));assert.deepEqual(Array.from(plain.flat().flatMap(wordsOf)),wordsOf(content));assert.equal(pageOffsets(pages).at(-1).end,wordsOf(content).length);
  assert.equal(pages.illustrations.size,1);const [pageIndex]=pages.illustrations.keys();assert.equal(pageOffsets(pages)[pageIndex].start,p.word);assert.ok(pages[pageIndex].some(Boolean));
  ctx.state.pages=pages;const html=vm.runInContext(`pageIllustrationHTML(${pageIndex})`,ctx);assert.match(html,/<figcaption/);assert.doesNotMatch(html,/<p[ >]/);assert.match(html,/width="1200" height="900"/);
});
// Permission tests exercise the HTTP handler with a SQL fixture that checks the
// required SQL authorization predicate. No connection to real Neon is made.
let visibility='private',table=true,queries=[];
const mock=async(strings,...params)=>{const q=strings.join('?');queries.push(q);if(q.includes('SELECT value AS book'))return [{book:{id:bookId,content,visibility},revision:'rev'}];if(q.includes('SELECT i.jpeg')||q.includes('SELECT i.id,i.word_index')){if(!table)throw Object.assign(Error('missing table'),{code:'42P01'});assert.match(q,/NOT \(b \? 'visibility'\)/);assert.match(q,/b->>'visibility'='public'/);const admin=params.at(-1);return (admin||visibility==='public')?(q.includes('SELECT i.jpeg')?[{jpeg}]:[item]):[];}if(q.includes('CREATE TABLE'))return [];if(q.includes('INSERT INTO mocthu_illustrations')||q.includes('UPDATE mocthu_illustrations')||q.includes('DELETE FROM mocthu_illustrations'))return [{id}];throw Error('Unexpected SQL: '+q);};
globalThis.__illustrationSql=mock;
registerHooks({resolve(specifier,context,next){if(specifier==='@neondatabase/serverless')return {url:'data:text/javascript,export const neon=()=>globalThis.__illustrationSql',shortCircuit:true};return next(specifier,context);}});
const {createSession}=await import('../lib/shared.js'),handler=(await import('../api/illustrations.js')).default;
process.env.DATABASE_URL='mock';process.env.ADMIN_USER='test';process.env.ADMIN_PASS='test';process.env.SESSION_SECRET='x'.repeat(32);
const cookie='mocthu_session='+createSession();
async function call(method,query={},headers={},body){let status,response,h;await handler({method,query,headers,body},{writeHead(s,heads){status=s;h=heads;return this;},end(v){response=Buffer.isBuffer(v)?v:JSON.parse(v);}});return {status,response,h};}
test('guest cannot list or download private illustrations, admin can; every response is no-store',async()=>{
  visibility='private';for(const query of [{bookId},{bookId,id}]){const denied=await call('GET',query);assert.equal(denied.status,404);assert.equal(denied.h['Cache-Control'],'private, no-store');const allowed=await call('GET',query,{cookie});assert.equal(allowed.status,200);assert.equal(allowed.h['Vercel-CDN-Cache-Control'],'no-store');if(query.id){assert.equal(allowed.h['Content-Type'],'image/jpeg');assert.ok(Buffer.isBuffer(allowed.response));}else{assert.equal(allowed.response.items.length,1);assert.ok(!('jpeg' in allowed.response.items[0]));}}
  visibility='public';assert.equal((await call('GET',{bookId,id})).status,200);visibility='private';assert.equal((await call('GET',{bookId,id})).status,404);
});
test('old installation returns an empty list without creating tables; private remains inaccessible',async()=>{
  table=false;visibility='public';queries=[];assert.deepEqual((await call('GET',{bookId})).response,{items:[]});assert.ok(!queries.some(q=>q.includes('CREATE TABLE')));visibility='private';assert.equal((await call('GET',{bookId})).status,404);assert.equal((await call('GET',{bookId,id},{cookie})).status,404);table=true;
});
test('only same-origin admin can save or remove, writes only dedicated table',async()=>{
  const data={...item,bookId,action:'save',jpeg};assert.equal((await call('POST',{}, {},data)).status,403);assert.equal((await call('POST',{}, {cookie,host:'reader.test',origin:'https://other.test'},data)).status,403);queries=[];
  assert.equal((await call('POST',{}, {cookie},data)).status,200);assert.equal((await call('POST',{}, {cookie},{...data,id:undefined})).status,200);assert.equal((await call('POST',{}, {cookie},{bookId,id,action:'remove'})).status,200);
  assert.equal((await call('POST',{}, {cookie},{...data,word:999})).status,409);assert.ok(!queries.some(q=>/UPDATE mocthu_library|DELETE FROM mocthu_audio|UPDATE mocthu_sync/.test(q)));
});
