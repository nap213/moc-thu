import { put, head, list, del } from '@vercel/blob';
import crypto from 'node:crypto';
import { isAdmin, sameOrigin, respond, booksTable } from '../lib/shared.js';
import { audioSQL, ensureAudioTables, fetchBook, hashBook, splitBook, cleanBookId } from '../lib/audio.js';
import { MAX_AUDIO_BYTES, AUDIO_TYPES, isUploadedPath, eligibleOldUpload } from '../lib/upload-policy.js';
import {readerSnapshot,ensureSyncTables,missingRelation,publicHeaders,readerCacheVersion} from '../lib/reader-fast.js';
import {chapterCatalog,chapterModeId,chapterLayoutId,isChapterId} from '../lib/chapters.js';
import {formatSnapshot,BUNDLE_LIMIT,MAX_BUNDLE_BYTES} from '../lib/reader-fast.js';
const MODEL='gemini-3.8-flash-tts';
const MAX_DAILY=40; // protective per-project cap; Google imposes its own smaller quotas.

async function generateWav(text,voice) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),54_000);
  let response;
  try {
    response=await fetch('https://generativelanguage.googleapis.com/v1beta/interactions',{
      method:'POST', signal:controller.signal,
      headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},
      body:JSON.stringify({model:MODEL,input:[{type:'user_input',content:[{type:'text',text,
        annotations:[{type:'speech_metadata',style:'Read this Vietnamese passage completely, clearly, in a steady audiobook narrator voice. No commentary.'}]}]}],
        response_format:{type:'audio',mime_type:'audio/wav'},generation_config:{speech_config:[{voice}]}})
    });
  } finally {clearTimeout(timer);}
  if(!response.ok){
    const detail=await response.text().catch(()=> '');
    console.error('Gemini generate error',response.status,detail.slice(0,400));
    const error=new Error(response.status===429?'Gemini đã chạm quota (429); thử lại sau.':`Gemini trả lỗi ${response.status}. Kiểm tra quyền model/API key.`);
    error.status=response.status===429?429:502;throw error;
  }
  const payload=await response.json();
  const output=payload.interaction||payload;
  const items=(output.steps||[]).filter(s=>s.type==='model_output').flatMap(s=>s.content||[]);
  const b64=items.filter(p=>p.type==='audio' && typeof p.data==='string').at(-1)?.data||output.output_audio?.data||output.outputAudio?.data;
  if(!b64)throw new Error('Gemini không trả WAV; kiểm tra Vercel logs.');
  const bytes=Buffer.from(b64,'base64');
  if(bytes.length<44 || bytes.toString('ascii',0,4)!=='RIFF' || bytes.toString('ascii',8,12)!=='WAVE')throw new Error('WAV không hợp lệ.');
  if(bytes.length>22_000_000)throw new Error('Đoạn WAV quá lớn; cần giảm kích thước đoạn.');
  return bytes;
}
async function currentAudio(sql,id,book) {
  const meta=(await sql`SELECT * FROM mocthu_audio_assets WHERE book_id=${id}`)[0];
  if(!meta)return {mode:'none',status:'missing',parts:[],totalParts:0};
  const stale=meta.mode==='generated' && meta.content_hash!==hashBook(book);
  if(stale)return {mode:'generated',status:'stale',parts:[],totalParts:meta.total_parts};
  if(meta.mode==='uploaded')return {mode:'uploaded',status:'ready',parts:[{url:meta.uploaded_url,partNo:0}],totalParts:1};
  const rows=await sql`SELECT part_no,url FROM mocthu_audio_clips WHERE book_id=${id} AND content_hash=${meta.content_hash} ORDER BY part_no ASC`;
  return {mode:'generated',status:meta.status,parts:rows.map(r=>({partNo:r.part_no,url:r.url})),totalParts:meta.total_parts};
}
export default async function handler(req,res){
  if(!['GET','POST'].includes(req.method))return respond(res,405,{error:'Method không hỗ trợ'});
  if(req.method==='POST' && (!sameOrigin(req)||!isAdmin(req)))return respond(res,403,{error:'Cần đăng nhập admin.'});
  try{
    const data=req.method==='POST'?(typeof req.body==='string'?JSON.parse(req.body):req.body)||{}:req.query||{};
    const bookId=data.bookId;
    if(!cleanBookId(bookId))return respond(res,400,{error:'Mã sách không hợp lệ.'});
    const sql=audioSQL(),admin=isAdmin(req);
    if(req.method==='GET'&&data.legacyPrefix==='1'){
      const book=await fetchBook(sql,bookId,admin);if(!book||isChapterId(bookId))return respond(res,404,{error:'Không tìm thấy sách.'});
      const catalog=await chapterCatalog(sql,book),clip=catalog.chapters.find(c=>c.legacy&&c.hash===data.hash&&c.id===data.clipId);
      if(!catalog.enabled||!clip)return respond(res,409,{error:'Audio dài không còn khớp phần đầu sách.'});
      const job=(await sql`SELECT * FROM mocthu_sync_jobs WHERE job_id=${clip.jobId} AND book_id=${bookId} AND audio_url=${clip.url} AND content_hash=${clip.hash} AND status='ready' AND version=1`)[0];
      if(!job||Number(job.token_count)!==clip.end)return respond(res,409,{error:'Read Along cũ không còn khớp.'});
      if(data.part!==undefined){const part=Number(data.part);if(data.jobId!==job.job_id||!Number.isSafeInteger(part)||part<0||part>=job.chunk_count)return respond(res,409,{error:'Timestamp đã đổi.'});const row=(await sql`SELECT rows FROM mocthu_sync_chunks WHERE job_id=${job.job_id} AND part=${part}`)[0];return row?respond(res,200,{rows:row.rows}):respond(res,404,{error:'Thiếu timestamp.'});}
      const readAlong={status:'ready',hash:clip.hash,audioUrl:clip.url,jobId:job.job_id,durationMs:job.duration_ms,tokenCount:job.token_count,alignedCount:job.aligned_count,chunkCount:job.chunk_count,version:job.version};
      const bundle={parts:[{url:clip.url}],readAlong};
      if(job.aligned_count<=BUNDLE_LIMIT){const chunks=(await sql`SELECT rows FROM mocthu_sync_chunks WHERE job_id=${job.job_id} ORDER BY part` ).map(r=>r.rows);const full={...bundle,readAlong:{...readAlong,chunks}};if(chunks.length===job.chunk_count&&Buffer.byteLength(JSON.stringify(full),'utf8')<=MAX_BUNDLE_BYTES)return respond(res,200,full);}
      return respond(res,200,bundle);
    }
    if(req.method==='GET'&&data.chapters==='1'){
      const book=await fetchBook(sql,bookId,admin);if(!book||isChapterId(bookId))return respond(res,404,{error:'Không tìm thấy sách.'});
      let catalog;try{catalog=await chapterCatalog(sql,book);}catch(e){if(!missingRelation(e))throw e;await ensureAudioTables(sql);await ensureSyncTables(sql);catalog=await chapterCatalog(sql,book);}
      if(data.hash&&data.hash!==catalog.hash)return respond(res,409,{error:'Sách vừa thay đổi.'});
      return respond(res,200,catalog,publicHeaders(data));
    }
    if(req.method==='GET'&&data.reader==='1'&&isChapterId(bookId)){
      const book=await fetchBook(sql,bookId,admin);if(!book)return respond(res,404,{error:'Chương không tồn tại.'});
      const hash=hashBook(book);if(data.hash!==hash)return respond(res,409,{error:'Chương vừa thay đổi.'});
      const read=async()=> (await sql`SELECT to_jsonb(a) AS asset,to_jsonb(j) AS job,CASE WHEN ${data.version!=='1'}::boolean AND j.aligned_count<=${BUNDLE_LIMIT} THEN (SELECT jsonb_agg(c.rows ORDER BY c.part) FROM mocthu_sync_chunks c WHERE c.job_id=j.job_id) ELSE NULL END AS chunks FROM mocthu_audio_assets a LEFT JOIN LATERAL (SELECT * FROM mocthu_sync_jobs WHERE book_id=a.book_id AND audio_url=a.uploaded_url AND content_hash=${hash} AND status='ready' AND version=1 ORDER BY published_at DESC,job_id DESC LIMIT 1) j ON TRUE WHERE a.book_id=${bookId} AND a.content_hash=${hash}`)[0];
      let row;try{row=await read();}catch(e){if(!missingRelation(e))throw e;await ensureAudioTables(sql);await ensureSyncTables(sql);row=await read();}
      const bundle=formatSnapshot({book,...row},hash),cacheVersion=readerCacheVersion(bundle);
      return respond(res,200,data.version==='1'?{cacheVersion}:{...bundle,cacheVersion},publicHeaders(data));
    }
    if(req.method==='GET'&&data.reader==='1'){
      if(typeof data.hash!=='string'||!/^([a-f0-9]{64})$/.test(data.hash))return respond(res,400,{error:'Phiên bản sách không hợp lệ.'});
      let bundle;
      try{bundle=await readerSnapshot(sql,bookId,data.hash,data.version!=='1',admin);}catch(e){if(!missingRelation(e))throw e;await booksTable();await ensureAudioTables(sql);await ensureSyncTables(sql);bundle=await readerSnapshot(sql,bookId,data.hash,data.version!=='1',admin);}
      if(!bundle)return respond(res,404,{error:'Không tìm thấy cuốn sách.'});
      if(bundle.status==='book-changed')return respond(res,409,{error:'Sách vừa thay đổi. Hãy tải lại thư viện.'});
      const cacheVersion=readerCacheVersion(bundle);
      return respond(res,200,data.version==='1'?{cacheVersion}:{...bundle,cacheVersion},publicHeaders(data));
    }
    await booksTable(); await ensureAudioTables(sql);
    const book=await fetchBook(sql,bookId,admin);
    if(!book)return respond(res,404,{error:'Không tìm thấy cuốn sách.'});
    if(req.method==='GET')return respond(res,200,await currentAudio(sql,bookId,book));
    const action=data.action;
    if(action==='chapterLayout'){
      if(isChapterId(bookId)||!['combined','separate','hybrid'].includes(data.layout))return respond(res,400,{error:'Bố cục không hợp lệ.'});
      await ensureSyncTables(sql);const catalog=await chapterCatalog(sql,book);
      if(catalog.enabled)return respond(res,409,{error:'Chuyển về audio toàn sách trước khi đổi bố cục.'});
      if(data.layout==='hybrid'&&!catalog.legacyAvailable)return respond(res,409,{error:'Audio dài hoặc Read Along cũ không khớp phần đầu sách; chưa thể nối.'});
      const id=chapterLayoutId(bookId);
      await sql`INSERT INTO mocthu_audio_assets(book_id,mode,status,content_hash,total_parts) VALUES(${id},'chapter-layout','ready',${data.layout},0) ON CONFLICT(book_id) DO UPDATE SET mode='chapter-layout',content_hash=${data.layout},updated_at=now()`;
      return respond(res,200,{ok:true});
    }
    if(action==='chapterMode'){
      if(isChapterId(bookId)||typeof data.enabled!=='boolean')return respond(res,400,{error:'Chế độ không hợp lệ.'});
      await ensureSyncTables(sql);const catalog=await chapterCatalog(sql,book);
      if(data.enabled&&(!catalog.chapters.length||catalog.chapters.some(c=>c.status!=='ready')))return respond(res,409,{error:'Cần audio đúng phiên bản cho tất cả chương hiện có trước khi bật.'});
      const modeId=chapterModeId(bookId);
      if(data.enabled)await sql`INSERT INTO mocthu_audio_assets(book_id,mode,status,content_hash,total_parts) VALUES(${modeId},'chapter-mode','ready','',0) ON CONFLICT(book_id) DO UPDATE SET mode='chapter-mode',status='ready',updated_at=now()`;
      else await sql`DELETE FROM mocthu_audio_assets WHERE book_id=${modeId} AND mode='chapter-mode'`;
      return respond(res,200,{enabled:data.enabled});
    }
    if(isChapterId(bookId)&&!['confirmUpload','listOldUploads','deleteOldUpload'].includes(action))return respond(res,400,{error:'Chương chỉ hỗ trợ file MP3/WAV upload.'});
    if(action==='start'){
      if(!process.env.GEMINI_API_KEY || !process.env.BLOB_READ_WRITE_TOKEN)return respond(res,503,{error:'Chưa cấu hình GEMINI_API_KEY hoặc BLOB_READ_WRITE_TOKEN'});
      const hash=hashBook(book); const parts=splitBook(book.content);if(!parts.length)return respond(res,400,{error:'Sách trống.'});
      // Refuse very long bulk jobs; admin can upload an externally created MP3 instead.
      if(parts.length>1500)return respond(res,413,{error:'Sách quá dài cho chế độ tạo Gemini trực tiếp; hãy dùng MP3 upload hoặc chia thành nhiều cuốn.'});
      const existing=(await sql`SELECT * FROM mocthu_audio_assets WHERE book_id=${bookId}`)[0];
      if(existing?.mode==='generated'&&existing?.content_hash===hash){
        return respond(res,200,await currentAudio(sql,bookId,book));
      }
      await sql`INSERT INTO mocthu_audio_assets(book_id,mode,status,content_hash,total_parts,uploaded_url,uploaded_mime)
        VALUES(${bookId},'generated','generating',${hash},${parts.length},NULL,NULL)
        ON CONFLICT (book_id) DO UPDATE SET mode='generated',status='generating',content_hash=${hash},total_parts=${parts.length},uploaded_url=NULL,uploaded_mime=NULL,updated_at=now()`;
      return respond(res,200,await currentAudio(sql,bookId,book));
    }
    if(action==='next'){
      if(!process.env.GEMINI_API_KEY || !process.env.BLOB_READ_WRITE_TOKEN)return respond(res,503,{error:'Thiếu GEMINI_API_KEY hoặc BLOB_READ_WRITE_TOKEN'});
      const meta=(await sql`SELECT * FROM mocthu_audio_assets WHERE book_id=${bookId}`)[0];
      const hash=hashBook(book);
      if(!meta||meta.mode!=='generated'||meta.content_hash!==hash)return respond(res,409,{error:'Chưa bắt đầu hoặc sách đã thay đổi. Nhấn Tạo audio để bắt đầu lại.'});
      if(meta.status==='ready')return respond(res,200,await currentAudio(sql,bookId,book));
      const parts=splitBook(book.content);
      const completed=await sql`SELECT part_no FROM mocthu_audio_clips WHERE book_id=${bookId} AND content_hash=${hash}`;
      const saved=new Set(completed.map(r=>r.part_no));
      let idx=parts.findIndex((_,i)=>!saved.has(i));
      if(idx===-1){
        await sql`UPDATE mocthu_audio_assets SET status='ready',updated_at=now() WHERE book_id=${bookId} AND content_hash=${hash}`;
        return respond(res,200,await currentAudio(sql,bookId,book));
      }
      await sql`CREATE TABLE IF NOT EXISTS mocthu_audio_quota (day DATE PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0)`;
      const quota=await sql`INSERT INTO mocthu_audio_quota(day,count) VALUES (CURRENT_DATE,1)
        ON CONFLICT(day) DO UPDATE SET count=mocthu_audio_quota.count+1 WHERE mocthu_audio_quota.count < ${MAX_DAILY} RETURNING count`;
      if(!quota.length)return respond(res,429,{error:`Đã đạt giới hạn bảo vệ ${MAX_DAILY} đoạn/ngày. Hôm sau vào trang admin và bấm Tiếp tục tạo; các đoạn cũ vẫn còn.`});
      const voice=['Kore','Puck','Aoede','Charon'].includes(data.voice)?data.voice:'Kore';
      const wav=await generateWav(parts[idx],voice);
      // Filename random and immutable to prevent cache stale after edits.
      const blob=await put(`mocthu/audio/${bookId}/${hash.slice(0,12)}-${idx}-${crypto.randomUUID()}.wav`,wav,{access:'public',contentType:'audio/wav',addRandomSuffix:false});
      // If book is edited while generating, metadata of the previous version is not used.
      await sql`INSERT INTO mocthu_audio_clips(book_id,content_hash,part_no,url) VALUES(${bookId},${hash},${idx},${blob.url}) ON CONFLICT DO NOTHING`;
      const latest=await sql`SELECT * FROM mocthu_audio_assets WHERE book_id=${bookId}`;
      if(latest[0]?.content_hash===hash){
        const count=(await sql`SELECT COUNT(*)::int AS n FROM mocthu_audio_clips WHERE book_id=${bookId} AND content_hash=${hash}`)[0].n;
        if(count>=parts.length)await sql`UPDATE mocthu_audio_assets SET status='ready',updated_at=now() WHERE book_id=${bookId} AND content_hash=${hash}`;
      }
      return respond(res,200,await currentAudio(sql,bookId,book));
    }
    if(action==='confirmUpload'){
      if(isChapterId(bookId)&&data.expectedHash!==hashBook(book))return respond(res,409,{error:'Nội dung chương đã đổi trong lúc upload. Kiểm tra lại file trước khi tải lên.'});
      if(!process.env.BLOB_READ_WRITE_TOKEN)return respond(res,503,{error:'Vercel Blob chưa cấu hình.'});
      const url=String(data.url||'');
      let pathname;
      try{const u=new URL(url);if(u.protocol!=='https:'||u.search||u.hash||url.length>2048)throw Error();pathname=decodeURIComponent(u.pathname.slice(1));}catch{return respond(res,400,{error:'URL file sai.'});}
      if(!isUploadedPath(bookId,pathname))return respond(res,403,{error:'Đường dẫn file không hợp lệ.'});
      let blob;
      try{blob=await head(pathname);}catch{return respond(res,400,{error:'Không xác nhận được file đã upload lên Blob.'});}
      if(blob.url!==url||blob.pathname!==pathname||!AUDIO_TYPES.includes(blob.contentType)||blob.size<=0||blob.size>MAX_AUDIO_BYTES)return respond(res,400,{error:'File không hợp lệ hoặc vượt 1 GB.'});
      // Serialize activation and retirement for this book. A retired object can never be reattached.
      const [, rows]=await sql.transaction([
        sql`SELECT pg_advisory_xact_lock(hashtext(${bookId})::bigint)`,
        sql`INSERT INTO mocthu_audio_assets(book_id,mode,status,content_hash,total_parts,uploaded_url,uploaded_mime)
          SELECT ${bookId},'uploaded','ready',${hashBook(book)},1,${blob.url},${blob.contentType}
          WHERE NOT EXISTS(SELECT 1 FROM mocthu_audio_retired_uploads WHERE pathname=${pathname})
          ON CONFLICT(book_id) DO UPDATE SET mode='uploaded',status='ready',content_hash=${hashBook(book)},total_parts=1,uploaded_url=${blob.url},uploaded_mime=${blob.contentType},updated_at=now()
          RETURNING book_id`
      ]);
      if(!rows.length)return respond(res,409,{error:'File đã được đánh dấu xóa. Hãy upload lại.'});
      return respond(res,200,await currentAudio(sql,bookId,book));
    }
    if(action==='listOldUploads'){
      if(!process.env.BLOB_READ_WRITE_TOKEN)return respond(res,503,{error:'Vercel Blob chưa cấu hình.'});
      const cursor=typeof data.cursor==='string'&&data.cursor.length<4096?data.cursor:undefined;
      const page=await list({prefix:`mocthu/audio/${bookId}/user-`,limit:100,...(cursor?{cursor}:{})});
      const refs=await sql`SELECT uploaded_url AS url FROM mocthu_audio_assets WHERE uploaded_url IS NOT NULL UNION SELECT url FROM mocthu_audio_clips`;
      const active=new Set(refs.map(r=>r.url));
      return respond(res,200,{files:page.blobs.filter(b=>eligibleOldUpload(bookId,b,active)).map(b=>({pathname:b.pathname,size:b.size,uploadedAt:b.uploadedAt})),cursor:page.hasMore?page.cursor:null});
    }
    if(action==='deleteOldUpload'){
      if(!process.env.BLOB_READ_WRITE_TOKEN)return respond(res,503,{error:'Vercel Blob chưa cấu hình.'});
      const pathname=data.pathname;
      if(!isUploadedPath(bookId,pathname))return respond(res,403,{error:'Chỉ xóa file upload cũ của đúng sách này.'});
      let blob;try{blob=await head(pathname);}catch{return respond(res,400,{error:'Không tìm thấy hoặc không đọc được file Blob.'});}
      if(blob.pathname!==pathname||!eligibleOldUpload(bookId,blob,new Set()))return respond(res,409,{error:'File mới upload chưa đủ 15 phút hoặc không hợp lệ.'});
      // Lock, recheck references, and tombstone before deletion. Failed deletion can be retried.
      const [, rows]=await sql.transaction([
        sql`SELECT pg_advisory_xact_lock(hashtext(${bookId})::bigint)`,
        sql`INSERT INTO mocthu_audio_retired_uploads(pathname) SELECT ${pathname}
          WHERE NOT EXISTS(SELECT 1 FROM mocthu_audio_assets WHERE uploaded_url=${blob.url})
          AND NOT EXISTS(SELECT 1 FROM mocthu_audio_clips WHERE url=${blob.url})
          ON CONFLICT(pathname) DO UPDATE SET retired_at=mocthu_audio_retired_uploads.retired_at RETURNING pathname`
      ]);
      if(!rows.length)return respond(res,409,{error:'File đang được sử dụng; không xóa.'});
      try{await del(pathname);}catch(e){console.error('Blob cleanup failed',e);return respond(res,502,{error:'Chưa xóa được file trong Blob. Có thể thử lại; audio đang dùng không bị thay đổi.'});}
      return respond(res,200,{deleted:true});
    }
    if(action==='remove'){
      await sql`DELETE FROM mocthu_audio_assets WHERE book_id=${bookId}`;
      // Old blobs remain stored until cleaned up in Vercel Blob dashboard; avoid accidental deletion of files in use.
      return respond(res,200,{mode:'none',status:'missing',parts:[],totalParts:0});
    }
    return respond(res,400,{error:'Tác vụ không hợp lệ.'});
  }catch(err){console.error('audio api error',err);return respond(res,err.status||500,{error:err.status?err.message:'Lỗi xử lý audio; xem Vercel Logs.'});}
}
