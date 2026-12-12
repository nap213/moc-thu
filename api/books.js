import {randomUUID} from 'node:crypto';
import {coverBytes,coverFields} from '../lib/cover.js';
import { respond,sameOrigin,isAdmin,getBody,booksTable,sanitizeBook,serverError,database } from '../lib/shared.js';
import {missingRelation,publicHeaders} from '../lib/reader-fast.js';
export default async function handler(req,res) {
  if(!['GET','PUT','POST'].includes(req.method))return respond(res,405,{error:'Phương thức không hỗ trợ'},{Allow:'GET, PUT, POST'});
  if(req.method!=='GET' && !sameOrigin(req))return respond(res,403,{error:'Origin không hợp lệ'});
  if(req.method!=='GET' && !isAdmin(req))return respond(res,401,{error:'Cần đăng nhập admin'});
  try {
    if(req.method==='POST'){
      if(req.query?.cover!=='1')return respond(res,400,{error:'Yêu cầu không hợp lệ.'});
      let bytes;
      try {bytes=coverBytes(getBody(req).jpeg);}
      catch(e){return respond(res,400,{error:e.message});}
      try {
        const {put}=await import('@vercel/blob');
        const blob=await put('mocthu/covers/'+randomUUID()+'.jpg',bytes,{
          access:'public',contentType:'image/jpeg',addRandomSuffix:false
        });
        return respond(res,201,coverFields(blob.url));
      }catch{
        return respond(res,502,{error:'Không tải được ảnh bìa lên kho lưu trữ. Hãy thử lại.'});
      }
    }
    if(req.method==='PUT') {
      let data;
      try {data=getBody(req);}catch(e){return respond(res,400,{error:e.message});}
      if(!Array.isArray(data.books) || data.books.length>500)return respond(res,400,{error:'Thư viện không hợp lệ (tối đa 500 cuốn)'});
      let next;
      try {
        next=data.books.map(sanitizeBook);
        if(new Set(next.map(book=>book.id)).size!==next.length) throw new Error('Mã sách bị trùng');
      } catch(e) {return respond(res,400,{error:e.message});}
      const sql=await booksTable();
      if(typeof data.revision!=='string')return respond(res,409,{error:'Hãy tải lại trang trước khi lưu (thiếu phiên bản thư viện).'});
      const saved=await sql`UPDATE mocthu_library SET books=${JSON.stringify(next)}::jsonb,updated_at=now() WHERE name='main' AND md5(books::text)=${data.revision} RETURNING md5(books::text) AS revision`;
      if(!saved.length)return respond(res,409,{error:'Thư viện đã thay đổi ở phiên khác. Sao lưu nội dung đang sửa, tải lại trang rồi thử lại.'});
      return respond(res,200,{books:next,revision:saved[0].revision});
    }
    let sql=database(),result;
    const versionOnly=req.query?.reader==='1'&&req.query?.version==='1';
    const read=()=>versionOnly?sql`SELECT md5(books::text) AS revision FROM mocthu_library WHERE name='main'`:sql`SELECT books,md5(books::text) AS revision FROM mocthu_library WHERE name='main'`;
    try{result=await read();}catch(e){if(!missingRelation(e))throw e;sql=await booksTable();result=await read();}
    if(!result.length){sql=await booksTable();result=await read();}
    if(versionOnly)return respond(res,200,{revision:result[0]?.revision},publicHeaders(req.query));
    let books=result[0]?.books||[];
    if(typeof books==='string')books=JSON.parse(books);
    return respond(res,200,{books,revision:result[0]?.revision},req.query?.reader==='1'?publicHeaders(req.query):{});
  } catch(e) {return serverError(res,e);}
}
