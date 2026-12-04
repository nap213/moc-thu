import crypto from 'node:crypto';
export const digest = text => crypto.createHash('sha256').update(text,'utf8').digest('hex');
export const MAX_BOOK_BYTES=2500000;
// Split only explicit heading lines; preserve exact original offsets and newline style.
export function sections(text) {
  const matches=[...text.matchAll(/^[\t ]*(?:PHẦN|CHƯƠNG)[\t ]+(\d+)(?:[\t ]*(?:[:.—–-][^\r\n]*))?[\t ]*(?=\r?$)/gimu)];
  if(!matches.length)return [{id:'all',title:'Toàn bộ nội dung',start:0,end:text.length,body:text}];
  const out=[];
  if(matches[0].index>0)out.push({id:'intro',title:'Nội dung trước phần đầu',start:0,end:matches[0].index,body:text.slice(0,matches[0].index)});
  for(let i=0;i<matches.length;i++){
    const m=matches[i], end=matches[i+1]?.index??text.length;
    let start=m.index+m[0].length;
    if(text.slice(start,start+2)==='\r\n')start+=2;else if(text[start]==='\n')start++;
    out.push({id:String(i+1),title:m[0].trim(),start,end,body:text.slice(start,end)});
  }
  return out;
}
export function applyEdit(text,action,sectionId,replacement){
  if(typeof replacement!=='string'||!replacement.trim())throw Error('Nội dung không được để trống');
  let next;
  if(action==='edit'){
    const s=sections(text).find(p=>p.id===sectionId);
    if(!s)throw Error('Không tìm thấy phần');
    // The editor edits body only. Reject introducing new heading lines by accident.
    if(sectionId!=='all' && sections(replacement).some(p=>p.id!=='all'))throw Error('Không thêm tiêu đề phần trong ô sửa nội dung. Dùng chức năng thêm phần.');
    const sep=s.end<text.length && !replacement.endsWith('\n')?'\n':'';
    next=text.slice(0,s.start)+replacement+sep+text.slice(s.end);
  }else if(action==='append'){
    const parts=sections(replacement);
    if(parts.length!==1||parts[0].id==='all'||!parts[0].body.trim())throw Error('Dòng đầu phải là PHẦN/CHƯƠNG kèm số, theo sau là nội dung của đúng một phần.');
    const headingKey=t=>{const m=t.match(/^(PHẦN|CHƯƠNG)\s+(\d+)/iu);return m?m[1].toLocaleLowerCase('vi')+':'+m[2].replace(/^0+(?=\d)/,''):null;};
    if(sections(text).some(s=>headingKey(s.title)===headingKey(parts[0].title)))throw Error('Số phần/chương đã tồn tại');
    next=text+(text.endsWith('\n\n')?'':text.endsWith('\n')?'\n':'\n\n')+replacement;
  }else throw Error('Thao tác không hợp lệ');
  if(Buffer.byteLength(next,'utf8')>MAX_BOOK_BYTES)throw Error('Sách vượt giới hạn 2,5 MB');
  if(next===text)throw Error('Nội dung chưa thay đổi');
  return next;
}
export function wordCount(s){return s.trim()?s.trim().split(/\s+/u).length:0;}
