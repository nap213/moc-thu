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
export function resolvePublishedBook(books,id){const real=books.find(b=>b.id===id);if(real)return real;if(!isChapterId(id))return null;for(const book of books){const c=splitChapters(book).find(c=>c.id===id);if(c)return c;}return null;}
export function formatCatalog(book,rows){
 const byId=new Map(rows.map(r=>[r.book_id,r]));const chapters=splitChapters(book).map(({content,title,...c})=>{const r=byId.get(c.id),ready=r?.mode==='uploaded'&&r.status==='ready'&&r.content_hash===c.hash&&!!r.uploaded_url;return {...c,url:ready?r.uploaded_url:null,status:ready?'ready':r?.uploaded_url?'stale':'missing',sync:ready&&r.job_id?'ready':'missing',jobId:ready?r.job_id||null:null,durationMs:ready?r.duration_ms||null:null};});
 return {hash:sha(String(book.content||'').normalize('NFC')),enabled:byId.get(chapterModeId(book.id))?.mode==='chapter-mode',chapters};
}
export async function chapterCatalog(sql,book){
 const ids=[chapterModeId(book.id),...splitChapters(book).map(c=>c.id)];
 const rows=await sql`SELECT a.*,j.job_id,j.duration_ms FROM mocthu_audio_assets a LEFT JOIN LATERAL (SELECT job_id,duration_ms FROM mocthu_sync_jobs WHERE book_id=a.book_id AND content_hash=a.content_hash AND audio_url=a.uploaded_url AND version=${SYNC_VERSION} AND status='ready' ORDER BY published_at DESC,job_id DESC LIMIT 1) j ON TRUE WHERE a.book_id=ANY(${ids}::text[])`;
 return formatCatalog(book,rows);
}
export function shiftChapterRows(rows,chapter){return rows.map(([i,s,e])=>[i+chapter.start,s,e]);}
