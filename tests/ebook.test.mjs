import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import yauzl from 'yauzl';
import { JSDOM } from 'jsdom';
import { Library, hashFile } from '../desktop/library.mjs';
import { exportEbook } from '../desktop/ebook.mjs';

const readZip=file=>new Promise((resolve,reject)=>yauzl.open(file,{lazyEntries:true},(err,z)=>{if(err)return reject(err);const files=new Map();z.on('error',reject);z.on('end',()=>resolve(files));z.on('entry',e=>z.openReadStream(e,(err,s)=>{if(err)return reject(err);const chunks=[];s.on('error',reject);s.on('data',c=>chunks.push(c));s.on('end',()=>{files.set(e.fileName,{data:Buffer.concat(chunks),compression:e.compressionMethod});z.readEntry();});}));z.readEntry();}));
test('EPUB has valid XML, navigation, images and full notes; cancellation and video deletion preserve originals',async()=>{
  const root=await fs.mkdtemp(path.resolve('../../work/ebook-test-'));
  const lib=await new Library(path.join(root,'Library'),path.resolve('public/assets'),path.resolve('dist/shared')).init();
  try{
    await lib.seedDemo();let book=lib.raw((await lib.list())[0].id);
    book.title='旅行 <測試> & 珍藏';book.preface='期待與心情 </script> & 序';
    const video=book.photos[0];video.kind='video';video.ext='.mp4';video.name='旅行影片.mp4';video.caption='聲音與畫面 & 備註';
    book.pages=Array.from({length:14},(_,i)=>({...book.pages[i%2],id:crypto.randomUUID(),chapterStart:i%4===0,chapterTitle:'景點 '+i,note:i===0?'完整手記末段\n'.repeat(100)+'END-OF-NOTE':'心得 '+i}));
    book.chapterMode='manual';lib.put(book);
    const original=video.local||video.source,sha=await hashFile(original);
    const deleted=await lib.trashMedia({bookId:book.id,revision:book.revision,photoIds:[video.id]});
    assert.ok(deleted.photos.find(p=>p.id===video.id).deletedAt);assert.ok(deleted.pages.every(p=>!p.photoIds.includes(video.id)));
    const restored=await lib.trashMedia({bookId:book.id,revision:deleted.revision,photoIds:[video.id],restore:true});assert.ok(restored.pages.some(p=>p.photoIds.includes(video.id)));
    book=lib.raw(book.id);const before=JSON.stringify(book),dest=path.join(root,'旅行.epub');
    const result=await exportEbook(lib,book.id,dest,'epub');assert.ok(result.bytes>1000);
    const files=await readZip(dest);const first=[...files][0];assert.equal(first[0],'mimetype');assert.equal(first[1].compression,0);assert.equal(first[1].data.toString(),'application/epub+zip');
    const parser=new (new JSDOM('').window.DOMParser)();
    for(const [name,file] of files){if(/\.(xhtml|opf|xml)$/.test(name)){const doc=parser.parseFromString(file.data.toString(),'application/xml');assert.equal(doc.querySelector('parsererror'),null,name);if(name.endsWith('xhtml'))for(const el of doc.querySelectorAll('[href],[src]')){const target=el.getAttribute('href')||el.getAttribute('src');assert.ok(files.has(path.posix.normalize(path.posix.join(path.posix.dirname(name),target.split('#')[0]))),'missing '+target);}}}
    assert.ok(files.get('EPUB/page-0.xhtml').data.toString().includes('END-OF-NOTE'));
    assert.ok(files.get('EPUB/nav.xhtml').data.toString().includes('景點 4'));
    assert.ok([...files.values()].some(f=>f.data.includes(Buffer.from('影片靜態預覽'))));
    assert.ok(![...files.keys()].some(n=>/\.mp4$/.test(n)));assert.equal(JSON.stringify(lib.raw(book.id)),before);assert.equal(await hashFile(original),sha);
    const cancelled=path.join(root,'cancel.pdf');
    await assert.rejects(exportEbook(lib,book.id,cancelled,'pdf',async(b,stage,out,job,check)=>{job.cancelled=true;check();}),/已取消/);
    assert.equal(await fs.stat(cancelled).catch(()=>null),null);assert.equal(lib.busy.has(book.id),false);assert.equal(JSON.stringify(lib.raw(book.id)),before);
    await fs.writeFile('../../work/v049-ebook-fixture.json',JSON.stringify({root,bookId:book.id,before,original,sha}));
    console.log('EPUB and isolated native PDF fixture',root);
  }finally{lib.close();}
});
