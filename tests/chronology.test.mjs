import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {mediaTime,chronologicalPlan} from '../src/chronology.js';
import {Library,hashFile} from '../desktop/library.mjs';
import {reorderBook,reorderPreview} from '../desktop/reorder.mjs';
test('chronology uses capture time and strict filename fallback, not folder order or invalid dates',()=>{
 const photos=[{id:'late',name:'20261201_180000.jpg',relative:'A/1.jpg'},{id:'early',name:'z.jpg',captured:new Date(2026,11,1,8).toISOString(),relative:'Z/z.jpg'},{id:'unknown2',name:'IMG_10.jpg'},{id:'unknown1',name:'IMG_2.jpg'},{id:'invalid',name:'20260230_090000.jpg'}];
 const plan=chronologicalPlan({photos,pages:[]},2);assert.deepEqual(plan.photos.map(p=>p.id),['early','late','invalid','unknown1','unknown2']);assert.deepEqual(plan.stats,{captured:1,filename:1,unknown:3});assert.equal(mediaTime({name:'IMG_20261201_090001.jpg'}).source,'filename');assert.equal(mediaTime({name:'20261201.jpg'}).source,'unknown');assert.equal(mediaTime({name:'20261201_290000.jpg'}).source,'unknown');assert.equal(new Set(plan.pages.flatMap(p=>p.photoIds)).size,5);
});
test('time reorder copies independent media, preserves source notes/captions, cancels and rolls back failed commits',async()=>{
 const root=await fs.mkdtemp(path.resolve('../../work/chronology-test-')),lib=await new Library(path.join(root,'Library'),path.resolve('public/assets')).init();
 try{
  for(const[folder,files]of [['camera-A',['20261202_140000.jpg','20261201_100000.jpg']],['camera-B',['20261201_080000.jpg','IMG_2.jpg']]]){
   const dir=path.join(root,folder);await fs.mkdir(dir);let i=0;
   for(const name of files)await sharp({create:{width:160,height:100,channels:3,background:{r:folder.endsWith('A')?100:200,g:80+i++*60,b:90}}}).jpeg().toFile(path.join(dir,name));
   const scan=await lib.scanFolder(dir,false),existing=(await lib.list())[0];const job=lib.startImport({token:scan.token,selected:scan.files.map(p=>p.id),mode:'copy',title:'跨資料夾旅行',sort:'name',...(existing?{bookId:existing.id,revision:existing.revision}:{})});while(lib.job(job.jobId).status==='running')await new Promise(r=>setTimeout(r,20));assert.equal(lib.job(job.jobId).status,'complete');
  }
  let source=lib.raw((await lib.list())[0].id);source.preface='原書的序';source.pages[0].title='蘇州園林';source.pages[0].note='不可以弄丟的心得\n第二行';source.pages[0].noteTitle='慢慢走';source.pages[0].chapterTitle='園林與巷弄';source.photos[0].caption='照片備註';source.photos[0].fit='adaptive';lib.put(source);
  const before=JSON.stringify(lib.raw(source.id)),files=source.photos.map(p=>p.local),hashes=await Promise.all(files.map(hashFile));
  const preview=reorderPreview(lib,source.id,2);assert.equal(preview.count,4);assert.deepEqual(preview.stats,{captured:0,filename:3,unknown:1});
  const result=await reorderBook(lib,{bookId:source.id,revision:source.revision,perSpread:2},hashFile),copy=lib.raw(result.id);
  assert.notEqual(copy.id,source.id);assert.equal(copy.preface,source.preface);assert.equal(copy.photos.length,4);assert.deepEqual(copy.photos.map(p=>p.name),['20261201_080000.jpg','20261201_100000.jpg','20261202_140000.jpg','IMG_2.jpg']);assert.equal(copy.pages.filter(p=>p.note===source.pages[0].note).length,1);assert.ok(copy.pages.some(p=>p.title==='園林與巷弄'));assert.equal(copy.photos.find(p=>p.caption==='照片備註').fit,'adaptive');
  const oldIds=new Set(source.photos.map(p=>p.id));assert.ok(copy.photos.every(p=>!oldIds.has(p.id)&&p.local.startsWith(path.join(lib.root,'books',copy.id))));const placed=copy.pages.flatMap(p=>p.photoIds);assert.deepEqual(placed,copy.photos.map(p=>p.id));assert.equal(JSON.stringify(lib.raw(source.id)),before);for(let i=0;i<files.length;i++)assert.equal(await hashFile(files[i]),hashes[i]);
  const backup=path.join(root,'time-copy.zip');await lib.backup(copy.id,backup);const restored=await lib.restore(backup);assert.deepEqual(restored.photos.map(p=>p.name),copy.photos.map(p=>p.name));assert.ok(restored.pages.some(p=>p.note===source.pages[0].note));
  const count=(await lib.list()).length;
  const timer=setInterval(()=>{const job=lib.reorderJobs.get(source.id);if(job?.status==='running')job.cancelled=true;},1);
  try{await assert.rejects(reorderBook(lib,{bookId:source.id,revision:source.revision,perSpread:4},hashFile),/已取消/);}finally{clearInterval(timer);}
  assert.equal((await lib.list()).length,count);assert.equal(lib.busy.has(source.id),false);assert.equal((await fs.readdir(path.join(lib.root,'staging'))).length,0);
  const directories=await fs.readdir(path.join(lib.root,'books')),put=lib.put.bind(lib);lib.put=()=>{throw Error('simulate save failure');};
  await assert.rejects(reorderBook(lib,{bookId:source.id,revision:source.revision,perSpread:4},hashFile),/simulate/);lib.put=put;assert.deepEqual(await fs.readdir(path.join(lib.root,'books')),directories);assert.equal(JSON.stringify(lib.raw(source.id)),before);
  await fs.writeFile('../../work/v0415-chronology-fixture.json',JSON.stringify({root,bookId:source.id,before}));console.log('Chronological copy/backup/cancellation/rollback passed',root);
 }finally{lib.close();}
});
