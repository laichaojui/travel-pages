import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {Library,hashFile} from '../desktop/library.mjs';
import {scanMap} from '../desktop/journey-map.mjs';
import {cleanMap,groupLocations,mapGeometry} from '../src/travel-map.js';
import {bookStructure} from '../src/layouts.js';
import {reorderBook} from '../desktop/reorder.mjs';
import {exportEbook} from '../desktop/ebook.mjs';
import yauzl from 'yauzl';
const zipEntries=file=>new Promise((resolve,reject)=>yauzl.open(file,{lazyEntries:true},(e,z)=>{if(e)return reject(e);const out=new Map();z.on('error',reject);z.on('end',()=>resolve(out));z.on('entry',e=>z.openReadStream(e,(error,s)=>{if(error)return reject(error);const b=[];s.on('data',c=>b.push(c));s.on('end',()=>{out.set(e.fileName,Buffer.concat(b).toString());z.readEntry();});}));z.readEntry();}));
test('map validation, zero coordinates, near-point grouping and date-line projection',()=>{
 const points=[{latitude:0,longitude:0,label:'zero'},{latitude:NaN,longitude:20},{latitude:91,longitude:3},{latitude:'',longitude:0}];
 assert.equal(cleanMap({enabled:true,points}).points.length,1);
 assert.equal(groupLocations([{id:'a',latitude:0,longitude:0},{id:'b',latitude:0,longitude:.0001},{id:'c',latitude:1,longitude:0}]).length,2);
 for(const points of [[{latitude:0,longitude:0}],[{latitude:30,longitude:179.9},{latitude:30,longitude:-179.9}]])for(const p of mapGeometry(points).positions)assert.ok(p.every(Number.isFinite)&&p[0]>=40&&p[0]<=560);
 const b={pages:[{id:'p',photoIds:[],date:'2026-01-01'}]};assert.equal(bookStructure(b).bodyStart,5);b.travelMap=cleanMap({enabled:true,points:[points[0]]});assert.equal(bookStructure(b).tocStart,5);assert.equal(bookStructure(b).bodyStart,7);assert.equal(bookStructure(b).totalPages,8);b.travelMap.enabled=false;assert.equal(bookStructure(b).bodyStart,5);
});
function gpsJpeg(image,latitude,longitude){
 const t=Buffer.alloc(128);t.write('II');t.writeUInt16LE(42,2);t.writeUInt32LE(8,4);t.writeUInt16LE(1,8);t.writeUInt16LE(0x8825,10);t.writeUInt16LE(4,12);t.writeUInt32LE(1,14);t.writeUInt32LE(26,18);t.writeUInt16LE(4,26);
 for(let i=0;i<4;i++){const offset=28+i*12;t.writeUInt16LE(i+1,offset);t.writeUInt16LE(i%2?5:2,offset+2);t.writeUInt32LE(i%2?3:2,offset+4);if(i%2)t.writeUInt32LE(i===1?80:104,offset+8);else t.write(i===0?(latitude<0?'S':'N'):(longitude<0?'W':'E'),offset+8);}
 for(const [i,value]of [latitude,longitude].entries()){for(let n=0;n<3;n++){const offset=80+i*24+n*8;t.writeUInt32LE(n===0?Math.round(Math.abs(value)*1000000):0,offset);t.writeUInt32LE(n===0?1000000:1,offset+4);}}
 const body=Buffer.concat([Buffer.from('Exif\0\0'),t]),head=Buffer.alloc(4);head.writeUInt16BE(0xffe1);head.writeUInt16BE(body.length+2,2);return Buffer.concat([image.subarray(0,2),head,body,image.subarray(2)]);
}
test('GPS preview is read-only, explicit save survives restore/copies/EPUB, source media remain unchanged',async()=>{
 const root=await fs.mkdtemp(path.resolve('../../work/journey-map-')),lib=await new Library(path.join(root,'Library'),path.resolve('public/assets'),path.resolve('dist/shared')).init();
 try{
  const folder=path.join(root,'photos');await fs.mkdir(folder);const image=await sharp({create:{width:320,height:240,channels:3,background:'#719481'}}).jpeg().toBuffer();
  await fs.writeFile(path.join(folder,'20261001_090000.jpg'),gpsJpeg(image,37.983,23.727));await fs.writeFile(path.join(folder,'20261002_090000.jpg'),gpsJpeg(image,25.204,55.270));await fs.writeFile(path.join(folder,'no-gps.jpg'),image);await fs.writeFile(path.join(folder,'20261003_090000.jpg'),gpsJpeg(image,37.99,23.74));
  const scan=await lib.scanFolder(folder),job=lib.startImport({token:scan.token,selected:scan.files.map(p=>p.id),title:'旅程地圖測試',mode:'copy',sort:'name'});while(lib.job(job.jobId).status==='running')await new Promise(r=>setTimeout(r,10));assert.equal(lib.job(job.jobId).status,'complete');
  let book=lib.raw(lib.job(job.jobId).bookId);book.preface='保留我的序';book.pages[0].note='保留心得';lib.put(book);
  const before=JSON.stringify(lib.raw(book.id)),hashes=await Promise.all(book.photos.map(p=>hashFile(p.local)));
  const cancelled=scanMap(lib,book.id);lib.mapJobs.get(book.id).cancelled=true;await assert.rejects(cancelled,/已取消/);assert.equal(JSON.stringify(lib.raw(book.id)),before);
  const preview=await scanMap(lib,book.id);assert.equal(preview.located,3);assert.equal(preview.missing,1);assert.equal(preview.travelMap.points.length,2);assert.deepEqual(preview.travelMap.points.map(p=>p.cityId),['264371','292223']);assert.equal(preview.travelMap.points[0].photoIds.length,2);assert.equal(preview.travelMap.mode,'cities');assert.equal(JSON.stringify(lib.raw(book.id)),before);
  book=await lib.get(book.id);book.travelMap=preview.travelMap;book.travelMap.points[0].label='雅典 <城市> & 旅程';book=await lib.save(book);assert.equal(bookStructure(book).tocStart,5);
  const zip=path.join(root,'map.zip');await lib.backup(book.id,zip);const restored=await lib.restore(zip);assert.equal(restored.travelMap.points[0].label,book.travelMap.points[0].label);assert.ok(restored.travelMap.points.every(p=>p.photoIds.every(id=>restored.photos.some(photo=>photo.id===id))&&restored.pages.some(page=>page.id===p.pageId)));
  const copy=await lib.duplicateDesign({bookId:book.id,revision:book.revision,style:'minimal'});assert.ok(copy.travelMap.points.every(p=>p.photoIds.every(id=>copy.photos.some(photo=>photo.id===id))));
  const reordered=await reorderBook(lib,{bookId:book.id,revision:book.revision,perSpread:2},hashFile);assert.ok(reordered.travelMap.points.every(p=>p.photoIds.every(id=>reordered.photos.some(photo=>photo.id===id))));
  for(const saved of [restored,copy,reordered]){assert.equal(saved.travelMap.mode,'cities');assert.equal(saved.travelMap.points[0].cityId,'264371');assert.equal(saved.travelMap.points[0].country,'希臘');assert.equal(saved.travelMap.points[0].region,'阿提卡');}
  const epub=path.join(root,'map.epub');await exportEbook(lib,book.id,epub,'epub');const files=await zipEntries(epub);assert.ok(files.get('EPUB/journey-map.xhtml').includes('雅典 &lt;城市&gt; &amp; 旅程'));assert.ok(files.get('EPUB/journey-map.svg').includes('<svg'));assert.ok(files.get('EPUB/journey-map.svg').includes('stroke-dasharray="7 7"'));assert.ok(files.get('EPUB/journey-map.svg').includes('marker-end='));assert.ok(!files.get('EPUB/journey-map.xhtml').includes(book.travelMap.points[0].latitude.toFixed(4)));assert.ok(files.get('EPUB/package.opf').includes('idref="preface"/><itemref idref="journey-map"/><itemref idref="nav"'));
  for(let i=0;i<book.photos.length;i++)assert.equal(await hashFile(lib.raw(book.id).photos[i].local),hashes[i]);assert.equal(lib.raw(book.id).preface,'保留我的序');
  await fs.writeFile('../../work/v0416-map-fixture.json',JSON.stringify({root,bookId:book.id,before:JSON.stringify(lib.raw(book.id)),epub}));
  console.log('Map fixture',root);
 }finally{lib.close();}
});
