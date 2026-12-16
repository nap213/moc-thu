import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {formatSnapshot,readerSnapshot,publicHeaders,PUBLIC_CACHE,BUNDLE_LIMIT,MAX_BUNDLE_BYTES,missingRelation} from '../lib/reader-fast.js';
const make=(n=8)=>{
 const book={content:Array.from({length:n},(_,i)=>'chữ'+i).join(' ')};
 const hash=createHash('sha256').update(book.content).digest('hex');
 const rows=Array.from({length:n},(_,i)=>[i,i*350,i*350+300]);const chunks=[];for(let i=0;i<n;i+=4000)chunks.push(rows.slice(i,i+4000));
 const asset={mode:'uploaded',uploaded_url:'https://example.com/voice.mp3'};
 return {hash,r:{book,asset,job:{job_id:'job',content_hash:hash,audio_url:asset.uploaded_url,duration_ms:n*350,token_count:n,aligned_count:n,chunk_count:chunks.length,version:1,status:'ready'},chunks,had_sync:true}};
};
test('reader bundle combines audio and exact cues in correct order',()=>{const {r,hash}=make(45330);const v=formatSnapshot(r,hash);assert.equal(v.status,'ready');assert.equal(v.readAlong.chunks.flat().length,45330);assert.deepEqual(v.readAlong.chunks,r.chunks);assert.equal(v.readAlong.hash,hash);assert.equal(v.parts[0].url,r.asset.uploaded_url);assert.ok(Buffer.byteLength(JSON.stringify(v))<MAX_BUNDLE_BYTES);assert.equal(JSON.stringify(v).includes('book"'),false);});
test('stale text is rejected, and stale audio or draft sync never served',()=>{const {r,hash}=make();assert.equal(formatSnapshot(r,'bad').status,'book-changed');for(const job of [{...r.job,audio_url:'old'},{...r.job,content_hash:'old'},{...r.job,status:'draft'}]){const v=formatSnapshot({...r,job},hash);assert.equal(v.readAlong.status,'stale');assert.equal(v.readAlong.chunks,undefined);}});
test('oversized or missing or corrupt chunks use metadata fallback without inventing cues',()=>{const {r,hash}=make(8001);for(const chunks of [null,r.chunks.slice(0,2),[r.chunks[0],r.chunks[0],r.chunks[2]]]){const v=formatSnapshot({...r,chunks},hash);assert.equal(v.readAlong.status,'ready');assert.equal(v.readAlong.chunks,undefined);}});
test('no audio and generated audio work without sync',()=>{const {r,hash}=make();assert.equal(formatSnapshot({...r,asset:null,job:null,had_sync:false},hash).readAlong.status,'missing');const asset={mode:'generated',content_hash:hash,status:'ready',total_parts:1};const v=formatSnapshot({...r,asset,clips:[{partNo:0,url:'test'}]},hash);assert.equal(v.mode,'generated');assert.equal(v.parts.length,1);assert.equal(formatSnapshot({...r,asset:{...asset,content_hash:'old'}},hash).status,'stale');});
test('snapshot issues one parametrized SQL query, no DDL in normal path',async()=>{const {r,hash}=make();let calls=0;const sql=async(strings,...params)=>{calls++;assert.match(strings.join('?'),/LEFT JOIN LATERAL/);assert.doesNotMatch(strings.join('?'),/CREATE TABLE/);assert.ok(params.includes(hash));assert.ok(params.includes('my-book'));assert.ok(params.includes(BUNDLE_LIMIT));return [r];};assert.equal((await readerSnapshot(sql,'my-book',hash)).readAlong.status,'ready');assert.equal(calls,1);});
test('visibility-sensitive responses cannot be cached at CDN or shared browser cache',()=>{assert.equal(PUBLIC_CACHE['Vercel-CDN-Cache-Control'],'no-store');assert.match(PUBLIC_CACHE['Cache-Control'],/no-store/);assert.deepEqual(publicHeaders({fresh:'1'}),PUBLIC_CACHE);assert.equal(missingRelation({code:'42P01'}),true);assert.equal(missingRelation({code:'08006'}),false);});

test('public version fingerprint excludes cue payload, changes for audio or committed job changes',async()=>{
 const {readerCacheVersion}=await import('../lib/reader-fast.js');
 const {r,hash}=make(45330);
 const full=formatSnapshot(r,hash),metadata=formatSnapshot({...r,chunks:null},hash);
 assert.equal(readerCacheVersion(full),readerCacheVersion(metadata));
 assert.notEqual(readerCacheVersion(full),readerCacheVersion({...full,readAlong:{...full.readAlong,jobId:'new-job'}}));
 assert.notEqual(readerCacheVersion(full),readerCacheVersion({...full,parts:[{url:'https://example.com/new.mp3',partNo:0}]}));
 assert.notEqual(readerCacheVersion(full),readerCacheVersion({...full,readAlong:{status:'stale',hash}}));
});
test('version-only snapshot passes false for cue aggregation and keeps published metadata',async()=>{
 const {r,hash}=make();let calls=0;
 const sql=async(strings,...params)=>{calls++;assert.ok(params.includes(false));assert.match(strings.join('?'),/CASE WHEN \?::boolean AND/);return [{...r,chunks:null}];};
 const v=await readerSnapshot(sql,'my-book',hash,false);
 assert.equal(calls,1);assert.equal(v.readAlong.jobId,'job');assert.equal(v.readAlong.chunks,undefined);
});
