import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ZipArchive } from 'archiver';
import { Library, hashFile } from '../desktop/library.mjs';
import { localMediaResponse, parseByteRange } from '../desktop/media.mjs';
import { chooseLayout, bookStructure, editorialPlan } from '../src/layouts.js';

const work = path.resolve('../../work');
await fs.mkdir(work, { recursive: true });
const base = await fs.mkdtemp(path.join(work, 'travel-pages-tests-'));
const make = async name => { const root = path.join(base, name); await fs.mkdir(root, { recursive: true }); return { lib: await new Library(path.join(root, 'library'), path.resolve('public/assets')).init(), root }; };
const image = async (file, color = '#357140') => { await fs.mkdir(path.dirname(file), { recursive: true }); await sharp({ create: { width: 160, height: 120, channels: 3, background: color } }).png().toFile(file); };
const imported = async (lib, scan, mode = 'copy', bookId) => {
  const { jobId } = lib.startImport({ token: scan.token, selected: scan.files.map(f => f.id), title: '測試旅行', mode, sort: 'name', bookId });
  let job;
  do { await new Promise(r => setTimeout(r, 10)); job = lib.job(jobId); } while (job.status === 'running');
  assert.equal(job.status, 'complete', JSON.stringify(job)); return lib.get(job.bookId);
};
const writeZip = async (file, entries) => { const zip = new ZipArchive({ zlib: { level: 1 } }), out = createWriteStream(file); const done = new Promise((res, rej) => { out.on('close', res); out.on('error', rej); zip.on('error', rej); }); zip.pipe(out); for (const [name, data] of entries) zip.append(data, { name }); await Promise.all([zip.finalize(), done]); };

test('copy import: recursive folders, Unicode names, duplicates, corrupt files, moved source, captions and restart', async () => {
  const { lib, root } = await make('copy');
  const source = path.join(root, '京都旅行'); await image(path.join(source, '01街景.png')); await image(path.join(source, '子資料夾', '02庭園.png'), '#806040');
  await fs.copyFile(path.join(source, '01街景.png'), path.join(source, '重複.png')); await fs.writeFile(path.join(source, '壞照片.jpg'), 'broken'); await fs.writeFile(path.join(source, '說明.txt'), 'skip');
  assert.equal((await lib.scanFolder(source, false)).files.length, 3);
  const scan = await lib.scanFolder(source, true); assert.equal(scan.files.length, 4); assert.equal(scan.skipped.length, 1);
  const d = await imported(lib, scan); assert.equal(d.photos.length, 2);
  d.pages[0].note = '保留這段旅行心得。'; d.photos[0].caption = '第一張的備註'; d.photos[0].focusX = 0;
  const saved = await lib.save(d); assert.equal(saved.pages[0].note, d.pages[0].note); assert.equal(saved.photos[0].focusX, 0);
  await assert.rejects(() => lib.save(d), /較新的變更/);
  await fs.rename(source, source + '-移動後'); assert.ok((await lib.get(d.id)).photos.every(p => !p.offline));
  const raw = lib.raw(d.id); assert.equal(await hashFile(raw.photos[0].local), raw.photos[0].sha);
  lib.close(); const reopened = await new Library(path.join(root, 'library'),path.resolve('public/assets')).init();
  assert.equal((await reopened.get(d.id)).photos[0].caption, '第一張的備註'); assert.equal((await reopened.get(d.id)).pages[0].note, d.pages[0].note); reopened.close();
});

test('link import: same filenames do not replace original; missing source blocks complete backup; relink by hash', async () => {
  const { lib, root } = await make('link'); const source = path.join(root, 'source'); await image(path.join(source, '照片.png'));
  const d = await imported(lib, await lib.scanFolder(source), 'link'); await fs.rename(source, source + '-new');
  assert.equal((await lib.get(d.id)).photos[0].offline, true);
  await assert.rejects(() => lib.backup(d.id, path.join(root, 'missing.zip')), /原圖離線/); assert.equal(await fs.stat(path.join(root, 'missing.zip')).catch(() => null), null);
  const wrong = path.join(root, 'wrong'); await image(path.join(wrong, '照片.png'), '#aa3422'); const wrongMatch = await lib.relink(d.id, wrong); assert.equal(wrongMatch.found, 0);
  const linked = await lib.relink(d.id, source + '-new'); assert.equal(linked.found, 1); assert.equal(linked.book.photos[0].offline, false);
  await lib.backup(d.id, path.join(root, 'valid.zip'));
  await image(path.join(source + '-new', '照片.png'), '#ff3344'); await assert.rejects(() => lib.backup(d.id, path.join(root, 'changed.zip')), /原圖已變更/);
  lib.close();
});

test('complete ZIP restore preserves book content and originals, regenerates photo/page IDs, trash is reversible', async () => {
  const { lib, root } = await make('backup'); const source = path.join(root, 'source'); await image(path.join(source, '照片.png')); await image(path.join(source, '02.png'), '#938a44');
  let d = await imported(lib, await lib.scanFolder(source)); d.pages[0].note = '備份心得'; d.pages[0].layout = 'duo'; d.photos[0].caption = '照片備註'; d = await lib.save(d);
  const before = JSON.stringify(lib.raw(d.id)); const backup = path.join(root, '完整備份.zip'); await lib.backup(d.id, backup);
  const restored = await lib.restore(backup); assert.notEqual(restored.id, d.id); assert.match(restored.title, /（還原副本）/); assert.equal(restored.mode, 'copy');
  assert.equal(restored.pages[0].note, '備份心得'); assert.equal(restored.pages[0].layout, 'duo'); assert.equal(restored.photos[0].caption, '照片備註'); assert.notEqual(restored.photos[0].id, d.photos[0].id); assert.notEqual(restored.pages[0].id, d.pages[0].id);
  assert.equal(JSON.stringify(lib.raw(d.id)), before); assert.deepEqual(restored.photos.map(p => p.sha), d.photos.map(p => p.sha));
  for (const p of lib.raw(restored.id).photos) assert.equal(await hashFile(p.local), p.sha);
  await lib.trash(restored.id); assert.equal((await lib.list()).length, 1); assert.equal((await lib.list(true)).length, 1); await lib.trash(restored.id, true); assert.equal((await lib.list()).length, 2); lib.close();
});

test('corrupt backups and unlisted ZIP content are rejected without creating books', async () => {
  const { lib, root } = await make('bad-backup');
  const bad = path.join(root, 'invalid.zip'); await fs.writeFile(bad, 'broken'); await assert.rejects(() => lib.restore(bad), /ZIP/);
  const unknown = path.join(root, 'unknown.zip'); await writeZip(unknown, [['outside.txt', 'bad']]); await assert.rejects(() => lib.restore(unknown), /不允許/);
  const manifest = path.join(root, 'manifest.zip'); await writeZip(manifest, [['manifest.json', JSON.stringify({ format: 'travel-pages-backup', version: 99 })]]); await assert.rejects(() => lib.restore(manifest), /版本/);
  assert.equal((await lib.list()).length, 0); lib.close();
});

test('cancel before commit creates no book; adding photos preserves existing notes and IDs', async () => {
  const { lib, root } = await make('append'); const source = path.join(root, 'source'); await image(path.join(source, '1.png'));
  const scan = await lib.scanFolder(source); const { jobId } = lib.startImport({ token: scan.token, selected: scan.files.map(f => f.id), title: '取消書', mode: 'copy' }); lib.cancelJob(jobId);
  while (lib.job(jobId).status === 'running') await new Promise(r => setTimeout(r, 10)); assert.equal(lib.job(jobId).status, 'cancelled'); assert.equal((await lib.list()).length, 0);
  let d = await imported(lib, await lib.scanFolder(source)); d.pages[0].note = '原本的心得'; d = await lib.save(d);
  const additional = path.join(root, 'additional'); await image(path.join(additional, '2.png'), '#674400');
  const next = await imported(lib, await lib.scanFolder(additional), 'copy', d.id); assert.equal(next.id, d.id); assert.equal(next.photos.length, 2); assert.equal(next.pages[0].note, '原本的心得'); assert.equal(next.pages[0].id, d.pages[0].id);
  assert.equal((await lib.list()).length, 1); await lib.backup(d.id, path.join(root, 'append.zip')); lib.close();
});

test('100 / 500 / 1,000 synthetic photos: import, ordering and capacity remain consistent', async () => {
  const results = [];
  for (const count of [100, 500, 1000]) {
    const { lib, root } = await make('batch-' + count), source = path.join(root, 'source'); await fs.mkdir(source);
    // Distinct PNG content at modest dimensions; this measures throughput, not full-resolution device performance.
    for (let i = 0; i < count; i++) await image(path.join(source, '照片-' + i + '.png'), { r: i % 256, g: Math.floor(i / 256), b: 90 });
    const start = performance.now(), d = await imported(lib, await lib.scanFolder(source));
    assert.equal(d.photos.length, count); assert.equal(d.pages.length, Math.ceil(count / 4));
    results.push({ count, milliseconds: Math.round(performance.now() - start), rssMB: Math.round(process.memoryUsage().rss / 1024 ** 2) }); lib.close();
  }
  await fs.writeFile(path.join(base, 'batch-results.json'), JSON.stringify(results, null, 2)); console.log('Synthetic batch evidence:', JSON.stringify(results), 'Fixture root:', base);
});

test('editing history recovers deleted pages without losing later photos and keeps the current source link', async () => {
  const { lib, root } = await make('history'); const source = path.join(root, 'source'); await image(path.join(source, '1.png'));
  let d = await imported(lib, await lib.scanFolder(source), 'link');
  d.pages[0].note = '要取回的心得'; d.pages.push({ ...d.pages[0], id: crypto.randomUUID(), title: '第二頁' }); d = await lib.save(d); const revision = d.revision;
  d.pages.splice(0, 1); d.pages[0].note = '改寫之後'; d = await lib.save(d);
  const additional = path.join(root, 'additional'); await image(path.join(additional, '2.png'), '#aabbcc'); await imported(lib, await lib.scanFolder(additional), 'link', d.id);
  await fs.rename(source, source + '-moved'); await lib.relink(d.id, source + '-moved');
  const recovered = await lib.recover(d.id, revision); assert.equal(recovered.pages.length, 2); assert.equal(recovered.pages[0].note, '要取回的心得'); assert.equal(recovered.photos.length, 2); assert.equal(recovered.photos[0].offline, false);
  for (let i = 0; i < 15; i++) { const next = await lib.get(d.id); next.pages[0].note = String(i); await lib.save(next); }
  assert.equal(lib.versions(d.id).length, 10); lib.close();
});

test('another app instance cannot open or clean staging in an active library', async () => {
  const { lib, root } = await make('lock'); const pending = path.join(root, 'library', 'staging', 'pending-work'); await fs.mkdir(pending);
  const second = new Library(path.join(root, 'library'),path.resolve('public/assets'));
  await assert.rejects(() => second.init(), /另一個旅頁/); assert.ok(await fs.stat(pending)); lib.close();
  const reopened = await new Library(path.join(root, 'library'),path.resolve('public/assets')).init(); assert.equal(await fs.stat(pending).catch(() => null), null); reopened.close();
});

test('bundled demo is materialized into the library and is seeded only once', async () => {
  const { lib } = await make('demo'); await lib.seedDemo(); const docs = await lib.list(); assert.equal(docs.length, 1); assert.equal(docs[0].photos.length, 4); assert.equal(docs[0].pages.length, 2);
  assert.ok(docs[0].photos.every(p => !p.offline)); await lib.seedDemo(); assert.equal((await lib.list()).length, 1); assert.equal(lib.versions(docs[0].id).length, 0); lib.close();
});

test('MP4 and WAV import, rename, varied designs, byte ranges and complete backup round trip', async () => {
  const {lib,root} = await make('multimedia');const source=path.join(root,'source');await fs.mkdir(source);
  await fs.copyFile(path.resolve('../../work/media-fixtures/flower.mp4'),path.join(source,'旅行影片.mp4'));
  await fs.copyFile(path.resolve('../../work/media-fixtures/travel-sound.wav'),path.join(source,'旅行聲音.wav'));
  await image(path.join(source,'照片.png'));let d=await imported(lib,await lib.scanFolder(source));
  assert.deepEqual(d.photos.map(p=>p.kind).sort(),['audio','image','video']);assert.equal(chooseLayout(d.pages[0],d.photos,0),'cinema');
  const ids=d.photos.map(p=>p.id),hashes=d.photos.map(p=>p.sha);d.title='日後更改的新書名';d.pages[0].layout='postcard';d.pages[0].designMode='manual';d.photos[0].caption='旅行的錄音或影片';d=await lib.save(d);
  assert.deepEqual(d.photos.map(p=>p.id),ids);assert.deepEqual(d.photos.map(p=>p.sha),hashes);
  const video=lib.raw(d.id).photos.find(p=>p.kind==='video');const response=await localMediaResponse(video.local,new Request('https://local.test/',{headers:{Range:'bytes=4-15'}}));
  assert.equal(response.status,206);assert.equal(response.headers.get('content-type'),'video/mp4');assert.equal((await response.arrayBuffer()).byteLength,12);
  const zip=path.join(root,'影音備份.zip');await lib.backup(d.id,zip);const restored=await lib.restore(zip);
  assert.deepEqual(restored.photos.map(p=>p.kind).sort(),['audio','image','video']);assert.deepEqual(restored.photos.map(p=>p.sha),hashes);assert.equal(restored.pages[0].layout,'postcard');assert.equal(restored.pages[0].designMode,'manual');
  for(const p of lib.raw(restored.id).photos)assert.equal(await hashFile(p.local),p.sha);lib.close();
});

test('video larger than 100 MB remains backupable and restorable; invalid media is reported',async()=>{
  const {lib,root}=await make('large-video'),source=path.join(root,'source');await fs.mkdir(source);
  const file=path.join(source,'串流容量測試.mp4');await fs.copyFile(path.resolve('../../work/media-fixtures/flower.mp4'),file);await fs.truncate(file,128*1024**2);
  await fs.writeFile(path.join(source,'損毀影片.mp4'),'not a valid video file');
  const d=await imported(lib,await lib.scanFolder(source));assert.equal(d.photos.length,1);assert.equal(d.photos[0].size,128*1024**2);
  const zip=path.join(root,'large.zip');await lib.backup(d.id,zip);const restored=await lib.restore(zip);assert.equal(restored.photos[0].size,128*1024**2);assert.equal(restored.photos[0].sha,d.photos[0].sha);lib.close();
});

test('range parsing handles seeks and rejects invalid requests; automatic design varies without changing content',()=>{
  assert.deepEqual(parseByteRange('bytes=-10',100),{start:90,end:99});assert.deepEqual(parseByteRange('bytes=50-',100),{start:50,end:99});assert.equal(parseByteRange('bytes=100-200',100),false);assert.equal(parseByteRange('bytes=9-2',100),false);assert.equal(parseByteRange('bytes=0-2,4-5',100),false);
  const photos=[0,1,2,3].map(i=>({id:String(i),width:1600,height:1000}));const page={layout:'auto',photoIds:photos.map(p=>p.id),note:'心得保留'};const before=JSON.stringify(page);
  assert.ok(new Set([0,1,2,3,4,5].map(i=>chooseLayout(page,photos,i))).size>=5);assert.equal(JSON.stringify(page),before);
});

test('v0.1 image backups with larger legacy thumbnails still restore without changing the source book',async()=>{
  const {lib,root}=await make('legacy-v1'),source=path.join(root,'source');await image(path.join(source,'照片.png'));
  const d=await imported(lib,await lib.scanFolder(source)),raw=lib.raw(d.id);raw.pages[0].layout='journal';delete raw.pages[0].designMode;raw.photos.forEach(p=>delete p.kind);
  raw.photos[0].thumb=path.join(root,'legacy-large.webp');await fs.writeFile(raw.photos[0].thumb,await sharp(path.resolve('public/assets/kyoto.png')).webp({lossless:true}).toBuffer());assert.ok((await fs.stat(raw.photos[0].thumb)).size>600000);
  const entries=[],files=[];for(const p of raw.photos){for(const [name,file]of[['media/'+p.id+p.ext,p.local],['thumbs/'+p.id+'.webp',p.thumb]]){const data=await fs.readFile(file);entries.push([name,data]);files.push({path:name,size:data.length,sha:await hashFile(file)});}}
  const clean=structuredClone(raw);clean.photos.forEach(p=>{delete p.source;delete p.local;delete p.thumb;});entries.unshift(['manifest.json',JSON.stringify({format:'travel-pages-backup',version:1,book:clean,files})]);
  const file=path.join(root,'legacy.zip');await writeZip(file,entries);const restored=await lib.restore(file);assert.equal(restored.photos.length,1);assert.equal(restored.pages[0].layout,'journal');assert.equal((await lib.get(d.id)).id,d.id);lib.close();
});


test('preface, chapter folios and frame settings persist across restart and backup restore',async()=>{
 const {lib,root}=await make('front-matter'),source=path.join(root,'source');await image(path.join(source,'photo.png'));
 let d=await imported(lib,await lib.scanFolder(source));const ids=d.pages.map(p=>p.id);d.preface='期待這次旅行，慢慢看世界。\n留給未來的自己。';d=await lib.save(d);
 const st=bookStructure(d);assert.equal(st.bodyStart,5);assert.equal(st.totalPages,6);assert.equal(st.chapters[0].page,5);assert.deepEqual(d.pages.map(p=>p.id),ids);
 const missing=structuredClone(d);delete missing.preface;assert.equal((await lib.save(missing)).preface,d.preface);
 const frames=[{slot:0,bookId:d.id,photoId:d.photos[0].id}];assert.deepEqual(lib.saveShelf({frames}),{frames});assert.throws(()=>lib.saveShelf({frames:[...frames,...frames]}));
 const zip=path.join(root,'front.zip');await lib.backup(d.id,zip);const restored=await lib.restore(zip);assert.equal(restored.preface,d.preface);assert.equal(bookStructure(restored).totalPages,6);assert.notEqual(restored.id,d.id);
 lib.close();const reopened=await new Library(path.join(root,'library'),path.resolve('public/assets')).init();assert.equal((await reopened.get(d.id)).preface,d.preface);assert.deepEqual(reopened.settings().shelfDecorations,{frames});reopened.close();
 const many={pages:Array.from({length:51},(_,i)=>({id:String(i),date:'day-'+i,title:'Chapter '+i}))};const full=bookStructure(many);assert.equal(full.tocLeaves,4);assert.equal(full.bodyStart,7);assert.equal(full.chapters[50].page,107);assert.equal(full.totalPages,108);
});


test('manual chapters, optional notes, external frame copy and video poster survive persistence and book backup',async()=>{
 const {lib,root}=await make('v03'),source=path.join(root,'source');await image(path.join(source,'photo.png'));await fs.copyFile(path.resolve('../../work/media-fixtures/flower.mp4'),path.join(source,'clip.mp4'));
 let d=await imported(lib,await lib.scanFolder(source));d.pages[0].date='2026-11-01';d.pages[0].note='隱藏但保留的心得';d.pages[0].noteMode='hide';d.pages[0].chapterStart=true;d.pages[0].chapterTitle='平江路';d.pages.push({...structuredClone(d.pages[0]),id:crypto.randomUUID(),chapterTitle:'山塘街'});d.chapterMode='manual';d=await lib.save(d);
 assert.deepEqual(bookStructure(d).chapters.map(c=>c.title),['平江路','山塘街']);assert.equal(bookStructure(d).chapters[1].page,7);
 d.pages[1].chapterStart=false;d.pages[1].date='2026-11-02';d=await lib.save(d);assert.equal(bookStructure(d).chapters.length,1);
 const external=path.join(root,'outside.png');await image(external,'#ae7021');const sha=await hashFile(external),frames=await lib.importFrame(external,0);assert.equal(await hashFile(external),sha);await fs.rename(external,external+'.moved');assert.ok(await fs.stat(await lib.media('frame:'+frames.frames[0].assetId)));assert.throws(()=>lib.saveShelf({frames:[{slot:0,assetId:'../../other'}]}));
 const video=d.photos.find(p=>p.kind==='video'),originalHash=video.sha,poster='data:image/jpeg;base64,'+(await sharp({create:{width:480,height:270,channels:3,background:'#478126'}}).jpeg().toBuffer()).toString('base64');await lib.savePoster(video.id,poster);const shown=await lib.get(d.id);assert.equal(shown.revision,d.revision);assert.equal(shown.photos.find(p=>p.id===video.id).posterReady,true);assert.equal(await hashFile(lib.raw(d.id).photos.find(p=>p.id===video.id).local),originalHash);
 const zip=path.join(root,'v03.zip');await lib.backup(d.id,zip);const restored=await lib.restore(zip);assert.equal(restored.chapterMode,'manual');assert.equal(restored.pages[0].noteMode,'hide');assert.equal(restored.pages[0].note,'隱藏但保留的心得');assert.equal(bookStructure(restored).chapters[0].title,'平江路');assert.equal(await hashFile(await lib.media(restored.photos.find(p=>p.kind==='video').id)),await hashFile(await lib.media(video.id)));lib.close();
});


test('editorial design copy preserves originals, notes, chapters, effects and creates independently owned files',async()=>{
 const {lib,root}=await make('editorial-copy'),source=path.join(root,'source');for(let i=0;i<4;i++)await image(path.join(source,i+'.png'),['#984321','#234188','#227f31','#b87921'][i]);
 let d=await imported(lib,await lib.scanFolder(source));d.preface='序保留';d.pages[0].note='完整心得保留';d.chapterMode='manual';d.pages[0].chapterStart=true;d.pages[0].chapterTitle='第一個景點';d.photos[0].role='hero';d.photos[0].fit='contain';d=await lib.save(d);
 const effect='data:image/png;base64,'+(await sharp({create:{width:240,height:160,channels:4,background:{r:40,g:100,b:70,alpha:.5}}}).png().toBuffer()).toString('base64');d=await lib.importEffect({bookId:d.id,revision:d.revision,photoId:d.photos[0].id,data:effect,mode:'scene'});assert.equal(d.photos[0].effectAvailable,true);
 const original=JSON.stringify(lib.raw(d.id)),copy=await lib.duplicateDesign({bookId:d.id,revision:d.revision,style:'reportage'});
 assert.equal(JSON.stringify(lib.raw(d.id)),original);assert.notEqual(copy.id,d.id);assert.match(copy.title,/新版排版副本/);assert.equal(copy.pages[0].layout,'chapter');assert.equal(copy.pages.length,2);assert.equal(copy.pages.map(p=>p.note).join(''),'完整心得保留');assert.equal(copy.preface,'序保留');assert.equal(copy.photos.length,4);assert.ok(copy.photos.every(p=>!d.photos.some(x=>x.id===p.id)));assert.ok(copy.pages.every(p=>!d.pages.some(x=>x.id===p.id)));
 for(const p of lib.raw(copy.id).photos){assert.ok(p.local.includes(copy.id));assert.equal(await hashFile(p.local),p.sha);}assert.ok(lib.raw(copy.id).photos[0].effectFile.includes(copy.id));
 const zip=path.join(root,'editorial.zip');await lib.backup(copy.id,zip);const restored=await lib.restore(zip);assert.equal(restored.designStyle,'reportage');assert.equal(restored.photos[0].effectAvailable,true);assert.equal(restored.photos[0].role,'hero');assert.equal(restored.photos[0].fit,'contain');assert.equal(restored.photos[0].effectMode,'scene');assert.equal(await hashFile(await lib.media(restored.photos[0].id,'effect')),lib.raw(copy.id).photos[0].effectSha);assert.equal(restored.pages.map(p=>p.note).join(''),'完整心得保留');lib.close();
});

test('photo trash restores page positions and frames; purge removes library files and history without touching source or design copies',async()=>{
 const {lib,root}=await make('media-trash'),source=path.join(root,'source');await image(path.join(source,'one.png'));await image(path.join(source,'two.png'),'#889921');let d=await imported(lib,await lib.scanFolder(source));const p=d.photos[0],file=lib.raw(d.id).photos[0].local,sourceFile=path.join(source,p.name),originalSha=await hashFile(sourceFile),pageId=d.pages[0].id;d.coverId=p.id;d.pages[0].note='刪照片也保留心得';d=await lib.save(d);lib.saveShelf({frames:[{slot:0,bookId:d.id,photoId:p.id}]});const independent=await lib.duplicateDesign({bookId:d.id,revision:d.revision,style:'minimal'});
 d=await lib.trashMedia({bookId:d.id,revision:d.revision,photoIds:[p.id]});assert.ok(d.photos[0].deletedAt);assert.equal(d.pages[0].photoIds.includes(p.id),false);assert.equal(d.pages[0].note,'刪照片也保留心得');assert.notEqual(d.coverId,p.id);assert.equal(lib.settings().shelfDecorations.frames.length,0);assert.ok(await fs.stat(file));
 const zip=path.join(root,'trashed.zip');await lib.backup(d.id,zip);let round=await lib.restore(zip);round=await lib.trashMedia({bookId:round.id,revision:round.revision,photoIds:[round.photos[0].id],restore:true});assert.equal(round.pages[0].photoIds[0],round.photos[0].id);
 d=await lib.trashMedia({bookId:d.id,revision:d.revision,photoIds:[p.id],restore:true});assert.equal(d.pages[0].id,pageId);assert.equal(d.pages[0].photoIds[0],p.id);assert.equal(lib.settings().shelfDecorations.frames[0].photoId,p.id);
 await assert.rejects(()=>lib.purgeMedia({bookId:d.id,revision:d.revision,photoIds:[p.id],confirm:'永久刪除書庫副本'}));d=await lib.trashMedia({bookId:d.id,revision:d.revision,photoIds:[p.id]});await assert.rejects(()=>lib.purgeMedia({bookId:d.id,revision:d.revision,photoIds:[p.id],confirm:'no'}));d=await lib.purgeMedia({bookId:d.id,revision:d.revision,photoIds:[p.id],confirm:'永久刪除書庫副本'});assert.equal(d.photos.some(x=>x.id===p.id),false);assert.equal(await fs.stat(file).catch(()=>null),null);assert.equal(await hashFile(sourceFile),originalSha);assert.equal((await lib.get(independent.id)).photos.length,2);for(const r of lib.db.prepare('SELECT doc FROM history WHERE bookId=?').all(d.id)){const h=JSON.parse(r.doc);assert.equal(h.photos.some(x=>x.id===p.id),false);assert.ok(h.pages.every(page=>!page.photoIds.includes(p.id)));}lib.close();
});

test('empty book after permanent deletion remains editable and backupable',async()=>{
 const {lib,root}=await make('empty-media'),source=path.join(root,'source');await image(path.join(source,'only.png'));let d=await imported(lib,await lib.scanFolder(source));d=await lib.trashMedia({bookId:d.id,revision:d.revision,photoIds:[d.photos[0].id]});d=await lib.purgeMedia({bookId:d.id,revision:d.revision,photoIds:[d.photos[0].id],confirm:'永久刪除書庫副本'});assert.equal(d.photos.length,0);d.pages[0].note='空書保留文字';d=await lib.save(d);const zip=path.join(root,'empty.zip');await lib.backup(d.id,zip);const restored=await lib.restore(zip);assert.equal(restored.photos.length,0);assert.equal(restored.coverId,'');assert.equal(restored.pages[0].note,'空書保留文字');lib.close();
});


test('batch trash restores custom page order and link-mode purge leaves external original untouched',async()=>{
 const {lib,root}=await make('batch-trash'),source=path.join(root,'source');for(let i=0;i<7;i++)await image(path.join(source,i+'.png'),{r:i*30,g:80,b:90});let d=await imported(lib,await lib.scanFolder(source),'link');const ids=d.photos.map(p=>p.id);d.pages[0].photoIds=[ids[2],ids[0],ids[5],ids[1],ids[4],ids[3]];d.pages[0].noteTitle='手記小標';d=await lib.save(d);const order=[...d.pages[0].photoIds];const invalid=structuredClone(d);invalid.pages[0].photoIds=ids;await assert.rejects(()=>lib.save(invalid),/照片資料無效/);
 d=await lib.trashMedia({bookId:d.id,revision:d.revision,photoIds:[ids[0],ids[2],ids[1]]});d=await lib.trashMedia({bookId:d.id,revision:d.revision,photoIds:[ids[0],ids[2],ids[1]],restore:true});assert.deepEqual(d.pages[0].photoIds,order);assert.equal(d.pages[0].noteTitle,'手記小標');const original=path.join(source,d.photos[0].name),sha=await hashFile(original);d=await lib.trashMedia({bookId:d.id,revision:d.revision,photoIds:[ids[0]]});d=await lib.purgeMedia({bookId:d.id,revision:d.revision,photoIds:[ids[0]],confirm:'永久刪除書庫副本'});assert.equal(await hashFile(original),sha);lib.close();
});

test('shelf placement survives frame replacement and restart', async () => {
  const { lib, root } = await make('shelf-placement');
  const photo = path.join(root, 'frame.png');
  await image(photo, '#ae7021');
  const { frames } = await lib.importFrame(photo, 1);
  const layout = Object.fromEntries(['frame-0', 'frame-1', 'ornament-0', 'ornament-1']
    .map(id => [id, { row: 1, x: .65, y: .25 }]));
  const ornaments = ['globe', 'cat'];
  assert.deepEqual(lib.saveShelf({ layout, ornaments }), { frames, layout, ornaments });
  assert.throws(() => lib.saveShelf({ layout: { ...layout, 'frame-0': { row: 1, x: 2, y: 0 } } }));
  const replacement = await lib.importFrame(photo, 1);
  assert.deepEqual(replacement.layout, layout);
  assert.deepEqual(replacement.ornaments, ornaments);
  lib.close();
  const reopened = await new Library(path.join(root, 'library'),path.resolve('public/assets')).init();
  assert.deepEqual(reopened.settings().shelfDecorations, replacement);
  reopened.close();
});
