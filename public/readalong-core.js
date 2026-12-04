// Read Along v1: whitespace-token indices stay stable across pagination and devices.
export const SYNC_VERSION=1;
export const SYNC_CHUNK=4000;
export const MAX_TOKENS=250000;
export const MAX_DURATION_MS=4*3600*1000;
export const MAX_ANALYZE_BYTES=300_000_000;
export const wordsOf=text=>String(text??'').normalize('NFC').match(/\S+/gu)||[];
export const wordKey=word=>String(word).normalize('NFC').toLocaleLowerCase('vi').replace(/[^\p{L}\p{M}\p{N}]/gu,'');
export function bookWords(text){return wordsOf(text).map((w,i)=>({key:wordKey(w),i})).filter(w=>w.key);}
export function pageOffsets(pages){let n=0;return pages.map(p=>{const start=n;n+=p.reduce((sum,t)=>sum+wordsOf(t).length,0);return {start,end:n};});}
export function pageAt(offsets,i){let l=0,r=offsets.length-1;while(l<=r){const m=(l+r)>>1,p=offsets[m];if(i<p.start)r=m-1;else if(i>=p.end)l=m+1;else return m;}return -1;}
// Convert only measured ASR word intervals; never infer timestamps for unrecognized words.
// A multi-syllable ASR chunk shares its measured interval across its syllables.
export function asrWords(chunks,offset,from,to,durationMs){
  const out=[];let last=-1;
  for(const c of chunks||[]){const [a,b]=c.timestamp||[];if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a)continue;
    const s=Math.max(0,Math.round((offset+a)*1000)),e=Math.min(durationMs,Math.round((offset+b)*1000));
    const mid=(s+e)/2000;if(e<=s||mid<from||mid>=to||s<last)continue;
    const keys=wordsOf(c.text).map(wordKey).filter(Boolean);for(const key of keys)out.push({key,s,e});if(keys.length)last=s;
  }return out;
}
// Conservative, forward-only exact anchors: no guessed times, no global fuzzy search.
// A 4-token unique anchor permits skipping unread headings or ASR mistakes.
// Once anchored, retain contiguous exact matches. Re-anchor after mismatches.
export function alignBlock(ref,recognized,cursor=0){
  const rows=[];let q=0,p=cursor;const end=Math.min(ref.length,cursor+Math.max(600,recognized.length*3+100));
  while(q<recognized.length&&p<end){
    let start=-1;
    if(q+4<=recognized.length){
      for(let j=p;j+4<=end;j++){
        if([0,1,2,3].every(k=>ref[j+k].key===recognized[q+k].key)){
          if(start!==-1){start=-2;break;}start=j;
        }
      }
    }
    if(start<0){q++;continue;}
    p=start;
    while(q<recognized.length&&p<ref.length&&ref[p].key===recognized[q].key){
      const w=recognized[q];rows.push([ref[p].i,w.s,w.e]);p++;q++;
    }
  }
  // A low-coverage isolated anchor can be accidental. Do not advance in that case.
  if(rows.length<4||rows.length<recognized.length*0.35)return {rows:[],cursor};
  return {rows,cursor:p};
}
export function validRows(rows,tokenCount,durationMs,previous=null){
  if(!Array.isArray(rows)||!rows.length||rows.length>SYNC_CHUNK)return false;
  let last=previous;
  for(const r of rows){if(!Array.isArray(r)||r.length!==3||!r.every(Number.isSafeInteger))return false;
    const [i,s,e]=r;if(i<0||i>=tokenCount||s<0||e<=s||e>durationMs||last&&(i<=last[0]||s<last[1]))return false;last=r;
  }return true;
}
export function activeRow(rows,ms){let l=0,r=rows.length-1,best=-1;while(l<=r){let m=(l+r)>>1;if(rows[m][1]<=ms){best=m;l=m+1;}else r=m-1;}return best>=0&&ms<rows[best][2]?best:-1;}
export function rowForToken(rows,i){let l=0,r=rows.length-1;while(l<=r){let m=(l+r)>>1;if(rows[m][0]===i)return rows[m];if(rows[m][0]<i)l=m+1;else r=m-1;}return null;}
