import {randomUUID} from 'node:crypto';
import {database,getBody,isAdmin,sameOrigin,respond,serverError} from '../lib/shared.js';
import {PRIVATE_HEADERS,isPublicBook} from '../lib/visibility.js';
import {MAX_ILLUSTRATIONS,validImageId} from '../public/illustrations-core.js';
import {illustrationBytes,validatePlacement} from '../lib/illustrations.js';
const send=(res,code,data)=>respond(res,code,data,PRIVATE_HEADERS);
const notFound=res=>send(res,404,{error:'Không tìm thấy sách hoặc ảnh minh họa.'});
const validBookId=id=>typeof id==='string'&&id.length>0&&id.length<=120;
async function bookRow(sql,id){
  return (await sql`SELECT value AS book,md5(l.books::text) AS revision FROM mocthu_library l CROSS JOIN LATERAL jsonb_array_elements(l.books) WHERE l.name='main' AND value->>'id'=${id} LIMIT 1`)[0];
}
async function ensureTable(sql){
  await sql`CREATE TABLE IF NOT EXISTS mocthu_illustrations (id TEXT PRIMARY KEY,book_id TEXT NOT NULL,word_index INTEGER NOT NULL CHECK(word_index>=0),signature TEXT NOT NULL,quote TEXT NOT NULL,caption TEXT NOT NULL DEFAULT '',jpeg TEXT NOT NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),UNIQUE(book_id,word_index,signature))`;
}
export default async function handler(req,res){
  if(!['GET','POST'].includes(req.method))return respond(res,405,{error:'Phương thức không hỗ trợ'},{...PRIVATE_HEADERS,Allow:'GET, POST'});
  const admin=isAdmin(req);
  if(req.method==='POST'&&(!sameOrigin(req)||!admin))return send(res,403,{error:'Cần đăng nhập Admin.'});
  let data;
  try{data=req.method==='GET'?(req.query||{}):getBody(req);}catch(e){return send(res,400,{error:e.message});}
  const {bookId}=data;
  if(!validBookId(bookId)||(data.id!==undefined&&!validImageId(data.id)))return send(res,400,{error:'Mã sách hoặc ảnh không hợp lệ.'});
  try{
    const sql=database();
    if(req.method==='GET'){
      // Authorize in the SAME SQL snapshot as the image/metadata lookup. No public Blob URLs.
      try{
        if(data.id){
          const [r]=await sql`SELECT i.jpeg FROM mocthu_illustrations i JOIN mocthu_library l ON l.name='main' CROSS JOIN LATERAL jsonb_array_elements(l.books) b WHERE i.book_id=${bookId} AND i.id=${data.id} AND b->>'id'=i.book_id AND (${admin}::boolean OR NOT (b ? 'visibility') OR b->>'visibility'='public')`;
          if(!r)return notFound(res);
          const bytes=Buffer.from(r.jpeg,'base64');
          return res.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':String(bytes.length),'X-Content-Type-Options':'nosniff',...PRIVATE_HEADERS}).end(bytes);
        }
        const rows=await sql`SELECT i.id,i.word_index AS word,i.signature,i.quote,i.caption,i.updated_at AS "updatedAt" FROM mocthu_library l CROSS JOIN LATERAL jsonb_array_elements(l.books) b LEFT JOIN mocthu_illustrations i ON i.book_id=b->>'id' WHERE l.name='main' AND b->>'id'=${bookId} AND (${admin}::boolean OR NOT (b ? 'visibility') OR b->>'visibility'='public') ORDER BY i.word_index,i.id`;
        if(!rows.length)return notFound(res);
        return send(res,200,{items:rows.filter(r=>r.id)});
      }catch(e){
        if(e?.code!=='42P01')throw e;
        // Existing installations have no illustration table until the first upload.
        const row=await bookRow(sql,bookId);
        return !row||(!admin&&!isPublicBook(row.book))||data.id?notFound(res):send(res,200,{items:[]});
      }
    }
    if(!['save','remove'].includes(data.action))return send(res,400,{error:'Thao tác không hợp lệ.'});
    const row=await bookRow(sql,bookId);if(!row)return notFound(res);
    if(data.action==='remove'){
      if(!validImageId(data.id))return send(res,400,{error:'Mã ảnh không hợp lệ.'});
      try{const deleted=await sql`DELETE FROM mocthu_illustrations WHERE book_id=${bookId} AND id=${data.id} RETURNING id`;return deleted.length?send(res,200,{ok:true}):notFound(res);}
      catch(e){if(e?.code==='42P01')return notFound(res);throw e;}
    }
    let p,jpeg=null;
    try{p=validatePlacement(row.book.content,data);if(data.jpeg!==undefined)jpeg=illustrationBytes(data.jpeg).toString('base64');if(!data.id&&!jpeg)throw Error('Hãy chọn ảnh trước khi lưu.');}
    catch(e){return send(res,e.status||400,{error:e.message});}
    await ensureTable(sql);
    const id=data.id||randomUUID();let result;
    try{
      if(data.id){
        result=await sql`UPDATE mocthu_illustrations SET word_index=${p.word},signature=${p.signature},quote=${p.quote},caption=${p.caption},jpeg=COALESCE(${jpeg},jpeg),updated_at=now() WHERE book_id=${bookId} AND id=${id} AND EXISTS(SELECT 1 FROM mocthu_library WHERE name='main' AND md5(books::text)=${row.revision}) RETURNING id`;
      }else{
        result=await sql`INSERT INTO mocthu_illustrations(id,book_id,word_index,signature,quote,caption,jpeg) SELECT ${id},${bookId},${p.word},${p.signature},${p.quote},${p.caption},${jpeg} WHERE EXISTS(SELECT 1 FROM mocthu_library WHERE name='main' AND md5(books::text)=${row.revision}) AND (SELECT count(*) FROM mocthu_illustrations WHERE book_id=${bookId})<${MAX_ILLUSTRATIONS} ON CONFLICT(book_id,word_index,signature) DO NOTHING RETURNING id`;
      }
    }catch(e){if(e?.code==='23505')return send(res,409,{error:'Đoạn này đã có ảnh. Hãy chọn ảnh đó để thay thế.'});throw e;}
    if(!result.length)return send(res,409,{error:'Vị trí đã có ảnh, sách đã đổi hoặc đã đạt giới hạn 200 ảnh. Hãy tải lại.'});
    return send(res,200,{id});
  }catch(e){return serverError(res,e);}
}
