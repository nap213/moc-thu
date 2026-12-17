import {paragraphAnchors,validImageId} from '../public/illustrations-core.js';
export const MAX_JPEG=850_000;
export function illustrationBytes(data){
  if(typeof data!=='string'||data.length>Math.ceil(MAX_JPEG/3)*4||data.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('Ảnh minh họa không hợp lệ.');
  const bytes=Buffer.from(data,'base64');
  if(bytes.length<16||bytes.length>MAX_JPEG||bytes.toString('base64')!==data||bytes.readUIntBE(0,3)!==0xffd8ff||bytes.readUInt16BE(bytes.length-2)!==0xffd9)throw Error('Ảnh phải là JPEG tối ưu, tối đa 850 KB.');
  for(let i=2;i+9<bytes.length&&bytes[i]===255;){
    const marker=bytes[i+1],size=bytes.readUInt16BE(i+2);
    if(size<2||i+2+size>bytes.length||marker===0xda)break;
    if(marker===0xc0||marker===0xc2){
      if(size>=11&&bytes.readUInt16BE(i+5)===900&&bytes.readUInt16BE(i+7)===1200)return bytes;
      break;
    }i+=size+2;
  }
  throw Error('Ảnh phải đúng kích thước 1200 × 900 (4:3).');
}
export function validatePlacement(content,data){
  if(!Number.isSafeInteger(data.word)||data.word<0||typeof data.signature!=='string')throw Error('Vị trí minh họa không hợp lệ.');
  const p=paragraphAnchors(content).find(p=>p.word===data.word&&p.signature===data.signature&&p.quote===data.quote);
  if(!p)throw Object.assign(Error('Nội dung đoạn đã thay đổi. Hãy tải lại sách và chọn lại vị trí.'),{status:409});
  if(typeof data.caption!=='string'||data.caption.length>180)throw Error('Chú thích tối đa 180 ký tự.');
  if(data.id!==undefined&&!validImageId(data.id))throw Error('Mã ảnh không hợp lệ.');
  return {word:p.word,signature:p.signature,quote:p.quote,caption:data.caption.trim()};
}
