// Bridge Studio v0.6's lexical indices to the existing Read Along whitespace indices.
import { gunzipSync } from 'node:zlib';
import { wordsOf, SYNC_CHUNK, MAX_TOKENS, validRows } from '../public/readalong-core.js';
export const MAX_STUDIO_DURATION=360_000_000;
export function decodeStudio(body){
  if(typeof body==='string')body=JSON.parse(body);
  if(typeof body?.gzip!=='string'||body.gzip.length>3_500_000)throw Error('Dữ liệu nén không hợp lệ hoặc vượt 3,5 MB.');
  return JSON.parse(gunzipSync(Buffer.from(body.gzip,'base64'),{maxOutputLength:24*1024*1024}).toString('utf8'));
}
export function convertStudio(data,book){
  const tokens=wordsOf(book.content), counts=tokens.map(w=>(w.match(/[\p{L}\p{N}]+/gu)||[]).length);
  const lexicalCount=counts.reduce((a,b)=>a+b,0), duration=data?.durationMs;
  if(tokens.length>MAX_TOKENS)throw Error('Sách vượt giới hạn 250.000 cụm chữ của Read Along.');
  if(data?.version!==1||data.contentHash!==book.contentHash||data.audioUrl!==book.audioUrl||!book.audioUrl||!Array.isArray(data.cues)||!data.cues.length||data.cues.length>lexicalCount||!Number.isSafeInteger(duration)||duration<1||duration>MAX_STUDIO_DURATION)throw Error('Dữ liệu không khớp phiên bản sách/audio hoặc vượt giới hạn.');
  let last=-1,end=0;
  for(const cue of data.cues){
    if(!Array.isArray(cue)||cue.length!==3||!cue.every(Number.isSafeInteger))throw Error('Timestamp sai định dạng.');
    const [i,s,e]=cue;if(i<=last||i>=lexicalCount||s<end||e<=s||e>duration)throw Error('Timestamp hoặc thứ tự chữ không hợp lệ.');last=i;end=e;
  }
  // Only map fully matched whitespace tokens. Punctuation-only tokens are not spoken.
  // Never invent timing for missing lexical components of a hyphenated token.
  const rows=[];let at=0,k=0;
  counts.forEach((n,i)=>{
    if(!n)return;
    const start=at;at+=n;
    while(k<data.cues.length&&data.cues[k][0]<start)k++;
    const first=k;while(k<data.cues.length&&data.cues[k][0]<at)k++;
    if(k-first===n)rows.push([i,data.cues[first][1],data.cues[k-1][2]]);
  });
  if(rows.length<4)throw Error('Không đủ 4 cụm chữ khớp để đồng bộ. Kiểm tra audio và sách.');
  const chunks=[];for(let i=0;i<rows.length;i+=SYNC_CHUNK){const chunk=rows.slice(i,i+SYNC_CHUNK);if(!validRows(chunk,tokens.length,duration,rows[i-1]||null))throw Error('Dữ liệu sau chuyển đổi không hợp lệ.');chunks.push(chunk);}
  return {rows,chunks,tokenCount:tokens.length,duration};
}
