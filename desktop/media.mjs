import fs from 'node:fs/promises';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
export const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.avi', '.mov', '.m4v', '.mkv', '.wmv'];
export const AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.wav'];
export const MEDIA_EXTENSIONS = [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS];
export const mediaKind = name => { const ext = MEDIA_EXTENSIONS.includes(name.toLowerCase()) ? name.toLowerCase() : path.extname(name).toLowerCase(); return VIDEO_EXTENSIONS.includes(ext) ? 'video' : AUDIO_EXTENSIONS.includes(ext) ? 'audio' : 'image'; };
export const mediaLimit = name => (mediaKind(name) === 'video' ? 1024 : mediaKind(name) === 'audio' ? 250 : 100) * 1024 ** 2;
export async function validateMediaHeader(file) {
  const handle = await fs.open(file, 'r'), b = Buffer.alloc(64);
  try { const { bytesRead } = await handle.read(b, 0, 64, 0); if (bytesRead < 12) throw new Error('影音檔案不完整'); } finally { await handle.close(); }
  const ext = path.extname(file).toLowerCase();
  let valid=false;
  if(['.webm','.mkv'].includes(ext))valid=b.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));
  else if(ext==='.avi')valid=b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='AVI ';
  else if(ext==='.wmv')valid=b.subarray(0,16).equals(Buffer.from('3026b2758e66cf11a6d900aa0062ce6c','hex'));
  else if(ext==='.wav')valid=b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WAVE';
  else if(ext==='.mp3')valid=b.toString('ascii',0,3)==='ID3'||(b[0]===0xff&&(b[1]&0xe0)===0xe0);
  else if(['.mp4','.m4v','.m4a','.mov'].includes(ext))valid=b.toString('ascii',4,8)==='ftyp'||(ext==='.mov'&&['moov','mdat','wide','free','skip','pnot'].includes(b.toString('ascii',4,8))&&b.readUInt32BE(0)>=8);
  if (!valid) throw new Error('影音檔頭無效，或不是支援的檔案格式');
}
export function parseByteRange(range, size) {
  if (!range) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return false;
  let start, end;
  if (!match[1]) { const suffix = Number(match[2]); if (!suffix) return false; start = Math.max(0, size - suffix); end = size - 1; }
  else { start = Number(match[1]); end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1; }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) return false;
  return { start, end };
}
export async function localMediaResponse(file, request) {
  const size = (await fs.stat(file)).size, range = parseByteRange(request.headers.get('range'), size);
  const mime = { '.mp4': 'video/mp4', '.m4v':'video/mp4', '.mov':'video/quicktime', '.avi':'video/x-msvideo', '.mkv':'video/x-matroska', '.wmv':'video/x-ms-wmv', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' }[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = { 'Access-Control-Allow-Origin':'*', 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store' };
  if (range === false) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': 'bytes */' + size } });
  const start = range ? range.start : 0, end = range ? range.end : size - 1;
  if (range) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
  headers['Content-Length'] = String(end - start + 1);
  return new Response(request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file, { start, end })), { status: range ? 206 : 200, headers });
}
