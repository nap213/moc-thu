import test from 'node:test';
import assert from 'node:assert/strict';
import {coverBytes,coverFields} from '../lib/cover.js';
import {sanitizeBook} from '../lib/shared.js';
import handler from '../api/books.js';

const url='https://example.public.blob.vercel-storage.com/mocthu/covers/81a51dfc-0461-440f-aec0-8054febdb324.jpg';
test('cover metadata survives library saves, does not replace the theme or change book text',()=>{
  const b={id:'test',title:'Tựa',content:'A\r\nB\n',cover:3};
  const saved=sanitizeBook({...b,coverUrl:url},0);
  assert.deepEqual(saved,{...sanitizeBook(b,0),coverUrl:url});
  assert.equal(saved.content,b.content);
  assert.deepEqual(coverFields(''),{});
  for(const value of ['data:image/png;base64,x',url+'?v=2',url.replace('covers','audio'),url.replace('vercel-storage.com','example.org')])assert.throws(()=>coverFields(value));
});
test('reject empty, malformed, oversized or wrong-sized cover uploads',()=>{
  for(const b of [null,'123','Z'.repeat(2800001),Buffer.alloc(25).toString('base64'),Buffer.from('ffd8ffc00011080001000103012200021101031101ffd9','hex').toString('base64')])assert.throws(()=>coverBytes(b));
});
test('guest and cross-origin requests cannot upload covers',async()=>{
  for(const [origin,expected] of [['https://reader.test',401],['https://other.test',403]]){
    let status;
    const res={writeHead(code){status=code;return this},end(){}};
    await handler({method:'POST',headers:{host:'reader.test',origin},query:{cover:'1'}},res);
    assert.equal(status,expected);
  }
});
