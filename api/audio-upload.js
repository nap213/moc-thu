import { handleUpload } from '@vercel/blob/client';
import { isAdmin, sameOrigin, respond, booksTable } from '../lib/shared.js';
import { audioSQL, fetchBook, cleanBookId } from '../lib/audio.js';
import { MAX_AUDIO_BYTES, AUDIO_TYPES, isUploadedPath } from '../lib/upload-policy.js';

export default async function handler(req,res){
  if(req.method!=='POST')return respond(res,405,{error:'Chỉ nhận POST'});
  if(!sameOrigin(req))return respond(res,403,{error:'Origin không hợp lệ'});
  if(!process.env.BLOB_READ_WRITE_TOKEN)return respond(res,503,{error:'Thiếu BLOB_READ_WRITE_TOKEN'});
  try{
    const data=typeof req.body==='string'?JSON.parse(req.body):req.body;
    const result=await handleUpload({body:data,request:req,
      onBeforeGenerateToken:async(pathname,clientPayload)=>{
        if(!isAdmin(req))throw new Error('Cần đăng nhập Admin');
        let info;try{info=JSON.parse(clientPayload||'{}');}catch{throw new Error('Thông tin upload sai');}
        if(!cleanBookId(info.bookId)||!isUploadedPath(info.bookId,pathname))throw new Error('Đường dẫn upload sai');
        const sql=audioSQL();await booksTable();
        if(!await fetchBook(sql,info.bookId,true))throw new Error('Sách không tồn tại');
        return {allowedContentTypes:AUDIO_TYPES,maximumSizeInBytes:MAX_AUDIO_BYTES,addRandomSuffix:true,
          tokenPayload:JSON.stringify({bookId:info.bookId})};
      },
      onUploadCompleted:async({blob,tokenPayload})=>{
        // The SDK verifies the callback. Do not activate audio here: cancellation,
        // delayed callbacks, or a newer upload must not replace the current audio.
        const info=JSON.parse(tokenPayload||'{}');
        if(!isUploadedPath(info.bookId,blob.pathname))throw new Error('Upload callback invalid');
        // The authenticated confirmUpload request activates the completed file.
      }
    });
    return res.status(200).json(result);
  }catch(e){console.error('Upload error',e);return respond(res,400,{error:e.message||'Không upload được'});}
}
