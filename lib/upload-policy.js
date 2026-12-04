export const MAX_AUDIO_BYTES = 1_000_000_000; // 1 GB decimal
export const AUDIO_TYPES = ['audio/mpeg','audio/mp3','audio/wav','audio/x-wav'];
export const CLEANUP_GRACE_MS = 15 * 60 * 1000;
export function isUploadedPath(bookId, path) {
  if (typeof bookId !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(bookId) || typeof path !== 'string') return false;
  const prefix = `mocthu/audio/${bookId}/`;
  return path.startsWith(prefix) && /^user-[a-zA-Z0-9_-]+\.(mp3|wav)$/i.test(path.slice(prefix.length));
}
export function eligibleOldUpload(bookId, blob, activeUrls, now=Date.now()) {
  const created = new Date(blob.uploadedAt).getTime();
  return isUploadedPath(bookId, blob.pathname) && typeof blob.url === 'string' &&
    !activeUrls.has(blob.url) && Number.isFinite(created) && now-created>=CLEANUP_GRACE_MS;
}
