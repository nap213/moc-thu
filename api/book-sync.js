// Compatibility API for Mộc Thư Studio v0.6; publishes to the existing Read Along store.
import {randomUUID} from 'node:crypto';
import {booksTable,respond,sameOrigin,isAdmin} from '../lib/shared.js';
import {ensureAudioTables,fetchBook,hashBook,cleanBookId} from '../lib/audio.js';
import {SYNC_VERSION} from '../public/readalong-core.js';
import {decodeStudio,convertStudio} from '../lib/studio-sync.js';
async function snapshot(sql,id){
  const book=await fetchBook(sql,id,true);if(!book)return null;
  const a=(await sql`SELECT mode,status,uploaded_url FROM mocthu_audio_assets WHERE book_id=${id}`)[0];
  return {bookId:id,title:book.title,content:book.content,contentHash:hashBook(book),audioUrl:a?.mode==='uploaded'&&a.status==='ready'?a.uploaded_url:null};
}
export default async function handler(req,res){
  if(!['GET','POST'].includes(req.method))return respond(res,405,{error:'Chỉ nhận GET/POST.'});
  if(!isAdmin(req)||!sameOrigin(req))return respond(res,403,{error:'Cần đăng nhập admin chính Mộc Thư.'});
  const id=req.query?.bookId;if(!cleanBookId(id))return respond(res,400,{error:'Mã sách không hợp lệ.'});
  try{
    const sql=await booksTable();await ensureAudioTables(sql);
    const book=await snapshot(sql,id);if(!book)return respond(res,404,{error:'Không tìm thấy sách.'});
    await sql`CREATE TABLE IF NOT EXISTS mocthu_sync_jobs (job_id TEXT PRIMARY KEY, book_id TEXT NOT NULL, audio_url TEXT NOT NULL, content_hash TEXT NOT NULL, duration_ms INTEGER NOT NULL, token_count INTEGER NOT NULL, version INTEGER NOT NULL, status TEXT NOT NULL, chunk_count INTEGER NOT NULL DEFAULT 0, aligned_count INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), published_at TIMESTAMPTZ)`;
    await sql`CREATE TABLE IF NOT EXISTS mocthu_sync_chunks (job_id TEXT NOT NULL REFERENCES mocthu_sync_jobs(job_id) ON DELETE CASCADE, part INTEGER NOT NULL, rows JSONB NOT NULL, PRIMARY KEY(job_id,part))`;
    if(req.method==='GET'){
      const old=(await sql`SELECT audio_url,content_hash,aligned_count FROM mocthu_sync_jobs WHERE book_id=${id} AND version=${SYNC_VERSION} AND status='ready' ORDER BY published_at DESC LIMIT 1`)[0];
      const ready=!!(old&&book.audioUrl&&old.audio_url===book.audioUrl&&old.content_hash===book.contentHash);
      return respond(res,200,{...book,status:ready?'ready':old?'stale':'missing',alignedCount:ready?old.aligned_count:0});
    }
    if(!book.audioUrl)return respond(res,409,{error:'Sách chưa có MP3/WAV đã upload.'});
    let data,result;
    try{data=decodeStudio(req.body);}catch{return respond(res,400,{error:'Không đọc được dữ liệu đồng bộ nén.'});}
    if(data?.audioUrl!==book.audioUrl||data?.contentHash!==book.contentHash)return respond(res,409,{error:'Audio hoặc nội dung sách đã đổi. Tải và nhận diện lại.'});
    try{result=convertStudio(data,book);}catch(e){return respond(res,400,{error:e.message});}
    const latest=await snapshot(sql,id);
    if(!latest||latest.audioUrl!==book.audioUrl||latest.contentHash!==book.contentHash)return respond(res,409,{error:'Sách/audio vừa đổi; chưa lưu timestamp.'});
    const job=randomUUID();const {rows,chunks,tokenCount,duration}=result;
    // Atomic publication. A failed write leaves the previously published version intact.
    // A subsequent book/audio change invalidates the old snapshot at read time.
    await sql.transaction([
      sql`INSERT INTO mocthu_sync_jobs(job_id,book_id,audio_url,content_hash,duration_ms,token_count,version,status,chunk_count,aligned_count,published_at) VALUES(${job},${id},${book.audioUrl},${book.contentHash},${duration},${tokenCount},${SYNC_VERSION},'ready',${chunks.length},${rows.length},now())`,
      ...chunks.map((chunk,i)=>sql`INSERT INTO mocthu_sync_chunks(job_id,part,rows) VALUES(${job},${i},${JSON.stringify(chunk)}::jsonb)`),
      sql`DELETE FROM mocthu_sync_jobs WHERE book_id=${id} AND job_id<>${job} AND status='ready' AND audio_url=${book.audioUrl} AND content_hash=${book.contentHash} AND published_at<(SELECT published_at FROM mocthu_sync_jobs WHERE job_id=${job})`
    ]);
    return respond(res,200,{status:'ready',cues:rows.length,tokenCount,jobId:job});
  }catch(e){console.error('Studio book-sync',e);return respond(res,500,{error:'Không lưu được đồng bộ Studio. Kiểm tra Vercel Logs.'});}
}
