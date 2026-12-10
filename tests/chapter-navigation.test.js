import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {wordsOf,pageOffsets} from '../public/readalong-core.js';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const context=vm.createContext({normalizeVN:v=>String(v??'').normalize('NFC'),readerWordCount:p=>p.flatMap(wordsOf).length});
vm.runInContext(source.slice(source.indexOf('  function normalizeParagraphs(content)'),source.indexOf('  function readerParagraphClass(text)')),context);
const run=(code,values={})=>{Object.assign(context,values);return JSON.parse(JSON.stringify(vm.runInContext(code,context)));};
test('recognizes actual Vietnamese chapter styles, prologue, Roman numerals and extras; ignores scene labels and teaser',()=>{
 const text='SAU MỘT TRĂM NĂM IM LẶNG\r\nQuyển I — Ngày Chúng Ta Thức Dậy\nLỜI MỞ ĐẦU: CUỘC HẸN CHƯA CÓ NGÀY\nMở đầu.\nCHƯƠNG 1: BUỔI SÁNG KHÔNG CÓ TIẾNG NGƯỜI\nChương 1 đã kể chuyện này.\nPHẦN 1\nChương tiếp theo: NGÀY THỨ NĂM\nChương II — Gặp nhau\nNGOẠI TRUYỆN 1: Một ngày\nLỜI KẾT';
 const chapters=run('chapterAnchors(text)',{text});assert.deepEqual(chapters.map(c=>c.label),['LỜI MỞ ĐẦU: CUỘC HẸN CHƯA CÓ NGÀY','CHƯƠNG 1: BUỔI SÁNG KHÔNG CÓ TIẾNG NGƯỜI','Chương II — Gặp nhau','NGOẠI TRUYỆN 1: Một ngày','LỜI KẾT']);
 for(const [i,c] of chapters.entries()){assert.equal(wordsOf(text).slice(c.word,c.word+wordsOf(c.label).length).join(' '),c.label);assert.equal(c.end,chapters[i+1]?.word??wordsOf(text).length);}
});
test('hides chapter navigation when no heading; includes front matter when needed',()=>{assert.deepEqual(run('chapterAnchors("Một ngày bình thường.\\nChương tiếp theo: Ngày mai")'),[]);assert.deepEqual(run('chapterAnchors("Tựa sách\\nCHƯƠNG 1\\nĐoạn văn.")').map(x=>x.label),['Đầu sách','CHƯƠNG 1']);});
test('chapter word coordinate maps to correct pages after repagination, including right page in spread',()=>{
 const text='LỜI MỞ ĐẦU\n'+Array.from({length:50},(_,i)=>'a'+i).join(' ')+'\nCHƯƠNG 1: MỘT NGÀY\n'+Array.from({length:60},(_,i)=>'b'+i).join(' ');
 const list=run('chapterAnchors(text)',{text});const words=wordsOf(text);for(const size of [12,24,31,52]){const pages=[];for(let i=0;i<words.length;i+=size)pages.push([words.slice(i,i+size).join(' ')]);const offsets=run('chapterPageOffsets(pages)',{pages});assert.deepEqual(offsets,pageOffsets(pages));const target=run('chapterPageAt(offsets,word)',{offsets,word:list[1].word});assert.equal(target,Math.floor(list[1].word/size));const index=Math.floor(target/2)*2;assert.equal(run('chapterAtSpread(list,offsets,index,2,word)',{list,index}),1);}
});
test('chapter selection updates on page turns and honors explicit selection on shared spread',()=>{const chapters=[{word:0},{word:12},{word:18},{word:44}];const offsets=[{start:0,end:10},{start:10,end:20},{start:20,end:30},{start:30,end:40},{start:40,end:50}];assert.equal(run('chapterAtSpread(chapters,offsets,0,2,18)',{chapters,offsets}),2);assert.equal(run('chapterAtSpread(chapters,offsets,2,2)'),2);assert.equal(run('chapterAtSpread(chapters,offsets,4,1)'),3);});
test('audio chapter jump uses only measured cues at beginning of same chapter',()=>{const chapter={word:100,end:200};assert.deepEqual(run('chapterCue(rows,chapter)',{chapter,rows:[[90,100,200],[104,500,600],[190,900,1000]]}),[104,500,600]);assert.equal(run('chapterCue(rows,chapter)',{rows:[[190,900,1000]]}),null);assert.equal(run('chapterCue(rows,chapter)',{chapter:{word:100,end:105},rows:[[106,500,600]]}),null);});
