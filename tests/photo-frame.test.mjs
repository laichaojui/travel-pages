import {test} from 'node:test';
import assert from 'node:assert/strict';
import {photoFrameSize} from '../src/photo-frame.js';
import {Library,hashFile} from '../desktop/library.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
test('frame preserves photo proportions inside narrow or wide slots',()=>{
  for(const image of [{width:4000,height:2252},{width:2252,height:4000},{width:1000,height:1000}])for(const box of [{width:200,height:700},{width:700,height:200}]){
    const size=photoFrameSize(box,image);assert.ok(size.width<=box.width&&size.height<=box.height);assert.ok(Math.abs(size.width/size.height-image.width/image.height)<1e-9);
  }
  assert.equal(photoFrameSize({width:0,height:200},{width:10,height:20}),null);
});
test('EXIF orientation, adaptive save and backup restore preserve page placements and originals',async()=>{
  const root=await fs.mkdtemp(path.resolve('../../work/photo-frame-test-')),source=path.join(root,'source');await fs.mkdir(source);
  const art=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="1100"><rect width="2000" height="1100" fill="#c9bd98"/><rect x="0" y="0" width="450" height="300" fill="#df755f"/><rect x="1550" y="0" width="450" height="300" fill="#617f52"/><rect x="0" y="800" width="450" height="300" fill="#638ca2"/><rect x="1550" y="800" width="450" height="300" fill="#d6b04f"/><circle cx="1000" cy="550" r="250" fill="#faf4e5"/></svg>');
  await sharp(art).jpeg().withMetadata({orientation:6}).toFile(path.join(source,'rotated.jpg'));await sharp(art).jpeg().toFile(path.join(source,'landscape.jpg'));
  const lib=await new Library(path.join(root,'Library'),path.resolve('public/assets'),path.resolve('dist/shared')).init();
  try{
    const scan=await lib.scanFolder(source,false),job=lib.startImport({token:scan.token,selected:scan.files.map(p=>p.id),title:'照片比例驗證',mode:'copy',sort:'name'});while(lib.job(job.jobId).status==='running')await new Promise(r=>setTimeout(r,20));assert.equal(lib.job(job.jobId).status,'complete');
    const id=lib.job(job.jobId).bookId;let b=await lib.get(id);const placementFields=pages=>pages.map(({id,layout,photoIds,title,date,note})=>({id,layout,photoIds,title,date,note}));const placements=JSON.stringify(placementFields(b.pages)),original=path.join(source,'rotated.jpg'),sha=await hashFile(original);assert.ok(b.photos.find(p=>p.name==='rotated.jpg').displayHeight>b.photos.find(p=>p.name==='rotated.jpg').displayWidth);
    const previous=lib.raw(id);b.photos[0].fit='adaptive';b=await lib.save(b);assert.equal(b.photos[0].fit,'adaptive');assert.equal(JSON.stringify(placementFields(b.pages)),placements);assert.equal(b.photos[1].fit,previous.photos[1].fit||'cover');
    const zip=path.join(root,'roundtrip.zip');await lib.backup(id,zip);const restored=await lib.restore(zip);assert.equal(restored.photos[0].fit,'adaptive');assert.equal(restored.pages.length,b.pages.length);assert.equal(await hashFile(original),sha);
    b.photos.forEach(p=>p.fit='adaptive');b=await lib.save(b);b.pages[0].layout='portrait';b.pages[0].designMode='manual';lib.put({...lib.raw(id),pages:b.pages});
    await fs.writeFile('../../work/v0411-frame-fixture.json',JSON.stringify({root,bookId:id,original,sha}));
  }finally{lib.close();}
});
