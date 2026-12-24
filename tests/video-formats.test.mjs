import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import ffmpeg from 'ffmpeg-static';
import yauzl from 'yauzl';
import {Library,hashFile} from '../desktop/library.mjs';
import {validateMediaHeader,mediaKind,localMediaResponse} from '../desktop/media.mjs';
const run=promisify(execFile);
test('AVI MOV M4V MKV WMV import, compatible conversion, complete backup/restore and web share preserve originals',async()=>{
 const root=await fs.mkdtemp(path.resolve('../../work/video-formats-')),source=path.join(root,'source');await fs.mkdir(source);
 const formats=[['AVI','mpeg4','pcm_s16le','avi'],['mov','mjpeg','pcm_s16le','mov'],['m4v','mpeg4','aac','mp4'],['mkv','ffv1','pcm_s16le','matroska'],['wmv','wmv2','wmav2','asf']];
 const hashes=new Map();
 for(const[ext,codec,audio,container]of formats){const file=path.join(source,'sample.'+ext);await run(ffmpeg,['-v','error','-f','lavfi','-i','testsrc2=s=160x96:r=10','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','0.8','-c:v',codec,'-threads','1','-c:a',audio,'-f',container,file],{windowsHide:true});await validateMediaHeader(file);assert.equal(mediaKind(file),'video');hashes.set(file,await hashFile(file));}
 const bad=path.join(root,'renamed.avi');await fs.writeFile(bad,Buffer.from('RIFF0000WAVEwrongfile'));await assert.rejects(validateMediaHeader(bad));
 const lib=await new Library(path.join(root,'Library'),path.resolve('public/assets'),path.resolve('dist/shared')).init();
 try{
  const scan=await lib.scanFolder(source,false);assert.equal(scan.files.length,5);assert.equal(scan.skipped.length,0);
  const job=lib.startImport({token:scan.token,selected:scan.files.map(p=>p.id),mode:'copy',title:'額外影片格式測試',sort:'name'});while(lib.job(job.jobId).status==='running')await new Promise(r=>setTimeout(r,20));assert.equal(lib.job(job.jobId).status,'complete');
  const id=lib.job(job.jobId).bookId,before=JSON.stringify(lib.raw(id));assert.equal(lib.raw(id).photos.length,5);
  for(const photo of lib.raw(id).photos){assert.equal(photo.kind,'video');const response=await localMediaResponse(photo.local,new Request('https://local.test/',{method:'HEAD'}));assert.ok(response.headers.get('content-type').startsWith('video/'));await lib.startPlayback(photo.id);await lib.playback.task;assert.equal((await lib.playbackStatus(photo.id)).status,'complete');const file=await lib.media(photo.id,'playback'),data=await fs.readFile(file);assert.ok(data.includes(Buffer.from('avc1')));assert.ok(data.includes(Buffer.from('mp4a')));await run(ffmpeg,['-v','error','-i',file,'-f','null','-'],{windowsHide:true});}
  const zip=path.join(root,'complete.zip');await lib.backup(id,zip);const restored=await lib.restore(zip);assert.equal(restored.photos.length,5);assert.deepEqual(restored.photos.map(p=>p.ext).sort(),lib.raw(id).photos.map(p=>p.ext).sort());for(const photo of lib.raw(restored.id).photos)assert.equal(await hashFile(photo.local),photo.sha);
  const web=path.join(root,'web.zip');await lib.backup(id,web,{web:true});
  const names=await new Promise((resolve,reject)=>yauzl.open(web,{lazyEntries:true},(e,z)=>{if(e)return reject(e);const names=[];z.on('error',reject);z.on('entry',e=>{names.push(e.fileName);z.readEntry();});z.on('end',()=>resolve(names));z.readEntry();}));assert.equal(names.filter(n=>n.startsWith('media/')).length,5);assert.ok(names.filter(n=>n.startsWith('media/')).every(n=>n.endsWith('.mp4')));
  assert.equal(JSON.stringify(lib.raw(id)),before);for(const[file,sha]of hashes)assert.equal(await hashFile(file),sha);
  await fs.writeFile('../../work/v0414-video-fixture.json',JSON.stringify({root,bookId:id,photos:lib.raw(id).photos.map(p=>({id:p.id,original:p.local,playback:lib.playback.file(p)}))}));console.log('All five video containers converted, decoded and restored',root);
 }finally{lib.close();}
});
