import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {isPublicBook,visibleBooks,normalizeVisibility,PRIVATE_HEADERS} from '../lib/visibility.js';
import {splitAudioChapters} from '../lib/chapters.js';
import {readerSnapshot} from '../lib/reader-fast.js';
const books=[{id:'old',title:'Old',content:'Text'},{id:'public',title:'Public',visibility:'public',content:'Text'},{id:'private',title:'Private',visibility:'private',content:'LỜI MỞ ĐẦU\nSecret\nCHƯƠNG 1\nSecret chapter'}];
let lastWrite;
const mockSql=async(strings,...params)=>{const query=strings.join('?');if(query.includes('SELECT books')&&query.includes('AND md5')&&params[0]!=='revision')return [];if(query.includes('SELECT mode,status,uploaded_url')||query.includes('SELECT mode,uploaded_url')||query.includes('SELECT audio_url,content_hash')||query.includes('SELECT * FROM mocthu_audio_assets')||query.includes('SELECT a.*,j.job_id')||query.includes('SELECT to_jsonb(a) AS asset'))return [];if(query.includes('SELECT b.book, to_jsonb(a)'))return [{book:books[2]}];if(query.includes('SELECT books'))return [{books,revision:'revision'}];if(query.includes('SELECT md5'))return [{revision:'revision'}];if(query.includes('CREATE TABLE')||query.includes('INSERT INTO mocthu_library'))return [];if(query.includes('UPDATE mocthu_library')){lastWrite=JSON.parse(params[0]);return [{revision:'new-revision'}];}throw Error('Unexpected SQL in permission test: '+query);};
globalThis.__visibilitySql=mockSql;
registerHooks({resolve(specifier,context,next){if(specifier==='@neondatabase/serverless')return {url:'data:text/javascript,export const neon=()=>globalThis.__visibilitySql',shortCircuit:true};if(specifier==='@vercel/blob')return {url:'data:text/javascript,export const put=()=>{},head=()=>{},list=()=>{},del=()=>{}',shortCircuit:true};return next(specifier,context);}});
const {fetchBook,hashBook}=await import('../lib/audio.js');
const {createSession,sanitizeBook}=await import('../lib/shared.js');
const booksApi=(await import('../api/books.js')).default;
const audioApi=(await import('../api/audio.js')).default;
const progressApi=(await import('../api/audio-progress.js')).default;
const readAlongApi=(await import('../api/readalong.js')).default;
const studioApi=(await import('../api/book-sync.js')).default;
process.env.DATABASE_URL='mock';process.env.ADMIN_USER='test';process.env.ADMIN_PASS='test';process.env.SESSION_SECRET='x'.repeat(32);
const cookie='mocthu_session='+createSession();
async function call(handler,query={},headers={},method='GET',bodyData=undefined){let code,body,responseHeaders;await handler({method,query,headers,body:bodyData},{writeHead(c,h){code=c;responseHeaders=h;return this;},end(s){body=JSON.parse(s);}});return {code,body,headers:responseHeaders};}
test('legacy remains public, explicit privacy is validated and admin can see both',()=>{assert.deepEqual(visibleBooks(books).map(b=>b.id),['old','public']);assert.equal(visibleBooks(books,true).length,3);assert.equal(isPublicBook({visibility:'invalid'}),false);assert.throws(()=>normalizeVisibility('invalid'));assert.equal(sanitizeBook(books[2],0).visibility,'private');assert.equal(sanitizeBook(books[2],0).content,books[2].content);});
test('books endpoint hides private content from guests and the shared reader path even with admin cookie',async()=>{for(const [q,h] of [[{},{}],[{reader:'1'},{cookie}]]){const r=await call(booksApi,q,h);assert.equal(r.code,200);assert.deepEqual(r.body.books.map(b=>b.id),['old','public']);assert.equal(r.headers['Vercel-CDN-Cache-Control'],'no-store');assert.doesNotMatch(JSON.stringify(r.body),/Secret/);}const r=await call(booksApi,{}, {cookie});assert.equal(r.body.books.length,3);assert.equal(r.headers['Cache-Control'],PRIVATE_HEADERS['Cache-Control']);});
test('private parent and combined chapter cannot be resolved by guests',async()=>{const child=splitAudioChapters(books[2])[0];assert.ok(child);for(const id of ['private',child.id]){assert.equal(await fetchBook(mockSql,id,false),null);assert.ok(await fetchBook(mockSql,id,true));}for(const q of [{bookId:'private',chapters:'1'},{bookId:'private',legacyPrefix:'1'},{bookId:child.id,reader:'1'}])assert.equal((await call(audioApi,q)).code,404);});
test('fast reader snapshot rejects private book even when audio and timing exist',async()=>{const row={book:books[2],asset:{mode:'uploaded',uploaded_url:'https://example.test/secret.wav'}};const sql=async()=>[row];assert.equal(await readerSnapshot(sql,'private','hash'),null);assert.ok(await readerSnapshot(sql,'private','hash',true,true));});
test('guest cannot get private book progress even with device id',async()=>{assert.equal((await call(progressApi,{bookId:'private',deviceId:'a'.repeat(36)})).code,404);});

test('guest cannot change visibility, older admin client cannot accidentally publish private book',async()=>{const next=books.map(({visibility,...b})=>b);const data={books:next,revision:'revision'};assert.equal((await call(booksApi,{}, {},'PUT',data)).code,401);const r=await call(booksApi,{}, {cookie},'PUT',data);assert.equal(r.code,200);assert.equal(r.body.books.find(b=>b.id==='private').visibility,'private');});

test('setting visibility changes only the chosen field, including exact original text and metadata',async()=>{
  const data={bookId:'old',visibility:'private',revision:'revision'};
  lastWrite=undefined;
  assert.equal((await call(booksApi,{}, {},'PATCH',data)).code,401);
  assert.equal((await call(booksApi,{}, {cookie},'PATCH',{...data,revision:'outdated'})).code,409);
  assert.equal((await call(booksApi,{}, {cookie},'PATCH',{...data,bookId:'unknown'})).code,404);
  assert.equal(lastWrite,undefined);
  const result=await call(booksApi,{}, {cookie},'PATCH',data);
  assert.equal(result.code,200);
  assert.deepEqual(lastWrite,[{...books[0],visibility:'private'},...books.slice(1)]);
  assert.deepEqual(result.body.books,lastWrite);
});

test('server treats new entries without visibility as private and preserves legacy entries',async()=>{
  const next=[...books,{id:'new',title:'New',content:'New content'}];
  const result=await call(booksApi,{}, {cookie},'PUT',{books:next,revision:'revision'});
  assert.equal(result.code,200);
  assert.equal(lastWrite.at(-1).visibility,'private');
  assert.equal(lastWrite[0].visibility,undefined);
  assert.equal(lastWrite[2].visibility,'private');
});

test('private reader, version check, audiobook and Read Along require admin for book and chapter',async()=>{
  const b=books[2],ch=splitAudioChapters(b)[0];
  for(const record of [b,ch]){
    const bookId=record.id,hash=hashBook(record);
    for(const [handler,q] of [[audioApi,{bookId}],[audioApi,{bookId,hash,reader:'1'}],[audioApi,{bookId,hash,reader:'1',version:'1'}],[readAlongApi,{bookId}]]){
      const elevated=await call(handler,q,{cookie});
      const guest=await call(handler,q);
      assert.equal(elevated.code,200,JSON.stringify(elevated));
      assert.equal(guest.code,404);
      for(const r of [elevated,guest])for(const key of ['Cache-Control','Vercel-CDN-Cache-Control','CDN-Cache-Control'])assert.match(r.headers[key],/no-store/);
    }
  }
});

test('Studio keeps admin access and does not disclose a private book to other callers',async()=>{
  const q={bookId:'private'};
  assert.equal((await call(studioApi,q)).code,403);
  const result=await call(studioApi,q,{cookie});
  assert.equal(result.code,200);
  assert.equal(result.body.content,books[2].content);
  assert.match(result.headers['Cache-Control'],/no-store/);
});

test('catalog permissions are checked for the book before returning chapter data',async()=>{
  const q={bookId:'private',chapters:'1',hash:hashBook(books[2])};
  assert.equal((await call(audioApi,q)).code,404);
  const response=await call(audioApi,q,{cookie});
  assert.equal(response.code,200);
  assert.equal(response.body.hash,q.hash);
  assert.ok(response.body.chapters.length);
});
