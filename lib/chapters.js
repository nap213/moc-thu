import {createHash} from 'node:crypto';
import {wordsOf,SYNC_VERSION} from '../public/readalong-core.js';
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
export const isChapterId=id=>typeof id==='string'&&/^chv1-[a-f0-9]{64}$/.test(id);
export const chapterModeId=id=>'cmv1-'+sha(id);
export function heading(line){
 const text=String(line).normalize('NFC').trim().replace(/^#{1,3}\s+/u,'');
 if(!text||text.length>200)return null;
 const m=/^(?:CHƯƠNG\s+(?:\d+|[IVXLCDM]+|MỘT|HAI|BA|BỐN|NĂM|SÁU|BẢY|TÁM|CHÍN|MƯỜI)|LỜI MỞ ĐẦU|LỜI KẾT|NGOẠI TRUYỆN(?:\s+\d+)?|KẾT TRUYỆN)(?=$|\s*[:：—–-]|\s)/iu.exec(text);
 if(!m)return null;const rest=text.slice(m[0].length).trim();
 if(rest&&!/^[:：—–-]/u.test(rest)&&text!==text.toLocaleUpperCase('vi'))return null;
 return {label:text,key:m[0].toLocaleUpperCase('vi').replace(/\s+/gu,' ')};
}
export function splitChapters(book){
 const lines=String(book.content||'').normalize('NFC').replace(/\r\n?/g,'\n').split('\n');
 let word=0;const starts=[];
 for(const [i,line] of lines.entries()){const h=heading(line);if(h)starts.push({...h,line:i,word,start:word});word+=wordsOf(line).length;}
 if(!starts.length||new Set(starts.map(c=>c.key)).size!==starts.length)return [];
 if(starts[0].word>0){if(starts[0].key==='LỜI MỞ ĐẦU'){starts[0].line=0;starts[0].start=0;}else starts.unshift({label:'Đầu sách',key:'FRONT',line:0,word:0,start:0});}
 return starts.map((c,i)=>{const content=lines.slice(c.line,starts[i+1]?.line??lines.length).join('\n').trim();return {id:'chv1-'+sha(JSON.stringify([book.id,c.key])),parentId:book.id,label:c.label,title:book.title+' — '+c.label,word:c.word,start:c.start,end:starts[i+1]?.start??word,content,hash:sha(content)};});
}
export const chapterLayoutId=id=>'clv1-'+sha(id);
// Keep original chapter IDs and sync intact; combined first file gets a distinct ID.
export function splitAudioChapters(book,layout='combined'){
 const chapters=splitChapters(book);
 if(layout==='separate'||chapters.length<2)return chapters;
 const first=chapters[0],second=chapters[1];
 if(!/^(?:LỜI MỞ ĐẦU|FRONT)$/u.test(heading(first.label)?.key|| (first.label==='Đầu sách'?'FRONT':''))||!/^CHƯƠNG (?:1|I|MỘT)$/u.test(heading(second.label)?.key||''))return chapters;
 const lines=String(book.content||'').normalize('NFC').replace(/\r\n?/g,'\n').split('\n');
 const next=chapters[2];const endLine=next?lines.findIndex((line,i)=>heading(line)?.label===next.label):lines.length;
 if(endLine<0)return chapters;
 const content=lines.slice(0,endLine).join('\n').trim();
 const combined={...second,id:'chv1-'+sha(JSON.stringify([book.id,'FIRST_WITH_FRONT_V2'])),label:second.label+' (kèm đầu sách)',title:book.title+' — '+second.label+' (kèm đầu sách)',word:first.word,start:first.start,content,hash:sha(content),includedWords:[first.word,second.word]};
 if(wordsOf(content).length!==combined.end-combined.start)return chapters;
 return [combined,...chapters.slice(2)];
}
export function resolvePublishedBook(books,id){const real=books.find(b=>b.id===id);if(real)return real;if(!isChapterId(id))return null;for(const book of books){const c=[...splitChapters(book),...splitAudioChapters(book)].find(c=>c.id===id);if(c)return c;}return null;}
// The old full-book audio is reused only if its original text hash and published
// sync token count exactly match a current chapter-boundary prefix. No cutting,
// copying, rewriting or guessing its coverage from duration or filename.
export function legacyPrefix(book,asset){
 if(asset?.mode!=='uploaded'||asset.status!=='ready'||!asset.uploaded_url||!asset.job_id||!(Number(asset.duration_ms)>0))return null;
 const raw=String(book.content||'').normalize('NFC'),chapters=splitChapters(book);
 if(!chapters.length)return null;
 const starts=[];for(const m of raw.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/gu)){const h=heading(m[0]);if(h)starts.push({label:h.label,at:m.index});}
 const total=wordsOf(raw).length;
 for(let n=1;n<=chapters.length;n++){
   const next=chapters[n],at=next?starts.find(h=>h.label===next.label)?.at:raw.length;
   const end=next?.start??total;if(at===undefined||Number(asset.token_count)!==end)continue;
   const prefix=raw.slice(0,at);
   const candidates=[prefix,prefix.trimEnd(),prefix.trimEnd()+'\n',prefix.trimEnd()+'\n\n',prefix.trimEnd()+'\r\n',prefix.trimEnd()+'\r\n\r\n',prefix.trim()];
   if(!candidates.some(t=>sha(t)===asset.content_hash&&wordsOf(t).length===end))continue;
   const last=chapters[n-1],label='Audio dài hiện có — đến '+last.label;
   return {id:'chv1-'+sha(JSON.stringify([book.id,'LEGACY_PREFIX_V2',asset.content_hash])),parentId:book.id,label,word:chapters[0].word,start:0,end,hash:asset.content_hash,legacy:true,includedWords:chapters.slice(0,n).map(c=>c.word),url:asset.uploaded_url,status:'ready',sync:'ready',jobId:asset.job_id,durationMs:Number(asset.duration_ms)};
 }
 return null;
}
export function formatCatalog(book,rows){
 const byId=new Map(rows.map(r=>[r.book_id,r]));
 const raw=splitChapters(book),combined=splitAudioChapters(book),config=byId.get(chapterLayoutId(book.id))?.content_hash;
 const hadSeparate=raw.slice(0,2).some(c=>byId.get(c.id)?.uploaded_url);
 const layout=['combined','separate','hybrid'].includes(config)?config:hadSeparate?'separate':'combined';
 const legacy=legacyPrefix(book,byId.get(book.id));
 const format=({content,title,...c})=>{const r=byId.get(c.id),ready=r?.mode==='uploaded'&&r.status==='ready'&&r.content_hash===c.hash&&!!r.uploaded_url;return {...c,url:ready?r.uploaded_url:null,status:ready?'ready':r?.uploaded_url?'stale':'missing',sync:ready&&r.job_id?'ready':'missing',jobId:ready?r.job_id||null:null,durationMs:ready?r.duration_ms||null:null};};
 const chapters=layout==='hybrid'?(legacy?[legacy,...raw.filter(c=>c.start>=legacy.end).map(format)]:[]):(layout==='combined'?combined:raw).map(format);
 return {hash:sha(String(book.content||'').normalize('NFC')),enabled:byId.get(chapterModeId(book.id))?.mode==='chapter-mode',layout,canCombine:combined.length<raw.length,legacyAvailable:legacy?{label:legacy.label,end:legacy.end}:null,chapters};
}
export async function chapterCatalog(sql,book){
 const ids=[book.id,chapterModeId(book.id),chapterLayoutId(book.id),...new Set([...splitChapters(book),...splitAudioChapters(book)].map(c=>c.id))];
 const rows=await sql`SELECT a.*,j.job_id,j.duration_ms,j.token_count FROM mocthu_audio_assets a LEFT JOIN LATERAL (SELECT job_id,duration_ms,token_count FROM mocthu_sync_jobs WHERE book_id=a.book_id AND content_hash=a.content_hash AND audio_url=a.uploaded_url AND version=${SYNC_VERSION} AND status='ready' ORDER BY published_at DESC,job_id DESC LIMIT 1) j ON TRUE WHERE a.book_id=ANY(${ids}::text[])`;
 return formatCatalog(book,rows);
}
export function shiftChapterRows(rows,chapter){return rows.map(([i,s,e])=>[i+chapter.start,s,e]);}
