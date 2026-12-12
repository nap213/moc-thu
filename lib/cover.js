// Only public objects created under the dedicated covers prefix can reach CSS URLs.
export function coverFields(url) {
  if (url==null || url==='') return {};
  if (typeof url!=='string' || !/^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/mocthu\/covers\/[a-f0-9-]{36}\.jpg$/i.test(url)) {
    throw Error('Đường dẫn ảnh bìa không hợp lệ.');
  }
  return {coverUrl:url};
}

export function coverBytes(data) {
  if (typeof data!=='string'||data.length>2800000||!/^[a-zA-Z0-9+/]+={0,2}$/.test(data)) throw Error('Ảnh bìa không hợp lệ.');
  const bytes=Buffer.from(data,'base64');
  if (bytes.length<16||bytes.length>2_000_000||bytes.readUIntBE(0,3)!==0xffd8ff||bytes.readUInt16BE(bytes.length-2)!==0xffd9) {
    throw Error('Ảnh bìa phải là JPEG đã tối ưu, tối đa 2 MB.');
  }
  // Browser canvases export baseline JPEG. Check the frame before sending it to storage.
  for(let i=2;i+9<bytes.length && bytes[i]===255;){
    const marker=bytes[i+1],size=bytes.readUInt16BE(i+2);
    if(size<2||i+2+size>bytes.length||marker===0xda)break;
    if(marker===0xc0||marker===0xc2){
      const height=bytes.readUInt16BE(i+5),width=bytes.readUInt16BE(i+7);
      if(size>=11 && width===1000 && height===1500)return bytes;
      break;
    }
    i+=size+2;
  }
  throw Error('Kích thước bìa không hợp lệ.');
}
