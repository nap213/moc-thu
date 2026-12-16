import crypto from 'node:crypto';
import {respond,isAdmin,booksTable,getBody,serverError} from '../lib/shared.js';
import {ensureAudioTables} from '../lib/audio.js';
import {sections,applyEdit,digest,wordCount,MAX_BOOK_BYTES} from '../lib/ai-core.js';
import * as auth from '../lib/ai-auth.js';
import {visibleBooks,isPublicBook} from '../lib/visibility.js';
const fail=(res,code,error)=>respond(res,code,{error});
const defaults={read:true,edit:true,append:true,direct:false};
async function setup(){const sql=await booksTable();await sql`CREATE TABLE IF NOT EXISTS mocthu_ai_settings (id INT PRIMARY KEY, perms JSONB NOT NULL)`;await sql`INSERT INTO mocthu_ai_settings VALUES (1,${JSON.stringify(defaults)}::jsonb) ON CONFLICT DO NOTHING`;
await sql`CREATE TABLE IF NOT EXISTS mocthu_ai_drafts (id TEXT PRIMARY KEY,book_id TEXT NOT NULL,base_hash TEXT NOT NULL,old_content TEXT NOT NULL,new_content TEXT NOT NULL,note TEXT NOT NULL,actor TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',created_at TIMESTAMPTZ DEFAULT now(),resolved_at TIMESTAMPTZ)`;
await sql`CREATE TABLE IF NOT EXISTS mocthu_ai_history (id TEXT PRIMARY KEY,book_id TEXT NOT NULL,before_content TEXT NOT NULL,after_content TEXT NOT NULL,note TEXT NOT NULL,actor TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now())`;return sql;}
async function library(sql){const r=(await sql`SELECT books,md5(books::text) AS revision,updated_at FROM mocthu_library WHERE name='main'`)[0];return {...r,books:typeof r.books==='string'?JSON.parse(r.books):r.books};}
async function publish(sql,id,actor){
 const d=(await sql`SELECT * FROM mocthu_ai_drafts WHERE id=${id} AND status='pending'`)[0];if(!d)return {error:'Bản nháp không còn chờ duyệt'};
 const l=await library(sql),book=l.books.find(b=>b.id===d.book_id);if(!book||(actor==='Dot'&&!isPublicBook(book))||digest(book.content)!==d.base_hash||book.content!==d.old_content)return {error:'Sách đã thay đổi. Tạo bản nháp mới dựa trên bản hiện tại.'};
 const next=l.books.map(b=>b.id===book.id?{...b,content:d.new_content}:b);
 if(Buffer.byteLength(d.new_content,'utf8')>MAX_BOOK_BYTES||Buffer.byteLength(JSON.stringify(next),'utf8')>3500000)return {error:'Thư viện vượt giới hạn lưu trữ hiện tại'};
 const h=crypto.randomUUID();
 // One atomic statement: lock pending draft, CAS library, insert history, resolve draft.
 const result=await sql`WITH locked AS MATERIALIZED (SELECT id FROM mocthu_ai_drafts WHERE id=${id} AND status='pending' FOR UPDATE), changed AS (UPDATE mocthu_library SET books=${JSON.stringify(next)}::jsonb,updated_at=now() WHERE name='main' AND md5(books::text)=${l.revision} AND EXISTS(SELECT 1 FROM locked) RETURNING name), saved AS (INSERT INTO mocthu_ai_history(id,book_id,before_content,after_content,note,actor) SELECT ${h},${book.id},${book.content},${d.new_content},${d.note},${actor==='Admin duyệt'?d.actor+' / Admin duyệt':actor} FROM changed RETURNING id) UPDATE mocthu_ai_drafts SET status='published',resolved_at=now() WHERE id=${id} AND EXISTS(SELECT 1 FROM saved) RETURNING id`;
 return result.length?{ok:true}:{error:'Dữ liệu vừa thay đổi. Tải lại trước khi duyệt.'};
}
export default async function handler(req,res){
 if(!['GET','POST'].includes(req.method))return fail(res,405,'Phương thức không hỗ trợ');
 // All writes require a same-origin browser request, not just a cookie.
 if(req.method==='POST'){try{if(new URL(req.headers.origin||'').host!==req.headers.host)return fail(res,403,'Origin không hợp lệ');}catch{return fail(res,403,'Origin không hợp lệ');}}
 let data;try{data=req.method==='POST'?getBody(req):req.query||{};}catch(e){return fail(res,400,e.message);}
 const action=data.action||'session';const admin=isAdmin(req),editor=auth.editor(req),role=admin?'admin':editor?'editor':null;
 if(action==='login'&&req.method==='POST'){if(!auth.configured())return fail(res,503,'Chưa cấu hình tài khoản AI Editor');if(!auth.credentials(data.username,data.password))return fail(res,401,'Sai thông tin đăng nhập');return respond(res,200,{ok:true},{'Set-Cookie':auth.cookie(auth.session())});}
 if(action==='logout'&&req.method==='POST')return respond(res,200,{ok:true},{'Set-Cookie':auth.cookie('',true)});
 if(action==='session'&&!role)return respond(res,200,{role:null,configured:auth.configured()});
 if(!role)return fail(res,401,'Cần đăng nhập');
 try{
 const sql=await setup();const permissions={...defaults,...(await sql`SELECT perms FROM mocthu_ai_settings WHERE id=1`)[0].perms};
 if(action==='session'&&req.method==='GET')return respond(res,200,{role,permissions,configured:auth.configured()});
 if(action==='settings'&&req.method==='POST'){if(!admin)return fail(res,403,'Chỉ admin được phân quyền');const p=Object.fromEntries(Object.keys(defaults).map(k=>[k,data.permissions?.[k]===true]));await sql`UPDATE mocthu_ai_settings SET perms=${JSON.stringify(p)}::jsonb WHERE id=1`;return respond(res,200,{ok:true,permissions:p});}
 if(!admin&&!permissions.read)return fail(res,403,'Quyền đọc của AI Editor đã bị tắt');
 if(req.method==='GET'){
 if(action==='books'){const l=await library(sql);await ensureAudioTables(sql);const assets=await sql`SELECT book_id,mode,status,content_hash,updated_at FROM mocthu_audio_assets`;return respond(res,200,{updatedAt:l.updated_at,books:visibleBooks(l.books,admin).map(b=>{const ss=sections(b.content),a=assets.find(a=>a.book_id===b.id);return {id:b.id,title:b.title,author:b.author,characters:b.content.length,words:wordCount(b.content),parts:ss.filter(s=>!['all','intro'].includes(s.id)).length,latest:ss.at(-1).title,hash:digest(b.content),audio:a?{mode:a.mode,status:a.status,matches:a.content_hash===digest(b.content.normalize('NFC')),updatedAt:a.updated_at}:null};})});}
 if(action==='book'){const b=visibleBooks((await library(sql)).books,admin).find(b=>b.id===data.bookId);if(!b)return fail(res,404,'Không tìm thấy sách');return respond(res,200,{id:b.id,title:b.title,hash:digest(b.content),sections:sections(b.content).map(({id,title,body})=>({id,title,characters:body.length,hash:digest(body)}))});}
 if(action==='section'){const b=visibleBooks((await library(sql)).books,admin).find(b=>b.id===data.bookId);const s=b&&sections(b.content).find(s=>s.id===data.sectionId);if(!s)return fail(res,404,'Không tìm thấy phần');return respond(res,200,{...s,hash:digest(b.content)});}
 if(action==='drafts'){const publicIds=new Set(admin?[]:visibleBooks((await library(sql)).books).map(b=>b.id));const rows=admin?await sql`SELECT id,book_id,note,status,actor,created_at FROM mocthu_ai_drafts ORDER BY created_at DESC LIMIT 100`:await sql`SELECT id,book_id,note,status,actor,created_at FROM mocthu_ai_drafts WHERE actor='Dot' ORDER BY created_at DESC LIMIT 100`;return respond(res,200,{rows:admin?rows:rows.filter(d=>publicIds.has(d.book_id))});}
 if(action==='draft'){const d=(await sql`SELECT * FROM mocthu_ai_drafts WHERE id=${String(data.id||'')}`)[0];if(!d||(!admin&&(d.actor!=='Dot'||!visibleBooks((await library(sql)).books).some(b=>b.id===d.book_id))))return fail(res,404,'Không tìm thấy bản nháp');const {old_content,new_content,...meta}=d;return respond(res,200,{draft:meta});}
 if(action==='draft-text'){const d=(await sql`SELECT book_id,actor,old_content,new_content FROM mocthu_ai_drafts WHERE id=${String(data.id||'')}`)[0];if(!d||(!admin&&(d.actor!=='Dot'||!visibleBooks((await library(sql)).books).some(b=>b.id===d.book_id))))return fail(res,404,'Không tìm thấy bản nháp');if(!['before','after'].includes(data.side))return fail(res,400,'Chọn phiên bản');return respond(res,200,{text:data.side==='before'?d.old_content:d.new_content});}
 if(action==='history'){if(!admin)return fail(res,403,'Chỉ admin xem lịch sử');return respond(res,200,{rows:await sql`SELECT id,book_id,note,actor,created_at FROM mocthu_ai_history ORDER BY created_at DESC LIMIT 100`});}
 if(action==='version'){if(!admin)return fail(res,403,'Chỉ admin xem lịch sử');const v=(await sql`SELECT * FROM mocthu_ai_history WHERE id=${String(data.id||'')}`)[0];if(!v)return fail(res,404,'Không tìm thấy phiên bản');const {before_content,after_content,...meta}=v;return respond(res,200,{version:meta});}
 if(action==='version-text'){if(!admin)return fail(res,403,'Chỉ admin xem lịch sử');const v=(await sql`SELECT before_content,after_content FROM mocthu_ai_history WHERE id=${String(data.id||'')}`)[0];if(!v)return fail(res,404,'Không tìm thấy phiên bản');if(!['before','after'].includes(data.side))return fail(res,400,'Chọn phiên bản');return respond(res,200,{text:data.side==='before'?v.before_content:v.after_content});}
 return fail(res,400,'Thao tác không hợp lệ');}
 if(action==='propose'){
 const op=data.operation;if(!['edit','append'].includes(op))return fail(res,400,'Thao tác không hợp lệ');if(!admin&&!permissions[op])return fail(res,403,'Chưa cấp quyền này');
 const b=visibleBooks((await library(sql)).books,admin).find(b=>b.id===data.bookId);if(!b)return fail(res,404,'Không tìm thấy sách');if(data.baseHash!==digest(b.content))return fail(res,409,'Sách đã thay đổi. Tải lại trước khi sửa.');let next;try{next=applyEdit(b.content,op,data.sectionId,data.text);}catch(e){return fail(res,400,e.message);}
 const id=crypto.randomUUID(),actor=admin?'Admin':'Dot',note=String(data.note||op).slice(0,300);await sql`INSERT INTO mocthu_ai_drafts(id,book_id,base_hash,old_content,new_content,note,actor) VALUES(${id},${b.id},${digest(b.content)},${b.content},${next},${note},${actor})`;
 if(data.publish===true&&(admin||permissions.direct)){const result=await publish(sql,id,actor);if(result.error)return respond(res,409,{error:result.error,draftId:id});return respond(res,200,{id,status:'published'});}return respond(res,200,{id,status:'pending'});}
 if(!admin)return fail(res,403,'Chỉ admin được duyệt hoặc khôi phục');
 if(action==='approve'){const result=await publish(sql,String(data.id||''),'Admin duyệt');return result.error?fail(res,409,result.error):respond(res,200,result);}
 if(action==='reject'){const r=await sql`UPDATE mocthu_ai_drafts SET status='rejected',resolved_at=now() WHERE id=${String(data.id||'')} AND status='pending' RETURNING id`;return r.length?respond(res,200,{ok:true}):fail(res,409,'Bản nháp không còn chờ duyệt');}
 if(action==='restore'){const v=(await sql`SELECT * FROM mocthu_ai_history WHERE id=${String(data.id||'')}`)[0];if(!v)return fail(res,404,'Không tìm thấy phiên bản');const b=(await library(sql)).books.find(b=>b.id===v.book_id);if(!b||digest(b.content)!==data.baseHash)return fail(res,409,'Sách đã thay đổi. Tải lại trước khi khôi phục.');const id=crypto.randomUUID();await sql`INSERT INTO mocthu_ai_drafts(id,book_id,base_hash,old_content,new_content,note,actor) VALUES(${id},${b.id},${digest(b.content)},${b.content},${v.before_content},${'Khôi phục trước phiên bản '+v.id},'Admin')`;const r=await publish(sql,id,'Admin khôi phục');return r.error?fail(res,409,r.error):respond(res,200,r);}
 return fail(res,400,'Thao tác không hợp lệ');
 }catch(e){return serverError(res,e);}
}
