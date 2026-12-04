import {bookWords,wordsOf,asrWords,alignBlock,MAX_DURATION_MS,MAX_ANALYZE_BYTES,MAX_TOKENS,SYNC_CHUNK} from './readalong-core.js';
export async function contentHash(text){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(String(text).normalize('NFC')));return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');}
function aborted(signal){if(signal.aborted)throw new DOMException('Đã dừng','AbortError');}
async function metadata(src,signal){
  return new Promise((resolve,reject)=>{const a=new Audio();let timer;const finish=(e,v)=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);a.removeAttribute('src');a.load();e?reject(e):resolve(v);};const cancel=()=>finish(new DOMException('Đã dừng','AbortError'));a.preload='metadata';a.onloadedmetadata=()=>{const duration=a.duration;finish(null,duration);};a.onerror=()=>finish(Error('Không đọc được thông tin audio.'));timer=setTimeout(()=>finish(Error('Đọc thông tin audio quá lâu.')),45000);signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)return cancel();a.src=src;});
}
function database(){return new Promise((resolve,reject)=>{const r=indexedDB.open('mocthu-readalong-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('blocks');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function dbOp(db,mode,key,value){return new Promise((resolve,reject)=>{const tx=db.transaction('blocks',mode),store=tx.objectStore('blocks');const request=mode==='readonly'?store.get(key):store.put(value,key);tx.oncomplete=()=>resolve(request.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Cache bị ngắt'));});}
function workerClient(signal,progress){
  const worker=new Worker('/readalong-worker.js',{type:'module'});let seq=0,pending=null;
  const stop=()=>{worker.terminate();if(pending){pending.reject(new DOMException('Đã dừng','AbortError'));pending=null;}};
  signal.addEventListener('abort',stop,{once:true});
  worker.onmessage=({data})=>{if(data.type==='download'){progress(data);return;}if(!pending||data.id!==pending.id)return;const p=pending;pending=null;if(data.type==='error')p.reject(Error(data.error));else p.resolve(data);};
  worker.onerror=e=>{if(pending){pending.reject(Error(e.message||'Không khởi động được Whisper Worker.'));pending=null;}};
  return {call(type,data={},transfer=[]){aborted(signal);return new Promise((resolve,reject)=>{const id=++seq;pending={id,resolve,reject};worker.postMessage({type,id,...data},transfer);});},close(){signal.removeEventListener('abort',stop);stop();}};
}
// Cache per immutable audio URL + book hash. This intentionally does not reuse a re-encoded upload.
// A whole-file Web Audio decode is required by this experimental browser build.
export async function analyzeAudio({file,url,hash,text,device,signal,report}){
  const reference=bookWords(text),tokenCount=wordsOf(text).length;
  if(tokenCount>MAX_TOKENS||reference.length<4)throw Error('Văn bản không phù hợp bản thử nghiệm (tối đa 250.000 cụm chữ).');
  let objectUrl,db,client,buffer;
  try{
    if(file){if(file.size>MAX_ANALYZE_BYTES)throw Error('Bản thử nghiệm nhận diện file tối đa 300 MB; vẫn có thể nghe audio lớn hơn bình thường.');objectUrl=URL.createObjectURL(file);}
    report({phase:'Đang đọc thông tin audio',pct:0});const duration=await metadata(objectUrl||url,signal);
    if(!Number.isFinite(duration)||duration<=0||duration*1000>MAX_DURATION_MS)throw Error('Bản thử nghiệm nhận diện audio tối đa 4 giờ. Audio vẫn được lưu và phát bình thường.');
    aborted(signal);
    report({phase:'Đang giải mã audio trên máy (cần RAM)',pct:0});
    if(!file){const response=await fetch(url,{signal});if(!response.ok)throw Error('Không tải được audio từ Blob.');const size=Number(response.headers.get('content-length'));if(size>MAX_ANALYZE_BYTES)throw Error('Audio vượt 300 MB, giới hạn nhận diện thử nghiệm.');file=await response.blob();if(file.size>MAX_ANALYZE_BYTES)throw Error('Audio vượt 300 MB, giới hạn nhận diện thử nghiệm.');}
    const Offline=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;if(!Offline)throw Error('Trình duyệt không hỗ trợ Web Audio. Thử Chrome/Edge trên máy tính.');
    const decoder=new Offline(1,1,16000);buffer=await decoder.decodeAudioData(await file.arrayBuffer());aborted(signal);
    if(buffer.sampleRate!==16000||!buffer.length)throw Error('Không giải mã được PCM 16 kHz.');
    const durationMs=Math.round(buffer.duration*1000);if(durationMs>MAX_DURATION_MS)throw Error('Audio vượt 4 giờ.');
    // Use 24 s central windows with 3 s context on each side, at most 30 s per Whisper inference.
    const total=Math.ceil(buffer.duration/24),rows=[];let cursor=0,index=0,cache=true;
    const cachePrefix='v1|'+hash+'|'+url+'|'+durationMs+'|';
    try{db=await database();for(;index<total;index++){const record=await dbOp(db,'readonly',cachePrefix+index);if(!record||!Array.isArray(record.rows)||!Number.isInteger(record.cursor)||record.cursor<cursor||record.cursor>reference.length)break;rows.push(...record.rows);cursor=record.cursor;}}catch{cache=false;}
    if(index<total){
      report({phase:'Đang tải Whisper Small (~250 MB, lần đầu)',pct:0});
      client=workerClient(signal,p=>report({phase:'Tải model: '+(p.file||p.status),pct:Math.min(100,p.progress||0)}));
      try{await client.call('init',{device});}catch(e){if(signal.aborted||device!=='webgpu')throw e;client.close();report({phase:'GPU không tương thích, chuyển sang CPU/WASM',pct:0});client=workerClient(signal,p=>report({phase:'Tải model CPU: '+(p.file||p.status),pct:Math.min(100,p.progress||0)}));await client.call('init',{device:'wasm'});}
    }
    for(;index<total;index++){
      aborted(signal);const from=index*24,to=Math.min(buffer.duration,from+24),start=Math.max(0,from-3),end=Math.min(buffer.duration,to+3);
      const a=Math.round(start*16000),b=Math.min(buffer.length,Math.round(end*16000)),pcm=new Float32Array(b-a);
      for(let c=0;c<buffer.numberOfChannels;c++){const samples=buffer.getChannelData(c);for(let n=a;n<b;n++)pcm[n-a]+=samples[n]/buffer.numberOfChannels;}
      report({phase:`Đang nhận diện ${index+1}/${total} đoạn (${Math.floor(from/60)} phút audio)`,pct:100*index/total});
      const result=await client.call('recognize',{audio:pcm.buffer},[pcm.buffer]);aborted(signal);
      const recognized=asrWords(result.chunks,a/16000,from,to+(index===total-1?0.001:0),durationMs);
      // Enforce monotonic timestamps across overlapped windows. Skip ambiguous overlaps, not the book text.
      const previous=rows.at(-1);const usable=previous?recognized.filter(w=>w.s>=previous[1]):recognized;
      const match=alignBlock(reference,usable,cursor);rows.push(...match.rows);cursor=match.cursor;
      if(db&&cache){try{await dbOp(db,'readwrite',cachePrefix+index,{rows:match.rows,cursor});}catch{cache=false;report({phase:'Không lưu được cache cục bộ; tiếp tục nhận diện',pct:100*(index+1)/total});}}
    }
    report({phase:'Đã phân tích. Đang kiểm tra kết quả.',pct:100});
    return {rows,durationMs,tokenCount,coverage:rows.length/Math.max(1,reference.length),cache};
  }finally{client?.close();db?.close();buffer=null;if(objectUrl)URL.revokeObjectURL(objectUrl);}
}
export async function saveAlignment(result,context,signal,post,report){
  aborted(signal);const chunks=Math.ceil(result.rows.length/SYNC_CHUNK);if(!chunks)throw Error('Không tìm thấy nội dung khớp.');
  const begin=await post('begin',{...context,durationMs:result.durationMs});
  for(let part=0;part<chunks;part++){aborted(signal);report({phase:`Đang lưu dữ liệu ${part+1}/${chunks}`,pct:100*part/chunks});await post('chunk',{...context,jobId:begin.jobId,part,rows:result.rows.slice(part*SYNC_CHUNK,(part+1)*SYNC_CHUNK)});}
  aborted(signal);return post('commit',{...context,jobId:begin.jobId,chunkCount:chunks});
}
