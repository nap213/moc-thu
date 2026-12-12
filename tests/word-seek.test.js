import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as core from '../public/readalong-core.js';

const source=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const logic=source.slice(source.indexOf('function chapterForToken('),source.indexOf("for(const id of ['abPlay','abBack'"));
function fixture(){
  const parts=[{start:0,end:20,url:'combined'},{start:20,end:40,url:'two'},{start:40,end:80,url:'three'}];
  const calls=[],messages=[];
  const ctx=vm.createContext({
    tapSerial:0,browsing:true,ab:{bookId:'b',revision:1,mode:'chapters',parts,part:0},
    abAudio:{paused:true,currentTime:8,duration:100,play(){this.paused=false;}},
    state:{currentId:'b'},raActive:()=>true,ra:{core,rows:[[18,12000,12200]]},
    chapterTiming:async c=>({core,rows:[[c.start,3200,3500]]}),
    abSelectPart:(i,s,play,chapter,prepared)=>calls.push([i,s,play,prepared.rows[0][0]]),
    saveAudioPosition(){},raTick(){},toast:m=>messages.push(m)
  });
  vm.runInContext(logic,ctx);
  return {ctx,parts,calls,messages};
}
test('chapter bounds include the first word, exclude the end and respect combined audio',()=>{
  const {ctx,parts}=fixture();
  assert.deepEqual([-1,0,19,20,39,40,79,80].map(i=>ctx.chapterForToken(parts,i)),[-1,0,0,1,1,2,2,-1]);
});
test('same file seek and manual forward/backward changes use local seconds, including during silence',async()=>{
  const {ctx,calls}=fixture();
  await ctx.seekWord(18);assert.equal(ctx.abAudio.currentTime,12);assert.equal(ctx.abAudio.paused,false);
  await ctx.seekWord(40);ctx.ab.part=2;await ctx.seekWord(20);ctx.ab.gap=true;await ctx.seekWord(40);
  assert.deepEqual(calls,[[2,3.2,true,40],[1,3.2,true,20],[2,3.2,true,40]]);
});
test('failed or missing timing and missing audio leave prior position intact',async()=>{
  const {ctx,parts,calls,messages}=fixture();
  await ctx.seekWord(21);parts[1].sync='missing';await ctx.seekWord(20);
  parts[2].url=null;await ctx.seekWord(40);
  ctx.chapterTiming=async()=>{throw Error('offline')};parts[1].sync='ready';await ctx.seekWord(20);
  assert.equal(messages.length,4);assert.equal(calls.length,0);assert.equal(ctx.abAudio.currentTime,8);
});
test('rapid taps, navigation and changed books invalidate delayed requests',async()=>{
  const {ctx,calls}=fixture();let release;
  ctx.chapterTiming=()=>new Promise(resolve=>{release=()=>resolve({core,rows:[[20,1250,1600]]});});
  const old=ctx.seekWord(20);await ctx.seekWord(18);release();await old;
  const next=ctx.seekWord(20);ctx.ab.revision++;release();await next;
  const last=ctx.seekWord(20);ctx.state.currentId='new';release();await last;
  assert.equal(calls.length,0);assert.equal(ctx.abAudio.currentTime,12);
});
