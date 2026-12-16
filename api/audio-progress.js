import { respond, sameOrigin, isAdmin } from '../lib/shared.js';
import { audioSQL, ensureAudioTables, cleanBookId, fetchBook } from '../lib/audio.js';
import {missingRelation} from '../lib/reader-fast.js';
import {isChapterId} from '../lib/chapters.js';
async function ensureChapterProgress(sql){await sql`CREATE TABLE IF NOT EXISTS mocthu_chapter_progress (book_id TEXT NOT NULL, device_id TEXT NOT NULL, chapter_id TEXT NOT NULL, audio_url TEXT NOT NULL, seconds DOUBLE PRECISION NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(book_id,device_id))`;}
const validDevice=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
export default async function handler(req,res){
  if(!['GET','POST'].includes(req.method))return respond(res,405,{error:'Không hỗ trợ method'});
  if(req.method==='POST'&&!sameOrigin(req))return respond(res,403,{error:'Origin không hợp lệ'});
  const q=req.method==='GET'?(req.query||{}):(typeof req.body==='string'?JSON.parse(req.body):req.body)||{};
  const {bookId,deviceId}=q;
  if(!cleanBookId(bookId)||!validDevice(deviceId))return respond(res,400,{error:'Mã sách/thiết bị không hợp lệ'});
  try{
    const sql=audioSQL();
    if(!await fetchBook(sql,bookId,isAdmin(req)))return respond(res,404,{error:'Không tìm thấy sách.'});
    if(q.chapter==='1'){
      if(req.method==='GET'){
        let rows;const read=()=>sql`SELECT chapter_id AS "chapterId",audio_url AS "audioUrl",seconds FROM mocthu_chapter_progress WHERE book_id=${bookId} AND device_id=${deviceId}`;
        try{rows=await read();}catch(e){if(!missingRelation(e))throw e;return respond(res,200,{found:false});}
        return respond(res,200,{found:rows.length>0,...rows[0]});
      }
      const {chapterId,audioUrl}=q,seconds=Number(q.seconds);
      if(!isChapterId(chapterId)||typeof audioUrl!=='string'||audioUrl.length>2048||!/^https:\/\//.test(audioUrl)||!Number.isFinite(seconds)||seconds<0||seconds>86400)return respond(res,400,{error:'Tiến độ chương không hợp lệ.'});
      const save=()=>sql`INSERT INTO mocthu_chapter_progress(book_id,device_id,chapter_id,audio_url,seconds) VALUES(${bookId},${deviceId},${chapterId},${audioUrl},${seconds}) ON CONFLICT(book_id,device_id) DO UPDATE SET chapter_id=excluded.chapter_id,audio_url=excluded.audio_url,seconds=excluded.seconds,updated_at=now()`;
      try{await save();}catch(e){if(!missingRelation(e))throw e;await ensureChapterProgress(sql);await save();}return respond(res,200,{ok:true});
    }
    if(req.method==='GET'){
      const read=()=>sql`SELECT part_no,seconds FROM mocthu_audio_progress WHERE book_id=${bookId} AND device_id=${deviceId}`;
      let r;try{r=await read();}catch(e){if(!missingRelation(e))throw e;await ensureAudioTables(sql);r=await read();}
      return respond(res,200,{found:r.length>0,partNo:r[0]?.part_no||0,seconds:r[0]?.seconds||0});
    }
    const partNo=Number(q.partNo),seconds=Number(q.seconds);
    if(!Number.isInteger(partNo)||partNo<0||partNo>10000||!Number.isFinite(seconds)||seconds<0||seconds>86400)return respond(res,400,{error:'Tiến độ sai'});
    const save=()=>sql`INSERT INTO mocthu_audio_progress(book_id,device_id,part_no,seconds) VALUES(${bookId},${deviceId},${partNo},${seconds})
      ON CONFLICT (book_id,device_id) DO UPDATE SET part_no=${partNo},seconds=${seconds},updated_at=now()`;
    try{await save();}catch(e){if(!missingRelation(e))throw e;await ensureAudioTables(sql);await save();}
    return respond(res,200,{ok:true});
  }catch(e){console.error('audio progress',e);return respond(res,503,{error:'Không lưu được tiến độ trên Neon'});}
}
