// Loaded only by admin on demand; all recognition runs locally.
let pipe=null;
self.onmessage=async ({data})=>{
  try{
    if(data.type==='init'){
      const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
      env.allowLocalModels=false;env.useBrowserCache=true;
      // Single thread is compatible with hosts without cross-origin isolation.
      env.backends.onnx.wasm.numThreads=1;
      pipe=await pipeline('automatic-speech-recognition','onnx-community/whisper-small_timestamped',{
        device:data.device==='webgpu'?'webgpu':'wasm',dtype:'q8',progress_callback:p=>self.postMessage({type:'download',file:p.file||'',progress:Number(p.progress)||0,status:p.status})
      });self.postMessage({type:'ready',id:data.id});
    }else if(data.type==='recognize'){
      if(!pipe)throw Error('Model chưa tải.');
      const result=await pipe(new Float32Array(data.audio),{language:'vi',task:'transcribe',return_timestamps:'word',chunk_length_s:30,stride_length_s:3});
      if(!Array.isArray(result.chunks))throw Error('Whisper không trả timestamp cấp từ.');
      self.postMessage({type:'result',id:data.id,chunks:result.chunks});
    }
  }catch(e){self.postMessage({type:'error',id:data.id,error:String(e?.message||e)});}
};
