import crypto from 'node:crypto';
import { isAdmin,sameOrigin,respond,booksTable } from '../lib/shared.js';
import { audioSQL,ensureAudioTables,fetchBook,hashBook,cleanBookId } from '../lib/audio.js';
import { SYNC_VERSION,SYNC_CHUNK,MAX_TOKENS,MAX_DURATION_MS,wordsOf,validRows } from '../public/readalong-core.js';
const uuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export default async function handler(req,res){
  if(!['GET','POST'].includes(req.method))return respond(res,405,{error:'Method không hỗ trợ'});
  if(req.method==='POST'&&(!isAdmin(req)||!sameOrigin(req)))return respond(res,403,{error:'Cần quyền admin.'});
  try{
    const d=req.method==='POST'?(typeof req.body==='string'?JSON.parse(req.body):req.body)||{}:req.query||{};
    if(!cleanBookId(d.bookId))return respond(res,400,{error:'Mã sách không hợp lệ.'});
    const id=d.bookId,sql=audioSQL();await booksTable();await ensureAudioTables(sql);
    const book=await fetchBook(sql,id,isAdmin(req));if(!book)return respond(res,404,{error:'Không tìm thấy sách.'});
    const hash=hashBook(book),tokenCount=wordsOf(book.content).length;
    const asset=(await sql`SELECT mode,uploaded_url FROM mocthu_audio_assets WHERE book_id=${id}`)[0];
    if(asset?.mode!=='uploaded'||!asset.uploaded_url)return respond(res,req.method==='GET'?200:409,{status:'missing',error:'Chỉ hỗ trợ audiobook MP3/WAV đã upload.'});
    const url=asset.uploaded_url;
    await sql`CREATE TABLE IF NOT EXISTS mocthu_sync_jobs (job_id TEXT PRIMARY KEY, book_id TEXT NOT NULL, audio_url TEXT NOT NULL, content_hash TEXT NOT NULL, duration_ms INTEGER NOT NULL, token_count INTEGER NOT NULL, version INTEGER NOT NULL, status TEXT NOT NULL, chunk_count INTEGER NOT NULL DEFAULT 0, aligned_count INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), published_at TIMESTAMPTZ)`;
    await sql`CREATE TABLE IF NOT EXISTS mocthu_sync_chunks (job_id TEXT NOT NULL REFERENCES mocthu_sync_jobs(job_id) ON DELETE CASCADE, part INTEGER NOT NULL, rows JSONB NOT NULL, PRIMARY KEY(job_id,part))`;
    const ready=async()=> (await sql`SELECT * FROM mocthu_sync_jobs WHERE book_id=${id} AND audio_url=${url} AND content_hash=${hash} AND version=${SYNC_VERSION} AND status='ready' ORDER BY published_at DESC LIMIT 1`)[0];
    if(req.method==='GET'){
      const j=await ready();
      if(!j){const old=(await sql`SELECT 1 FROM mocthu_sync_jobs WHERE book_id=${id} AND status='ready' LIMIT 1`)[0];return respond(res,200,{status:old?'stale':'missing',hash});}
      if(d.part!==undefined){const part=Number(d.part);if(d.jobId!==j.job_id||!integer(part,0,j.chunk_count-1))return respond(res,409,{error:'Dữ liệu đồng bộ đã thay đổi. Tải lại sách.'});const row=(await sql`SELECT rows FROM mocthu_sync_chunks WHERE job_id=${j.job_id} AND part=${part}`)[0];return row?respond(res,200,{rows:row.rows}):respond(res,404,{error:'Thiếu dữ liệu đồng bộ.'});}
      return respond(res,200,{status:'ready',jobId:j.job_id,hash, audioUrl:url,durationMs:j.duration_ms,tokenCount:j.token_count,alignedCount:j.aligned_count,chunkCount:j.chunk_count,version:j.version});
    }
    if(d.audioUrl!==url||d.hash!==hash)return respond(res,409,{error:'Audio hoặc nội dung sách đã đổi. Hãy tải lại và nhận diện đúng bản mới.'});
    if(d.action==='begin'){
      if(!integer(d.durationMs,1,MAX_DURATION_MS)||!integer(tokenCount,1,MAX_TOKENS))return respond(res,400,{error:'Bản thử nghiệm tối đa 4 giờ và 250.000 cụm chữ.'});
      const jobId=crypto.randomUUID();
      await sql`DELETE FROM mocthu_sync_jobs WHERE book_id=${id} AND status='draft' AND created_at<now()-interval '1 day'`;
      await sql`INSERT INTO mocthu_sync_jobs(job_id,book_id,audio_url,content_hash,duration_ms,token_count,version,status) VALUES(${jobId},${id},${url},${hash},${d.durationMs},${tokenCount},${SYNC_VERSION},'draft')`;
      return respond(res,200,{jobId,tokenCount});
    }
    if(!uuid(d.jobId))return respond(res,400,{error:'Job không hợp lệ.'});
    const j=(await sql`SELECT * FROM mocthu_sync_jobs WHERE job_id=${d.jobId} AND book_id=${id} AND audio_url=${url} AND content_hash=${hash} AND version=${SYNC_VERSION} AND status='draft'`)[0];
    if(!j)return respond(res,409,{error:'Không còn phiên đồng bộ hợp lệ.'});
    if(d.action==='chunk'){
      if(!integer(d.part,0,Math.ceil(MAX_TOKENS/SYNC_CHUNK)-1)||!validRows(d.rows,tokenCount,j.duration_ms))return respond(res,400,{error:'Timestamp không hợp lệ.'});
      await sql`INSERT INTO mocthu_sync_chunks(job_id,part,rows) VALUES(${j.job_id},${d.part},${JSON.stringify(d.rows)}::jsonb) ON CONFLICT(job_id,part) DO NOTHING`;
      return respond(res,200,{ok:true});
    }
    if(d.action==='commit'){
      if(!integer(d.chunkCount,1,Math.ceil(MAX_TOKENS/SYNC_CHUNK)))return respond(res,400,{error:'Số đoạn đồng bộ không hợp lệ.'});
      // Query only metadata at commit to keep Neon response small. Rows individually validated on insertion.
      const pieces=await sql`SELECT part,jsonb_array_length(rows) AS n,rows -> 0 AS first,rows -> -1 AS last FROM mocthu_sync_chunks WHERE job_id=${j.job_id} ORDER BY part`;
      let last=null,total=0;
      if(pieces.length!==d.chunkCount||pieces.some((p,i)=>{const invalid=p.part!==i||!validRows([p.first],tokenCount,j.duration_ms,last)||!validRows([p.last],tokenCount,j.duration_ms);last=p.last;total+=p.n;return invalid;}))return respond(res,400,{error:'Dữ liệu thiếu hoặc không đúng thứ tự.'});
      if(total<4||total>tokenCount)return respond(res,400,{error:'Không đủ dữ liệu đồng bộ đáng tin cậy.'});
      await sql`UPDATE mocthu_sync_jobs SET status='ready',chunk_count=${d.chunkCount},aligned_count=${total},published_at=now() WHERE job_id=${j.job_id} AND status='draft'`;
      // Keep one ready version per book; old version never served if audio/text mismatch. Do not touch audio or text.
      await sql`DELETE FROM mocthu_sync_jobs WHERE book_id=${id} AND job_id<>${j.job_id} AND status='ready' AND published_at<(SELECT published_at FROM mocthu_sync_jobs WHERE job_id=${j.job_id})`;
      return respond(res,200,{ok:true,alignedCount:total,tokenCount});
    }
    return respond(res,400,{error:'Tác vụ không hợp lệ.'});
  }catch(e){console.error('Read Along:',e);return respond(res,500,{error:'Không xử lý được dữ liệu Read Along. Xem Vercel Logs.'});}
}
