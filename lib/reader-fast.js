// Public reader endpoints contain only already-published data, never session/progress/drafts.
import {createHash} from 'node:crypto';
import {chapterModeId} from './chapters.js';
import {PRIVATE_HEADERS,isPublicBook} from './visibility.js';
const hashBook=book=>createHash('sha256').update(String(book.content||'').normalize('NFC'),'utf8').digest('hex');
import {SYNC_VERSION,wordsOf,validRows} from '../public/readalong-core.js';
export const PUBLIC_CACHE=PRIVATE_HEADERS;
export const BUNDLE_LIMIT=100000;
export const MAX_BUNDLE_BYTES=3_800_000;
export const missingRelation=e=>e?.code==='42P01';
export function publicHeaders(q){return PRIVATE_HEADERS;}
export async function ensureSyncTables(sql){
  await sql`CREATE TABLE IF NOT EXISTS mocthu_sync_jobs (job_id TEXT PRIMARY KEY, book_id TEXT NOT NULL, audio_url TEXT NOT NULL, content_hash TEXT NOT NULL, duration_ms INTEGER NOT NULL, token_count INTEGER NOT NULL, version INTEGER NOT NULL, status TEXT NOT NULL, chunk_count INTEGER NOT NULL DEFAULT 0, aligned_count INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), published_at TIMESTAMPTZ)`;
  await sql`CREATE TABLE IF NOT EXISTS mocthu_sync_chunks (job_id TEXT NOT NULL REFERENCES mocthu_sync_jobs(job_id) ON DELETE CASCADE, part INTEGER NOT NULL, rows JSONB NOT NULL, PRIMARY KEY(job_id,part))`;
}
// A single read-only SQL snapshot, no schema creation on the normal read path.
// Match the requested content hash AND current audio URL before reading any cues.
export async function readerSnapshot(sql,id,requestedHash,includeChunks=true,admin=false){
  const [r]=await sql`SELECT b.book, to_jsonb(a) AS asset, EXISTS(SELECT 1 FROM mocthu_audio_assets m WHERE m.book_id=${chapterModeId(id)} AND m.mode='chapter-mode') AS chapter_mode,
      CASE WHEN a.mode='generated' THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('partNo',c.part_no,'url',c.url) ORDER BY c.part_no),'[]'::jsonb) FROM mocthu_audio_clips c WHERE c.book_id=${id} AND c.content_hash=a.content_hash) ELSE '[]'::jsonb END AS clips,
      to_jsonb(j) AS job,
      CASE WHEN ${includeChunks}::boolean AND j.aligned_count<=${BUNDLE_LIMIT} THEN (SELECT jsonb_agg(c.rows ORDER BY c.part) FROM mocthu_sync_chunks c WHERE c.job_id=j.job_id) ELSE NULL END AS chunks,
      EXISTS(SELECT 1 FROM mocthu_sync_jobs old WHERE old.book_id=${id} AND old.status='ready') AS had_sync
    FROM (SELECT value AS book FROM mocthu_library l CROSS JOIN LATERAL jsonb_array_elements(l.books) WHERE l.name='main' AND value->>'id'=${id} LIMIT 1) b
    LEFT JOIN mocthu_audio_assets a ON a.book_id=${id} AND NOT EXISTS(SELECT 1 FROM mocthu_audio_assets m WHERE m.book_id=${chapterModeId(id)} AND m.mode='chapter-mode')
    LEFT JOIN LATERAL (SELECT * FROM mocthu_sync_jobs s WHERE s.book_id=${id} AND s.audio_url=a.uploaded_url AND s.content_hash=${requestedHash} AND s.version=${SYNC_VERSION} AND s.status='ready' ORDER BY s.published_at DESC,s.job_id DESC LIMIT 1) j ON a.mode='uploaded'`;
  return r&&(admin||isPublicBook(r.book))?formatSnapshot(r,requestedHash):null;
}
export function formatSnapshot(r,requestedHash){
  const hash=hashBook(r.book),a=r.asset,j=r.job;
  if(hash!==requestedHash)return {status:'book-changed',hash};
  if(r.chapter_mode)return {mode:'chapters',status:'ready',parts:[],totalParts:0,readAlong:{status:'missing',hash},chapterMode:true};
  let info={mode:'none',status:'missing',parts:[],totalParts:0};
  if(a?.mode==='uploaded'&&a.uploaded_url)info={mode:'uploaded',status:'ready',parts:[{url:a.uploaded_url,partNo:0}],totalParts:1};
  else if(a?.mode==='generated')info={mode:'generated',status:a.content_hash!==hash?'stale':a.status,parts:a.content_hash===hash?r.clips||[]:[],totalParts:a.total_parts};
  let sync={status:r.had_sync?'stale':'missing',hash};
  if(info.mode==='uploaded'&&j&&j.content_hash===hash&&j.audio_url===a.uploaded_url&&j.version===SYNC_VERSION&&j.status==='ready'){
    sync={status:'ready',jobId:j.job_id,hash,audioUrl:a.uploaded_url,durationMs:j.duration_ms,tokenCount:j.token_count,alignedCount:j.aligned_count,chunkCount:j.chunk_count,version:j.version};
    let prev=null,total=0;
    if(Array.isArray(r.chunks)&&r.chunks.length===j.chunk_count&&j.token_count===wordsOf(r.book.content).length&&r.chunks.every(c=>{if(!validRows(c,j.token_count,j.duration_ms,prev))return false;prev=c.at(-1);total+=c.length;return true;})&&total===j.aligned_count){
      const candidate={...info,readAlong:{...sync,chunks:r.chunks}};
      if(Buffer.byteLength(JSON.stringify(candidate),'utf8')<=MAX_BUNDLE_BYTES)return candidate;
    }
  }
  return {...info,readAlong:sync};
}

// Fingerprint only published metadata; a committed sync job has immutable cues.
export function readerCacheVersion(info){
  const {readAlong,...audio}=info;
  const {chunks,...sync}=readAlong||{};
  return createHash('sha256').update(JSON.stringify({...audio,readAlong:sync})).digest('hex');
}
