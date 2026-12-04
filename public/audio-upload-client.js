// Direct browser-to-Blob upload; the Function receives only authorization/metadata.
export async function uploadAudioToBlob(bookId, file, {signal,onProgress}={}) {
  const { upload }=await import('https://esm.sh/@vercel/blob@2.9.0/client?bundle');
  if(signal?.aborted)throw new DOMException('Upload cancelled','AbortError');
  const extension=file.name.toLowerCase().endsWith('.mp3')?'mp3':'wav';
  const safeName=`mocthu/audio/${bookId}/user-${Date.now()}-${crypto.randomUUID()}.${extension}`;
  return upload(safeName,file,{
    access:'public', handleUploadUrl:'/api/audio-upload',
    clientPayload:JSON.stringify({bookId}),
    contentType:extension==='mp3'?'audio/mpeg':'audio/wav',
    multipart:file.size>100*1024*1024,
    abortSignal:signal,
    onUploadProgress:onProgress
  });
}
