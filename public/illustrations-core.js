// Presentation-only coordinates: the same NFC whitespace tokens used by Read Along.
export const MAX_ILLUSTRATIONS=200;
export const validImageId=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
export function paragraphAnchors(content){
  let word=0;const result=[];
  for(const raw of String(content??'').normalize('NFC').replace(/\r\n?/g,'\n').trim().split('\n')){
    const text=raw.trim().replace(/[^\S\n]+/gu,' ');if(!text)continue;
    let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
    const count=(text.match(/\S+/gu)||[]).length;
    result.push({word,end:word+count,signature:text.length+':'+(h>>>0).toString(16).padStart(8,'0'),quote:text.slice(0,160),text});word+=count;
  }
  return result;
}
export function resolveIllustrations(content,items){
  const paragraphs=paragraphAnchors(content),byWord=new Map(paragraphs.map(p=>[p.word,p])),bySignature=new Map();
  for(const p of paragraphs){const key=p.signature+'\n'+p.quote;const list=bySignature.get(key)||[];list.push(p);bySignature.set(key,list);}
  const anchored=new Map(),unplaced=[];
  for(const item of Array.isArray(items)?items:[]){
    if(!item||!validImageId(item.id)||typeof item.caption!=='string')continue;
    const exact=byWord.get(item.word),matches=bySignature.get(item.signature+'\n'+item.quote)||[];
    const p=exact&&exact.signature===item.signature&&exact.quote===item.quote?exact:matches.length===1?matches[0]:null;
    if(!p||anchored.has(p.word)){unplaced.push(item);continue;}
    anchored.set(p.word,{...item,resolvedWord:p.word});
  }
  return {anchored,unplaced,paragraphs};
}
// A frame never consumes the whole page. Its dimensions do not depend on image loading.
export function illustrationFrame(width,height,fontSize,caption=''){
  const h=Math.floor(Math.min((width-4)*.75,height*.46,height-fontSize*4-42));
  if(h<64)return null;
  const w=Math.floor(h/3)*4,actual=w*3/4;
  return {width:w,height:actual,reserve:actual+16+(caption?24:0)};
}
