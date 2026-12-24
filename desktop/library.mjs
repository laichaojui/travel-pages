import {cleanMap} from '../src/travel-map.js';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs/promises';
import { createReadStream, createWriteStream, readFileSync, unlinkSync, existsSync } from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import sharp from 'sharp';
import { Playback } from './playback.mjs';
import { sharedReaderFiles } from './shared-book.mjs';
import exifr from 'exifr';
import { ZipArchive } from 'archiver';
import yauzl from 'yauzl';
import {editorialPlan} from '../src/layouts.js';
import { Readable, Transform } from 'node:stream';
import { MEDIA_EXTENSIONS, mediaKind, mediaLimit, validateMediaHeader } from './media.mjs';

export const EXTENSIONS = new Set(MEDIA_EXTENSIONS);
const LAYOUTS = ['auto', 'journal', 'hero', 'duo', 'grid', 'editorial', 'postcard', 'portrait', 'cinema', 'minimal', 'reportage', 'showcase', 'chapter'];
const MAX_PHOTO = 100 * 1024 * 1024;
const MAX_ARCHIVE = 30 * 1024 ** 3;
const MAX_MANIFEST = 256 * 1024 ** 2;
const MAX_PHOTOS = 5000;
const isId = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(v);
const text = (v, max = 10000) => typeof v === 'string' ? v.slice(0, max) : '';
const clone = v => JSON.parse(JSON.stringify(v));
const exists = async p => !!p && await fs.stat(p).then(s => s.isFile()).catch(() => false);
async function webpSize(file) {
  if (!file) return {};
  const handle = await fs.open(file, 'r');
  try {
    const header = Buffer.alloc(30);
    const { bytesRead } = await handle.read(header);
    if (bytesRead < 25 || header.toString('ascii', 0, 4) !== 'RIFF' ||
        header.toString('ascii', 8, 12) !== 'WEBP') return {};
    const chunk = header.toString('ascii', 12, 16);
    if (chunk === 'VP8L' && header[20] === 0x2f) {
      const bits = header.readUInt32LE(21);
      return { displayWidth: (bits & 0x3fff) + 1, displayHeight: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (bytesRead < 30) return {};
    if (chunk === 'VP8X') {
      return { displayWidth: header.readUIntLE(24, 3) + 1, displayHeight: header.readUIntLE(27, 3) + 1 };
    }
    if (chunk === 'VP8 ' && header[23] === 0x9d && header[24] === 0x01 && header[25] === 0x2a) {
      return { displayWidth: header.readUInt16LE(26) & 0x3fff, displayHeight: header.readUInt16LE(28) & 0x3fff };
    }
    return {};
  } finally {
    await handle.close();
  }
}
export const hashFile = async p => { const hash = createHash('sha256'); for await (const chunk of createReadStream(p)) hash.update(chunk); return hash.digest('hex'); };
const error = message => { throw new Error(message); };
const checkCancel = job => { if (job.cancelled) error('已取消，沒有建立旅行書。'); };
const renameReady = async (from, to) => {
  for (let i = 0; ; i++) { try { return await fs.rename(from, to); } catch (e) { if (!['EPERM','EACCES','EBUSY'].includes(e.code) || i >= 6) throw e; await new Promise(r => setTimeout(r, Math.min(400, 60 * 2 ** i))); } }
};

export class Library {
  constructor(root, assets, sharedAssets = path.resolve(assets, '../../shared')) { this.root = path.resolve(root); this.assets = assets; this.sharedAssets = sharedAssets; this.scans = new Map(); this.jobs = new Map(); this.busy = new Set(); this.displaySizes = new Map(); this.playback = new Playback(this.root); this.shareProgress = new Map(); }
  async init() {
    await fs.mkdir(this.root, { recursive: true });
    this.lockPath = path.join(this.root, 'library.lock');
    const acquire = async () => { const lock = await fs.open(this.lockPath, 'wx'); try { await lock.writeFile(JSON.stringify({ pid: process.pid })); } finally { await lock.close(); } this.lockOwned = true; };
    try { await acquire(); } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let owner; try { owner = JSON.parse(await fs.readFile(this.lockPath, 'utf8')).pid; } catch { error('書庫鎖定資訊不完整，請勿同時開啟多個旅頁。'); }
      let alive = true; try { process.kill(owner, 0); } catch (err) { if (err.code === 'ESRCH') alive = false; }
      if (alive) error('這個書庫正在另一個旅頁視窗使用。請先關閉原視窗，再開啟交付版本；旅行書會完整保留。');
      await fs.unlink(this.lockPath); await acquire();
    }
    try {
    await fs.mkdir(path.join(this.root, 'books'), { recursive: true });
    await fs.mkdir(path.join(this.root, 'staging'), { recursive: true });
    this.db = new DatabaseSync(path.join(this.root, 'library.sqlite'));
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS books (id TEXT PRIMARY KEY, doc TEXT NOT NULL); CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);');
    this.db.exec('CREATE TABLE IF NOT EXISTS history (bookId TEXT NOT NULL, revision INTEGER NOT NULL, doc TEXT NOT NULL, savedAt TEXT NOT NULL, PRIMARY KEY(bookId,revision));');
    // Only remove unfinished staging work. Committed books are never removed at startup.
    for (const name of await fs.readdir(path.join(this.root, 'staging'))) {
      if (isId(name)) await fs.rm(path.join(this.root, 'staging', name), { recursive: true, force: true });
    }
    return this;
    } catch (e) { this.close(); throw e; }
  }
  close() { this.playback.close(); this.db?.close(); this.db = null; if (this.lockOwned) { try { if (JSON.parse(readFileSync(this.lockPath, 'utf8')).pid === process.pid) unlinkSync(this.lockPath); } catch {} this.lockOwned = false; } }
  raw(id) { if (!isId(id)) error('旅行書編號無效。'); const row = this.db.prepare('SELECT doc FROM books WHERE id=?').get(id); if (!row) error('找不到這本旅行書。'); return JSON.parse(row.doc); }
  put(doc, settingsUpdate) {
    if(doc.travelMap)doc.travelMap=cleanMap(doc.travelMap,doc.photos,doc.pages);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const old = this.db.prepare('SELECT doc FROM books WHERE id=?').get(doc.id);
      if (old) { const d = JSON.parse(old.doc); this.db.prepare('INSERT OR IGNORE INTO history(bookId,revision,doc,savedAt) VALUES(?,?,?,?)').run(d.id, d.revision, old.doc, new Date().toISOString()); }
      this.db.prepare('INSERT INTO books(id,doc) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET doc=excluded.doc').run(doc.id, JSON.stringify(doc));
      if(settingsUpdate)for(const [key,value]of Object.entries(settingsUpdate))this.db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,JSON.stringify(value));
      this.db.prepare('DELETE FROM history WHERE bookId=? AND revision NOT IN (SELECT revision FROM history WHERE bookId=? ORDER BY revision DESC LIMIT 10)').run(doc.id, doc.id);
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  versions(id) { this.raw(id); return this.db.prepare('SELECT revision,savedAt FROM history WHERE bookId=? ORDER BY revision DESC').all(id); }
  async recover(id, revision) {
    if (this.busy.has(id)) error('這本書正在處理中。');
    const current = this.raw(id), row = this.db.prepare('SELECT doc FROM history WHERE bookId=? AND revision=?').get(id, Number(revision));
    if (!row) error('找不到此編輯版本。');
    const old = JSON.parse(row.doc);
    // Retain photos added since this version. Version recovery changes writing and page arrangement only.
    const ids = new Set(old.photos.map(p => p.id));
    const d = { ...old, mode: current.mode, sourceFolder: current.sourceFolder, photos: [...old.photos.map(p => ({ ...(current.photos.find(n => n.id === p.id) || p), caption: p.caption, focusX: p.focusX, focusY: p.focusY })), ...current.photos.filter(p => !ids.has(p.id))], revision: current.revision + 1, deletedAt: current.deletedAt, updatedAt: new Date().toISOString() };
    const hidden=new Set(d.photos.filter(p=>p.deletedAt).map(p=>p.id));d.pages.forEach(p=>{p.photoIds=p.photoIds.filter(id=>!hidden.has(id));});if(hidden.has(d.coverId))d.coverId=d.photos.find(p=>!p.deletedAt)?.id||'';
    this.put(d); return this.publicDoc(d);
  }
  async publicDoc(doc, includeDisplaySizes = true) {
    const copy = clone(doc);
    const publicPhoto = async p => {
      const { source, local, thumb, effectFile, ...meta } = p;
      if (includeDisplaySizes && !this.displaySizes.has(p.id)) {
        const size = await webpSize(thumb).catch(() => ({}));
        if (size.displayWidth && size.displayHeight) this.displaySizes.set(p.id, size);
      }
      return { ...meta, effectAvailable:!!effectFile&&await exists(effectFile), ...this.displaySizes.get(p.id), posterReady:p.kind==='video'&&(p.posterReady||await exists(thumb+'.poster.webp')), offline: !await exists(local || source) };
    };
    copy.photos = [];
    for (let offset = 0; offset < doc.photos.length; offset += 32) {
      copy.photos.push(...await Promise.all(doc.photos.slice(offset, offset + 32).map(publicPhoto)));
    }
    return copy;
  }
  async list(trash = false) {
    const docs = this.db.prepare('SELECT doc FROM books').all().map(r => JSON.parse(r.doc)).filter(d => !!d.deletedAt === !!trash).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const books = [];
    for (const doc of docs) books.push(await this.publicDoc(doc, false));
    return books;
  }
  async get(id) { return this.publicDoc(this.raw(id)); }
  settings() { const stored=this.db.prepare('SELECT value FROM settings WHERE key=?').get('shelfDecorations');let shelfDecorations={frames:[]};try{if(stored)shelfDecorations=JSON.parse(stored.value);}catch{}return { root: this.root, formats: [...EXTENSIONS], maxPhotoMB: 100, maxVideoMB: 1024, maxAudioMB: 250, maxPhotos: MAX_PHOTOS, shelfDecorations }; }
  saveShelf(input) {
    const current = this.settings().shelfDecorations;
    const requestedFrames = input?.frames ?? current.frames;
    if (!Array.isArray(requestedFrames) || requestedFrames.length > 2) error('最多設定兩個相框。');
    const seen = new Set();
    const frames=input?.frames === undefined ? current.frames : requestedFrames.map(f=>{if(![0,1].includes(f.slot)||seen.has(f.slot))error('相框位置無效。');seen.add(f.slot);if(f.assetId){if(!isId(f.assetId)||!existsSync(path.join(this.root,'decorations',f.assetId+'.webp')))error('相框照片不存在。');return {slot:f.slot,assetId:f.assetId};}const b=this.raw(f.bookId),p=b.photos.find(p=>p.id===f.photoId);if(b.deletedAt||!p||mediaKind(p.ext)!=='image')error('請選擇書庫中的照片。');return {slot:f.slot,bookId:b.id,photoId:p.id};});
    const saved = { ...current, frames };
    if (input?.layout !== undefined) {
      const ids = ['frame-0', 'frame-1', 'ornament-0', 'ornament-1'];
      if (!input.layout || Object.keys(input.layout).length !== ids.length) error('書櫃位置資料無效。');
      saved.layout = Object.fromEntries(ids.map(id => {
        const position = input.layout[id];
        if (!position || !Number.isSafeInteger(position.row) || position.row < 0 ||
            ![position.x, position.y].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) {
          error('書櫃位置資料無效。');
        }
        return [id, { row: position.row, x: position.x, y: position.y }];
      }));
    }
    if (input?.ornaments !== undefined) {
      const choices = ['none', 'vase', 'globe', 'cat'];
      if (!Array.isArray(input.ornaments) || input.ornaments.length !== 2 ||
          !input.ornaments.every(choice => choices.includes(choice))) error('擺飾選擇無效。');
      saved.ornaments = [...input.ornaments];
    }
    if (input?.bookSlots !== undefined) {
      const entries = Object.entries(input.bookSlots ?? {});
      const slots = new Set();
      if (entries.some(([id, slot]) => {
        if (!isId(id) || !Number.isSafeInteger(slot) || slot < 0 || slot >= 4096 || slots.has(slot)) return true;
        slots.add(slot);
        return false;
      })) error('書位設定無效。');
      saved.bookSlots = Object.fromEntries(entries);
    }
    this.db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
      .run('shelfDecorations', JSON.stringify(saved));
    return saved;
  }
  async savePoster(photoId,data) {
    if(!isId(photoId)||typeof data!=='string'||data.length>2500000||!data.startsWith('data:image/jpeg;base64,'))error('影片預覽資料無效。');
    const row=this.db.prepare('SELECT doc FROM books').all().map(r=>JSON.parse(r.doc)).find(b=>b.photos.some(p=>p.id===photoId));
    const p=row?.photos.find(p=>p.id===photoId);if(!p||p.kind!=='video'||row.deletedAt||this.busy.has(row.id))error('目前無法更新影片預覽。');
    const posterPath=p.thumb+'.poster.webp';if(p.posterReady||await exists(posterPath))return {ok:true};const target=p.thumb+'.'+randomUUID()+'.partial';try{const output=await sharp(Buffer.from(data.split(',')[1],'base64'),{limitInputPixels:10000000}).resize({width:1000,height:1000,fit:'inside',withoutEnlargement:true}).webp({quality:80}).toBuffer();if(output.length>600000)error('影片預覽太大。');await fs.writeFile(target,output);await renameReady(target,posterPath);this.displaySizes.delete(p.id);return {ok:true};}finally{await fs.rm(target,{force:true});}
  }
  async importFrame(file,slot) {
    if(![0,1].includes(slot))error('相框位置無效。');
    const info=await fs.stat(file);if(info.size>100*1024**2)error('相框照片上限 100 MB。');
    const folder=path.join(this.root,'decorations');await fs.mkdir(folder,{recursive:true});const assetId=randomUUID(),target=path.join(folder,assetId+'.webp');
    try {await sharp(file,{limitInputPixels:100000000}).rotate().resize({width:1400,height:1400,fit:'inside',withoutEnlargement:true}).webp({quality:88}).toFile(target);const frames=this.settings().shelfDecorations.frames.filter(f=>f.slot!==slot);return this.saveShelf({frames:[...frames,{slot,assetId}]});}
    catch(e){await fs.rm(target,{force:true});throw new Error('無法載入相框照片：'+e.message);}
  }

  assertEditable(id,revision){const d=this.raw(id);if(d.deletedAt||this.busy.has(id))error('這本書正在處理中。');if(d.revision!==revision)error('旅行書已有較新的變更，請重新開啟。');return d;}
  async importEffect(input){
    const d=this.assertEditable(input.bookId,input.revision),p=d.photos.find(p=>p.id===input.photoId&&!p.deletedAt);if(!p||mediaKind(p.ext)!=='image')error('請選擇有效照片。');
    if(typeof input.data!=='string'||input.data.length>22000000||!/^data:image\/(png|jpeg|webp);base64,/.test(input.data))error('效果圖請使用 15 MB 以內的 PNG、JPEG 或 WebP。');
    this.busy.add(d.id);const folder=path.join(this.root,'books',d.id,'effects'),name=p.id+'-'+randomUUID()+'.webp',target=path.join(folder,name);
    try{await fs.mkdir(folder,{recursive:true});await sharp(Buffer.from(input.data.split(',')[1],'base64'),{limitInputPixels:100000000}).rotate().resize({width:2400,height:2400,fit:'inside',withoutEnlargement:true}).webp({quality:90}).toFile(target);p.effectFile=target;p.effectSha=await hashFile(target);p.effectMode=input.mode==='scene'?'scene':'popout';p.highlight=true;d.revision++;d.updatedAt=new Date().toISOString();this.put(d);return this.publicDoc(d);}catch(e){await fs.rm(target,{force:true});throw e;}finally{this.busy.delete(d.id);}
  }
  async duplicateDesign(input){
    const source=this.assertEditable(input.bookId,input.revision);if(source.pages.length>1800)error('頁數過多，請先拆成較小的旅行書。');this.busy.add(source.id);
    const id=randomUUID(),temp=path.join(this.root,'staging',id),final=path.join(this.root,'books',id),map=new Map(source.photos.map(p=>[p.id,randomUUID()]));
    try{
      const total=source.photos.reduce((n,p)=>n+p.size,0),space=await fs.statfs(this.root);if(Number(space.bavail)*Number(space.bsize)<total+100000000)error('空間不足，無法建立保留原書的排版副本。');
      await fs.mkdir(path.join(temp,'media'),{recursive:true});await fs.mkdir(path.join(temp,'thumbs'));await fs.mkdir(path.join(temp,'effects'));
      const photos=[];
      for(const p of source.photos){const pid=map.get(p.id),original=p.local||p.source;if(!await exists(original))error('原檔離線：'+p.name+'，請先重新連結再建立副本。');if(await hashFile(original)!==p.sha)error('原檔內容已改變，請先核對：'+p.name);
        await fs.copyFile(original,path.join(temp,'media',pid+p.ext));const thumb=await exists(p.thumb+'.poster.webp')?p.thumb+'.poster.webp':p.thumb;await fs.copyFile(thumb,path.join(temp,'thumbs',pid+'.webp'));
        let effectFile;if(p.effectFile){await fs.copyFile(p.effectFile,path.join(temp,'effects',pid+'.webp'));effectFile=path.join(final,'effects',pid+'.webp');}
        photos.push({...p,id:pid,fit:p.fit||'contain',local:path.join(final,'media',pid+p.ext),source:null,thumb:path.join(final,'thumbs',pid+'.webp'),posterReady:!!p.posterReady||thumb!==p.thumb,effectFile,removedUsage:undefined});
      }
      const now=new Date().toISOString(),base={...source,id,title:source.title.slice(0,85)+'（新版排版副本）',photos,pages:source.pages.map(p=>({...p,photoIds:p.photoIds.map(id=>map.get(id))})),coverId:map.get(source.coverId)||'',revision:1,createdAt:now,updatedAt:now,mode:'copy',sourceFolder:'',demo:false,designSourceId:source.id};
      const doc=editorialPlan(base,input.style,randomUUID);doc.travelMap=cleanMap(source.travelMap,doc.photos,doc.pages,map);if(doc.pages.length>2000)error('排版後超過 2,000 個跨頁限制。');await renameReady(temp,final);try{this.put(doc);}catch(e){await fs.rm(final,{recursive:true,force:true});throw e;}return this.publicDoc(doc);
    }finally{this.busy.delete(source.id);await fs.rm(temp,{recursive:true,force:true});}
  }
  mediaUsage(bookId,ids){const d=this.raw(bookId),chosen=new Set(ids);return {pages:d.pages.filter(p=>p.photoIds.some(id=>chosen.has(id))).map(p=>p.id),cover:chosen.has(d.coverId),frames:this.settings().shelfDecorations.frames.filter(f=>f.bookId===bookId&&chosen.has(f.photoId)).length};}
  async trashMedia(input){
    const d=this.assertEditable(input.bookId,input.revision),ids=new Set(input.photoIds||[]);if(!ids.size||ids.size>MAX_PHOTOS||[...ids].some(id=>!d.photos.some(p=>p.id===id)))error('照片選擇無效。');
    const frames=this.settings().shelfDecorations.frames;
    const placements=new Map(d.photos.filter(p=>ids.has(p.id)).map(p=>[p.id,d.pages.flatMap(page=>page.photoIds.includes(p.id)?[{pageId:page.id,index:page.photoIds.indexOf(p.id)}]:[])]));
    const pending=new Map(),unplaced=[];
    for(const p of d.photos.filter(p=>ids.has(p.id))){
      if(input.restore){
        if(!p.deletedAt)continue;p.deletedAt=null;let placed=false;
        for(const place of p.removedUsage?.placements||[]){const page=d.pages.find(x=>x.id===place.pageId);if(page&&!page.photoIds.includes(p.id)){if(!pending.has(page.id))pending.set(page.id,[]);pending.get(page.id).push({id:p.id,index:place.index});placed=true;}}
        if(!placed)unplaced.push(p);
        if(!d.coverId)d.coverId=p.id;for(const f of p.removedUsage?.frames||[])if(!frames.some(x=>x.slot===f.slot))frames.push(f);delete p.removedUsage;
      }else{
        if(p.deletedAt)continue;p.removedUsage={frames:frames.filter(f=>f.bookId===d.id&&f.photoId===p.id),placements:placements.get(p.id)};p.deletedAt=new Date().toISOString();d.pages.forEach(page=>{page.photoIds=page.photoIds.filter(id=>id!==p.id);});
      }
    }
    for(const [pageId,entries] of pending){const page=d.pages.find(p=>p.id===pageId);for(const entry of entries.sort((a,b)=>a.index-b.index)){if(page.photoIds.length<6)page.photoIds.splice(Math.min(entry.index,page.photoIds.length),0,entry.id);else unplaced.push(d.photos.find(p=>p.id===entry.id));}}
    for(const p of new Map(unplaced.filter(p=>!d.pages.some(page=>page.photoIds.includes(p.id))).map(p=>[p.id,p])).values())if(d.pages.length<2000)d.pages.push({id:randomUUID(),layout:d.designStyle||'auto',photoIds:[p.id],title:p.name,date:'',note:'',noteMode:'auto'});
    if(!input.restore){if(ids.has(d.coverId))d.coverId=d.photos.find(p=>!p.deletedAt&&mediaKind(p.ext)==='image')?.id||d.photos.find(p=>!p.deletedAt)?.id||'';}
    d.revision++;d.updatedAt=new Date().toISOString();this.put(d,{shelfDecorations:{...this.settings().shelfDecorations,frames:input.restore?frames:frames.filter(f=>f.bookId!==d.id||!ids.has(f.photoId))}});return this.publicDoc(d);
  }
  async purgeMedia(input){
    if ((input.photoIds || []).some(id => this.playback.jobs.get(id)?.status === 'running')) error('影片正在製作播放副本，請先取消或等待完成。');
    const d=this.assertEditable(input.bookId,input.revision),ids=new Set(input.photoIds||[]);if(input.confirm!=='永久刪除書庫副本'||!ids.size||[...ids].some(id=>!d.photos.some(p=>p.id===id&&p.deletedAt)))error('僅能永久刪除已在照片回收區的項目，請先確認。');
    this.busy.add(d.id);const temp=path.join(this.root,'staging',randomUUID()),moved=[];
    try{
      const all=this.db.prepare('SELECT id,doc FROM books').all().filter(r=>r.id!==d.id).map(r=>JSON.parse(r.doc)),otherHistory=this.db.prepare('SELECT doc FROM history WHERE bookId<>?').all(d.id).map(r=>JSON.parse(r.doc));const shared=new Set([...all,...otherHistory].flatMap(b=>b.photos.flatMap(p=>[p.local,p.source,p.thumb,p.thumb+'.poster.webp',p.effectFile]).filter(Boolean)));
      const files=new Set();for(const p of d.photos.filter(p=>ids.has(p.id))){if(mediaKind(p.ext)==='video')files.add(this.playback.file(p));for(const f of [p.local,p.thumb,p.thumb+'.poster.webp',p.effectFile])if(f)files.add(f);const effects=path.join(this.root,'books',d.id,'effects');for(const name of await fs.readdir(effects).catch(()=>[]))if(name.startsWith(p.id+'-')||name===p.id+'.webp')files.add(path.join(effects,name));}
      await fs.mkdir(temp);sharp.cache(false);
      for(const f of files){const absolute=path.resolve(f),relative=path.relative(path.join(this.root,'books'),absolute),cacheRelative=path.relative(this.playback.root,absolute);const insideBook=relative&&!relative.startsWith('..')&&!path.isAbsolute(relative),insideCache=cacheRelative&&!cacheRelative.startsWith('..')&&!path.isAbsolute(cacheRelative);if((!insideBook&&!insideCache)||shared.has(absolute)||!await exists(absolute))continue;const staged=path.join(temp,String(moved.length));await renameReady(absolute,staged);moved.push({absolute,staged});}
      const scrub=b=>{b.photos=b.photos.filter(p=>!ids.has(p.id));b.pages.forEach(p=>{p.photoIds=p.photoIds.filter(id=>!ids.has(id));});if(ids.has(b.coverId))b.coverId=b.photos.find(p=>!p.deletedAt)?.id||'';b.travelMap=cleanMap(b.travelMap,b.photos,b.pages);return b;};scrub(d);d.revision++;d.updatedAt=new Date().toISOString();
      this.db.exec('BEGIN IMMEDIATE');try{this.db.prepare('UPDATE books SET doc=? WHERE id=?').run(JSON.stringify(d),d.id);for(const row of this.db.prepare('SELECT revision,doc FROM history WHERE bookId=?').all(d.id))this.db.prepare('UPDATE history SET doc=? WHERE bookId=? AND revision=?').run(JSON.stringify(scrub(JSON.parse(row.doc))),d.id,row.revision);this.db.exec('COMMIT');}catch(e){this.db.exec('ROLLBACK');throw e;}
    }catch(e){for(const f of moved.reverse())await renameReady(f.staged,f.absolute).catch(()=>{});throw e;}finally{this.busy.delete(d.id);}
    await fs.rm(temp,{recursive:true,force:true});return this.publicDoc(d);
  }

  async save(input) {
    const old = this.raw(input.id);
    if (old.revision !== input.revision) error('這本書已有較新的變更，請重新開啟後再編輯。未儲存內容仍保留於畫面。');
    if (old.deletedAt || this.busy.has(old.id)) error('這本書正在處理其他工作，請稍後再儲存。');
    if (!text(input.title, 120).trim()) error('請填寫旅行書名稱。');
    const validPhotos = new Set(old.photos.filter(p=>!p.deletedAt).map(p => p.id));
    if (!Array.isArray(input.pages) || input.pages.length < 1 || input.pages.length > 2000) error('旅行書必須有 1–2,000 個跨頁。');
    const seen = new Set();
    const pages = input.pages.map(p => {
      if (!isId(p.id) || seen.has(p.id)) error('頁面編號重複或無效。'); seen.add(p.id);
      if (!LAYOUTS.includes(p.layout)) error('不支援這個版型。');
      if (!Array.isArray(p.photoIds) || p.photoIds.length > 6 || p.photoIds.some(id => !validPhotos.has(id))) error('頁面照片資料無效。');
      return { id: p.id, layout: p.layout, designMode: p.designMode === 'manual' ? 'manual' : 'auto', photoIds: [...new Set(p.photoIds)], title: text(p.title, 160), noteTitle:text(p.noteTitle,160), note: text(p.note, 20000), date: text(p.date, 40), noteMode:['auto','show','hide'].includes(p.noteMode)?p.noteMode:'auto', chapterStart:!!p.chapterStart, chapterTitle:text(p.chapterTitle,160) };
    });
    const changes = new Map((input.photos || []).map(p => [p.id, p]));
    const doc = { ...old, title: input.title.trim().slice(0, 120), subtitle: text(input.subtitle, 120), date: text(input.date, 80), author: text(input.author, 120), preface:text(input.preface ?? old.preface,30000), travelMap:cleanMap(input.travelMap ?? old.travelMap,old.photos,pages), designStyle:['minimal','reportage','showcase'].includes(input.designStyle)?input.designStyle:old.designStyle, chapterMode:input.chapterMode==='manual'?'manual':'auto', coverId: validPhotos.has(input.coverId) ? input.coverId : old.coverId, pages,
      photos: old.photos.map(p => ({ ...p, caption: text(changes.get(p.id)?.caption, 5000), role:['hero','detail'].includes(changes.get(p.id)?.role)?changes.get(p.id).role:'auto', highlight:!!changes.get(p.id)?.highlight, fit:['contain','adaptive'].includes(changes.get(p.id)?.fit)?changes.get(p.id).fit:'cover', effectMode:['lift','popout','scene'].includes(changes.get(p.id)?.effectMode)?changes.get(p.id).effectMode:'none', focusX: Math.min(100, Math.max(0, Number.isFinite(changes.get(p.id)?.focusX) ? changes.get(p.id).focusX : 50)), focusY: Math.min(100, Math.max(0, Number.isFinite(changes.get(p.id)?.focusY) ? changes.get(p.id).focusY : 50)) })),
      revision: old.revision + 1, updatedAt: new Date().toISOString() };
    this.put(doc); return this.publicDoc(doc);
  }
  async trash(id, restore = false) { if (this.busy.has(id)) error('這本書正在處理中。'); const d = this.raw(id); d.deletedAt = restore ? null : new Date().toISOString(); d.updatedAt = new Date().toISOString(); d.revision++; this.put(d); return this.publicDoc(d); }
  async scanFolder(folder, recursive = true) {
    const base = await fs.realpath(folder); const files = [], skipped = [];
    const walk = async dir => {
      for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) { skipped.push({ name: path.relative(base, full), reason: '略過捷徑／符號連結' }); continue; }
        if (entry.isDirectory() && recursive) await walk(full);
        if (!entry.isFile()) continue;
        if (!EXTENSIONS.has(path.extname(entry.name).toLowerCase())) { skipped.push({ name: path.relative(base, full), reason: '不支援的格式' }); continue; }
        const stat = await fs.stat(full);
        if (stat.size > mediaLimit(entry.name)) { skipped.push({ name: entry.name, reason: '超過此格式容量限制（照片 100 MB／影片 1 GB／聲音 250 MB）' }); continue; }
        if (files.length >= MAX_PHOTOS) error('每次最多 5,000 張照片，請拆成多本旅行書。');
        files.push({ id: randomUUID(), source: full, name: entry.name, relative: path.relative(base, full), size: stat.size });
      }
    };
    await walk(base);
    const token = randomUUID(); this.scans.set(token, { base, files, skipped });
    return this.scanResult(token);
  }
  scanResult(token) { const s = this.scans.get(token); if (!s) error('匯入預覽已失效，請重新選擇資料夾。'); return { token, folderName: path.basename(s.base), totalSize: s.files.reduce((v, f) => v + f.size, 0), files: s.files.map(({ source, ...f }) => f), skipped: s.skipped }; }
  async createUpload() { const token = randomUUID(), base = path.join(this.root, 'staging', token); await fs.mkdir(base); this.scans.set(token, { base, files: [], skipped: [], upload: true }); return token; }
  async upload(token, name, buffer) { return this.uploadStream(token, name, Readable.from(buffer)); }
  async uploadStream(token, name, stream) {
    const scan = this.scans.get(token); if (!scan?.upload) error('上傳工作已失效。');
    if (scan.files.length >= MAX_PHOTOS) error('每次最多 5,000 個照片或影音檔。');
    name = text(name, 1000).replaceAll('\\', '/');
    if (!name || name.split('/').some(s => s === '..' || s === '.' || !s) || path.isAbsolute(name)) error('檔名無效。');
    const ext = path.extname(name).toLowerCase();
    if (!EXTENSIONS.has(ext)) { scan.skipped.push({ name, reason: '不支援的格式' }); stream.resume?.(); return; }
    const id = randomUUID(), source = path.join(scan.base, id + ext), limit = mediaLimit(name); let size = 0;
    try {
      await pipeline(stream, new Transform({ transform(chunk, enc, cb) { size += chunk.length; cb(size > limit ? new Error('檔案超過此格式容量限制。') : null, chunk); } }), createWriteStream(source, { flags: 'wx' }));
      scan.files.push({ id, name: path.basename(name), relative: name, source, size });
    } catch(e) { await fs.rm(source, {force:true}); throw e; }
  }
  async discardScan(token) { const s = this.scans.get(token); if (s?.upload) await fs.rm(s.base, { recursive: true, force: true }); this.scans.delete(token); }
  startImport(options) {
    const scan = this.scans.get(options.token); if (!scan) error('請先選取照片資料夾。');
    if (options.mode === 'link' && scan.upload) error('瀏覽器預覽僅支援複製匯入；請使用電腦版連結資料夾。');
    if (!['copy', 'link'].includes(options.mode) || !text(options.title, 120).trim()) error('請填寫書名並選擇匯入方式。');
    const selected = new Set(options.selected || []), files = scan.files.filter(f => selected.has(f.id));
    if (!files.length) error('請至少選擇一張照片。');
    if (options.bookId) {
      const old = this.raw(options.bookId);
      if (this.busy.has(old.id) || old.deletedAt) error('這本書目前無法新增照片。');
      if (old.mode !== options.mode) error('新增照片必須使用與旅行書相同的保存方式。');
      if (old.photos.length + files.length > MAX_PHOTOS) error('每本最多 5,000 張照片。');
    }
    const previousBytes = options.bookId ? this.raw(options.bookId).photos.reduce((n, p) => n + p.size, 0) : 0;
    if (previousBytes + files.reduce((n, p) => n + p.size, 0) > MAX_ARCHIVE - MAX_PHOTOS * 600000) error('這本書將超過完整備份容量，請拆成多本旅行書。');
    if (options.bookId) this.busy.add(options.bookId);
    const id = randomUUID(), job = { id, status: 'running', done: 0, total: files.length, cancelled: false, skipped: [...scan.skipped] };
    this.jobs.set(id, job);
    this.runImport(job, scan, files, options).catch(e => { job.status = job.cancelled ? 'cancelled' : 'failed'; job.error = e.message; });
    return { jobId: id };
  }
  async runImport(job, scan, files, options) {
    const bookId = randomUUID(), temp = path.join(this.root, 'staging', bookId), final = options.bookId ? path.join(this.root, 'books', options.bookId, 'imports', bookId) : path.join(this.root, 'books', bookId);
    try {
      await fs.mkdir(path.join(temp, 'media'), { recursive: true }); await fs.mkdir(path.join(temp, 'thumbs'));
      const space = await fs.statfs(this.root); const bytes = files.reduce((v, f) => v + f.size, 0);
      if (Number(space.bavail) * Number(space.bsize) < bytes + files.length * 600000 + 100000000) error('可用磁碟空間不足，請先釋放空間。');
      const photos = [], hashes = new Set(options.bookId ? this.raw(options.bookId).photos.map(p => p.sha) : []);
      for (const f of files) {
        checkCancel(job);
        try {
          const sha = await hashFile(f.source);
          if (hashes.has(sha)) { job.skipped.push({ name: f.relative, reason: '內容完全相同的重複照片' }); job.done++; continue; }
          const id = randomUUID(), ext = path.extname(f.name).toLowerCase(), kind = mediaKind(f.name);
          const thumbFile = path.join(temp, 'thumbs', id + '.webp');
          let meta = { width: kind === 'video' ? 1600 : 1000, height: kind === 'video' ? 900 : 1000 }, captured = '';
          if (kind === 'image') {
            meta = await sharp(f.source, { limitInputPixels: 100000000 }).metadata();
            if (!meta.width || !meta.height) throw new Error('無法讀取照片尺寸');
            for (const [width, height, quality] of [[1800, 1400, 84], [900, 700, 65], [600, 450, 45]]) {
              await sharp(f.source, { limitInputPixels: 100000000 }).rotate().resize(width, height, { fit: 'inside', withoutEnlargement: true }).webp({ quality }).toFile(thumbFile);
              if ((await fs.stat(thumbFile)).size <= 600000) break;
            }
            if ((await fs.stat(thumbFile)).size > 600000) throw new Error('預覽圖容量超過限制');
            const info = await exifr.parse(f.source, { pick: ['DateTimeOriginal'] }).catch(() => null);
            captured = info?.DateTimeOriginal instanceof Date && Number.isFinite(info.DateTimeOriginal.getTime()) ? info.DateTimeOriginal.toISOString() : '';
          } else {
            await validateMediaHeader(f.source);
            await fs.writeFile(thumbFile, await fs.readFile(path.join(this.assets, kind + '-placeholder.webp')));
          }
          if (options.mode === 'copy') { await fs.copyFile(f.source, path.join(temp, 'media', id + ext)); if (await hashFile(path.join(temp, 'media', id + ext)) !== sha) error('匯入期間照片已被修改'); }
          photos.push({ id, name: f.name, relative: f.relative, size: f.size, sha, ext, kind, width: meta.width, height: meta.height, captured, caption: '', focusX: 50, focusY: 50,
            source: options.mode === 'link' ? f.source : null, local: options.mode === 'copy' ? path.join(final, 'media', id + ext) : null, thumb: path.join(final, 'thumbs', id + '.webp') });
          hashes.add(sha);
        } catch (e) { if (['ENOSPC', 'EACCES', 'EPERM', 'EROFS', 'EIO'].includes(e.code)) throw e; job.skipped.push({ name: f.relative, reason: e.message.includes('pixel') ? '圖片尺寸過大（上限 1 億像素）' : mediaKind(f.name) === 'image' ? '照片損毀或無法解碼' : e.message }); }
        job.done++;
      }
      checkCancel(job);
      if (!photos.length) error('沒有可匯入的照片或影音，未建立旅行書。');
      photos.sort((a, b) => options.sort === 'name' ? a.relative.localeCompare(b.relative, 'zh-Hant', { numeric: true }) : (a.captured || '9999').localeCompare(b.captured || '9999') || a.relative.localeCompare(b.relative, 'zh-Hant', { numeric: true }));
      const pages = [];
      let group = [], day = null;
      const finish = () => { if (group.length) pages.push({ id: randomUUID(), layout: 'auto', designMode: 'auto', title: '旅行的片刻', note: '', date: day || '', photoIds: group.map(p => p.id) }); group = []; };
      for (const p of photos) { const d = p.captured.slice(0, 10); if (group.length && (group.length === 4 || d !== day)) finish(); day = d; group.push(p); } finish();
      if (pages.length > 2000) error('分日後超過每本 2,000 個跨頁的限制，請拆成多本旅行書。');
      const now = new Date().toISOString();
      const doc = { id: bookId, revision: 1, title: options.title.trim(), subtitle: 'TRAVEL JOURNAL', author: '我的旅行紀錄', date: text(options.date, 80), mode: options.mode,
        sourceFolder: options.mode === 'link' ? scan.base : '', coverId: (photos.find(p => p.kind === 'image') || photos[0]).id, photos, pages, createdAt: now, updatedAt: now, deletedAt: null, demo: false };
      await fs.mkdir(path.dirname(final), { recursive: true }); await renameReady(temp, final);
      let saved = doc;
      if (options.bookId) { const old = this.raw(options.bookId); saved = { ...old, photos: [...old.photos, ...photos], pages: [...old.pages, ...pages], revision: old.revision + 1, updatedAt: now }; }
      try { this.put(saved); } catch (e) { await fs.rm(final, { recursive: true, force: true }); throw e; }
      job.status = 'complete'; job.bookId = saved.id;
      await this.discardScan(options.token).catch(() => this.scans.delete(options.token));
    } finally { if (options.bookId) this.busy.delete(options.bookId); await fs.rm(temp, { recursive: true, force: true }); }
  }
  job(id) { const j = this.jobs.get(id); if (!j) error('找不到匯入工作。'); const { cancelled, ...info } = j; return info; }
  cancelJob(id) { const j = this.jobs.get(id); if (j?.status === 'running') j.cancelled = true; }
  playbackPhoto(photoId) {
    if (!isId(photoId)) error('影片編號無效。');
    for (const row of this.db.prepare('SELECT doc FROM books').all()) {
      const book = JSON.parse(row.doc);
      const photo = book.photos.find(p => p.id === photoId && !p.deletedAt && mediaKind(p.ext) === 'video');
      if (!book.deletedAt && photo) return { book, photo };
    }
    error('找不到這支影片，請重新開啟旅行書。');
  }
  async startPlayback(photoId) {
    const { book, photo } = this.playbackPhoto(photoId);
    const state = await this.playback.status(photo);
    if (['running', 'complete'].includes(state.status)) return state;
    if (this.busy.has(book.id)) error('這本書正在處理中，請稍後再試。');
    const source = photo.local || photo.source;
    if (!await exists(source)) error('原影片目前離線，請先重新連結資料夾。');
    return this.playback.start(photo, source);
  }
  async playbackStatus(photoId) { return this.playback.status(this.playbackPhoto(photoId).photo); }
  cancelPlayback(photoId) { this.playbackPhoto(photoId); return this.playback.cancel(photoId); }
  async media(photoId, size = 'preview') {
    if(photoId.startsWith('frame:')&&isId(photoId.slice(6))){const id=photoId.slice(6);if(!this.settings().shelfDecorations.frames.some(f=>f.assetId===id))error('找不到相框照片。');return path.join(this.root,'decorations',id+'.webp');}
    if (!isId(photoId)) error('照片編號無效。');
    for (const row of this.db.prepare('SELECT doc FROM books').all()) {
      const p = JSON.parse(row.doc).photos.find(p => p.id === photoId);
      if (p) { const original = p.local || p.source;if(size==='playback'&&mediaKind(p.ext)==='video'&&await exists(this.playback.file(p)))return this.playback.file(p);if(size==='effect'&&p.effectFile&&await exists(p.effectFile))return p.effectFile; return ['original','playback'].includes(size) && await exists(original) ? original : await exists(p.thumb+'.poster.webp')?p.thumb+'.poster.webp':p.thumb; }
    }
    error('找不到照片。');
  }
  shareStatus(id) { const state = this.shareProgress.get(id); return state ? { ...state, seconds: this.playback.jobs.get(state.photoId)?.seconds || 0 } : null; }
  async backup(id, destination, { share = false, web = false } = {}) {
    share = share || web;
    if (this.busy.has(id)) error('這本書已有備份或重新連結工作正在進行。'); this.busy.add(id);
    const temp = destination + '.' + randomUUID() + '.partial';
    try {
      const doc = this.raw(id), entries = [], posterIds=new Set();
      const progress = { done: 0, total: 0, stage: '整理內容', status: 'running' };
      if (web) {
        await fs.access(path.join(this.sharedAssets, 'reader.js')).catch(() => error('網頁分享元件尚未準備好，請使用新版旅頁。'));
        this.shareProgress.set(id, progress);
      }
      if (share) {
        if (doc.deletedAt) error('請先將旅行書取回書櫃，再分享。');
        doc.photos = doc.photos.filter(photo => !photo.deletedAt);
        doc.photos.forEach(photo => { delete photo.removedUsage; });
        const visible = new Set(doc.photos.map(photo => photo.id));
        doc.pages.forEach(page => { page.photoIds = page.photoIds.filter(photoId => visible.has(photoId)); });
        if (!visible.has(doc.coverId)) doc.coverId = doc.photos[0]?.id || '';
      }
      progress.total = doc.photos.length;
      for (const p of doc.photos) {
        const original = p.local || p.source;
        if (!await exists(original)) error('原圖離線：' + p.name + '。請重新連結後再完整備份。');
        if (await hashFile(original) !== p.sha) error('原圖已變更：' + p.name + '。請先重新掃描並確認，不能當作原照片備份。');
        if (web && mediaKind(p.ext) === 'image') Object.assign(p, await webpSize(p.thumb).catch(() => ({})));
        let media = original;
        if (web && mediaKind(p.ext) === 'video') {
          progress.stage = '製作相容影片'; progress.photoId = p.id;
          const state = await this.playback.start(p, original);
          if (state.status !== 'complete') await this.playback.task;
          if ((await this.playback.status(p)).status !== 'complete') error('影片無法製作相容副本：' + p.name);
          media = this.playback.file(p);
          p.sha = await hashFile(media); p.ext = '.mp4'; p.size = (await fs.stat(media)).size;
        }
        entries.push({ path: 'media/' + p.id + p.ext, source: media, sha: p.sha, size: (await fs.stat(media)).size });
        const thumbnail=await exists(p.thumb+'.poster.webp')?p.thumb+'.poster.webp':p.thumb;if(thumbnail!==p.thumb)posterIds.add(p.id);
        entries.push({ path: 'thumbs/' + p.id + '.webp', source: thumbnail, sha: await hashFile(thumbnail), size: (await fs.stat(thumbnail)).size });
        if(p.effectFile){if(!await exists(p.effectFile)||await hashFile(p.effectFile)!==p.effectSha)error('效果圖缺少或已變更：'+p.name);entries.push({path:'effects/'+p.id+'.webp',source:p.effectFile,sha:p.effectSha,size:(await fs.stat(p.effectFile)).size});}
        progress.done++; progress.stage = '整理內容'; delete progress.photoId;
      }
      const total = entries.reduce((v, e) => v + e.size, 0); if (total > MAX_ARCHIVE) error('單本完整備份上限為 30 GB，請拆成多本旅行書。');
      const space = await fs.statfs(path.dirname(destination)); if (Number(space.bavail) * Number(space.bsize) < total + 100000000) error('備份目的地空間不足。');
      const clean = clone(doc); clean.sourceFolder = ''; clean.photos.forEach(p => { p.posterReady=!!p.posterReady||posterIds.has(p.id);delete p.source; delete p.local; delete p.thumb; delete p.effectFile; });
      const manifest = { format: 'travel-pages-backup', version: 3, createdAt: new Date().toISOString(), book: clean, files: entries.map(({ source, ...e }) => e) };
      const manifestText = JSON.stringify(manifest), manifestSize = Buffer.byteLength(manifestText);
      const readerFiles = web ? await sharedReaderFiles(clean, this.sharedAssets, this.assets) : [];
      const readerBytes = readerFiles.reduce((sum, entry) => sum + entry.data.length, 0);
      if (web && (total + readerBytes > MAX_ARCHIVE || Number(space.bavail) * Number(space.bsize) < total + readerBytes + 100000000)) error('網頁分享檔超過容量上限，或目的地空間不足。');
      if (manifestSize > MAX_MANIFEST || total + manifestSize > MAX_ARCHIVE) error('備份內容超過可還原的容量限制，請拆成多本旅行書。');
      const zip = new ZipArchive({ zlib: { level: 1 } });
      const out = createWriteStream(temp, { flags: 'wx' });
      const done = new Promise((resolve, reject) => { out.on('close', resolve); out.on('error', reject); zip.on('error', reject); zip.on('warning', reject); });
      progress.stage = '封裝分享檔';
      zip.pipe(out);
      if (!web) zip.append(manifestText, { name: 'manifest.json' });
      readerFiles.forEach(entry => zip.append(entry.data, { name: entry.path }));
      entries.forEach(e => zip.file(e.source, { name: e.path }));
      await Promise.all([zip.finalize(), done]);
      await renameReady(temp, destination);
      progress.status = 'complete';
      return { path: destination, photos: doc.photos.length, bytes: (await fs.stat(destination)).size };
    } finally { const state = this.shareProgress.get(id); if (state?.status === 'running') state.status = 'failed'; this.busy.delete(id); await fs.rm(temp, { force: true }); }
  }
  async restore(archive) {
    const newId = randomUUID(), temp = path.join(this.root, 'staging', newId), final = path.join(this.root, 'books', newId);
    await fs.mkdir(temp); let manifest, extracted = new Map(), total = 0, entries = 0;
    try {
      await new Promise((resolve, reject) => {
        yauzl.open(archive, { lazyEntries: true, autoClose: true }, (err, zip) => {
          if (err) return reject(new Error('無法讀取備份 ZIP 檔。'));
          let failed = false;
          const fail = e => { if (!failed) { failed = true; zip.close(); reject(e); } };
          zip.on('error', fail); zip.on('end', resolve);
          zip.on('entry', entry => {
            (async () => {
              const name = entry.fileName;
              if (++entries > MAX_PHOTOS * 3 + 1 || !/^(manifest\.json|media\/[a-zA-Z0-9_-]{1,80}\.(jpg|jpeg|png|webp|mp4|webm|avi|mov|m4v|mkv|wmv|mp3|m4a|wav)|thumbs\/[a-zA-Z0-9_-]{1,80}\.webp|effects\/[a-zA-Z0-9_-]{1,80}\.webp)$/.test(name) || extracted.has(name)) error('備份包含不允許、重複或過多的檔案。');
              if (entry.generalPurposeBitFlag & 1) error('不支援加密 ZIP。');
              if (entry.uncompressedSize > (name === 'manifest.json' ? MAX_MANIFEST : name.startsWith('thumbs/') ? MAX_PHOTO : name.startsWith('effects/') ? 15*1024**2 : mediaLimit(name))) error('備份檔案超過容量限制。');
              total += entry.uncompressedSize; if (total > MAX_ARCHIVE) error('備份解壓後超過 30 GB 限制。');
              const stream = await new Promise((res, rej) => zip.openReadStream(entry, (e, s) => e ? rej(e) : res(s)));
              const target = path.join(temp, name); await fs.mkdir(path.dirname(target), { recursive: true }); await pipeline(stream, createWriteStream(target, { flags: 'wx' }));
              extracted.set(name, { size: entry.uncompressedSize, sha: await hashFile(target) });
              if (name === 'manifest.json') manifest = JSON.parse(await fs.readFile(target, 'utf8'));
              if (!failed) zip.readEntry();
            })().catch(fail);
          }); zip.readEntry();
        });
      });
      if (manifest?.format !== 'travel-pages-backup' || ![1, 2, 3].includes(manifest.version)) error('不是支援的旅頁備份版本。');
      const d = manifest.book;
      if (!d || typeof d.title !== 'string' || !Array.isArray(d.photos) || d.photos.length > MAX_PHOTOS || !Array.isArray(d.pages) || !d.pages.length || d.pages.length > 2000 || !Array.isArray(manifest.files) || manifest.files.length !== d.photos.length * 2 + d.photos.filter(p=>p.effectSha).length || extracted.size !== manifest.files.length + 1) error('備份清單不完整。');
      const ids = new Set(); const expected = new Set();
      for (const p of d.photos) {
        if (!isId(p.id) || ids.has(p.id) || !EXTENSIONS.has(p.ext) || !/^[a-f0-9]{64}$/.test(p.sha)) error('備份照片資料無效。'); ids.add(p.id);
        expected.add('media/' + p.id + p.ext); expected.add('thumbs/' + p.id + '.webp');if(p.effectSha){if(!/^[a-f0-9]{64}$/.test(p.effectSha))error('效果圖資料無效。');expected.add('effects/'+p.id+'.webp');if(extracted.get('effects/'+p.id+'.webp')?.sha!==p.effectSha)error('效果圖校驗失敗。');}
      }
      const checked = new Set();
      for (const f of manifest.files) { const actual = extracted.get(f.path); if (!expected.has(f.path) || checked.has(f.path) || !actual || actual.sha !== f.sha || actual.size !== f.size) error('備份檔案缺少或校驗失敗。'); checked.add(f.path); }
      if (d.photos.some(p => extracted.get('media/' + p.id + p.ext)?.sha !== p.sha)) error('原圖校驗失敗。');
      if (d.pages.some(p => !isId(p.id) || !LAYOUTS.includes(p.layout) || !Array.isArray(p.photoIds) || p.photoIds.length > 6 || p.photoIds.some(id => !ids.has(id)))) error('頁面資料無效。');
      const photoMap = new Map(d.photos.map(p => [p.id, randomUUID()]));
      const pageMap=new Map(d.pages.map(p=>[p.id,randomUUID()]));
      const photos = [];
      for (const p of d.photos) {
        const id = photoMap.get(p.id); await fs.rename(path.join(temp, 'media', p.id + p.ext), path.join(temp, 'media', id + p.ext)); await fs.rename(path.join(temp, 'thumbs', p.id + '.webp'), path.join(temp, 'thumbs', id + '.webp'));
        const kind = mediaKind(p.ext); const mediaPath = path.join(temp, 'media', id + p.ext);
        const meta = kind === 'image' ? await sharp(mediaPath, { limitInputPixels: 100000000 }).metadata() : { width: p.width || 1600, height: p.height || 900 };
        if (kind !== 'image') await validateMediaHeader(mediaPath);
        if(p.effectSha){await fs.rename(path.join(temp,'effects',p.id+'.webp'),path.join(temp,'effects',id+'.webp'));await sharp(await fs.readFile(path.join(temp,'effects',id+'.webp')),{limitInputPixels:100000000}).metadata();}
        photos.push({ id, kind, effectFile:p.effectSha?path.join(final,'effects',id+'.webp'):undefined, effectSha:p.effectSha, effectMode:['lift','popout','scene'].includes(p.effectMode)?p.effectMode:'none', highlight:!!p.highlight,role:['hero','detail'].includes(p.role)?p.role:'auto',fit:['contain','adaptive'].includes(p.fit)?p.fit:'cover',deletedAt:text(p.deletedAt,40)||null,removedUsage:p.deletedAt?{placements:(Array.isArray(p.removedUsage?.placements)?p.removedUsage.placements:[]).filter(x=>pageMap.has(x.pageId)).map(x=>({pageId:pageMap.get(x.pageId),index:Number.isInteger(x.index)?Math.min(6,Math.max(0,x.index)):0}))}:undefined, posterReady:kind==='video'&&p.posterReady===true, name: text(p.name, 300), relative: text(p.relative, 1000), ext: p.ext, sha: p.sha, size: extracted.get('media/' + p.id + p.ext).size, width: meta.width, height: meta.height, captured: text(p.captured, 50), caption: text(p.caption, 5000), focusX: Number.isFinite(p.focusX) ? Math.min(100, Math.max(0, p.focusX)) : 50, focusY: Number.isFinite(p.focusY) ? Math.min(100, Math.max(0, p.focusY)) : 50, source: null, local: path.join(final, 'media', id + p.ext), thumb: path.join(final, 'thumbs', id + '.webp') });
      }
      await fs.rm(path.join(temp, 'manifest.json'));
      const now = new Date().toISOString();
      const doc = { id: newId, title: text(d.title, 110) + '（還原副本）', subtitle: text(d.subtitle, 120), author: text(d.author, 120), date: text(d.date, 80), preface:text(d.preface,30000), travelMap:cleanMap(d.travelMap,photos,d.pages.map(p=>({...p,id:pageMap.get(p.id),photoIds:p.photoIds.map(id=>photoMap.get(id))})),photoMap,pageMap), designStyle:['minimal','reportage','showcase'].includes(d.designStyle)?d.designStyle:undefined, chapterMode:d.chapterMode==='manual'?'manual':'auto', revision: 1, photos, pages: d.pages.map(p => ({ id: pageMap.get(p.id), layout: p.layout, designMode: p.designMode === 'manual' ? 'manual' : 'auto', title: text(p.title, 160), noteTitle:text(p.noteTitle,160), note: text(p.note, 20000), date: text(p.date, 40), noteMode:['auto','show','hide'].includes(p.noteMode)?p.noteMode:'auto', chapterStart:!!p.chapterStart, chapterTitle:text(p.chapterTitle,160), photoIds: p.photoIds.map(id => photoMap.get(id)) })), coverId: photoMap.get(d.coverId) || photos.find(p=>!p.deletedAt)?.id || '', mode: 'copy', sourceFolder: '', demo: false, deletedAt: null, createdAt: now, updatedAt: now };
      await renameReady(temp, final);
      try { this.put(doc); } catch (e) { await fs.rm(final, { recursive: true, force: true }); throw e; }
      return this.publicDoc(doc);
    } finally { await fs.rm(temp, { recursive: true, force: true }); }
  }
  async relink(id, folder) {
    if (this.busy.has(id)) error('這本書正在處理中。'); this.busy.add(id);
    try {
      const d = this.raw(id); if (d.mode !== 'link') error('這本書使用複製模式，不需重新連結。');
      const preview = await this.scanFolder(folder, true), scan = this.scans.get(preview.token), byHash = new Map();
      try { for (const f of scan.files) byHash.set(await hashFile(f.source), f.source); } finally { this.scans.delete(preview.token); }
      let found = 0;
      for (const p of d.photos) { const match = byHash.get(p.sha); if (match) { p.source = match; found++; } }
      d.sourceFolder = folder; d.updatedAt = new Date().toISOString(); d.revision++; this.put(d);
      return { book: await this.publicDoc(d), found, missing: d.photos.length - found };
    } finally { this.busy.delete(id); }
  }
  async seedDemo() {
    if (this.db.prepare('SELECT value FROM settings WHERE key=?').get('demoSeeded')) return;
    const paths = ['kyoto', 'garden', 'coffee', 'temple'].map(n => path.join(this.assets, n + '.png'));
    if (!(await Promise.all(paths.map(exists))).every(Boolean)) return;
    // Native image decoders cannot open virtual paths inside an Electron ASAR archive.
    // Materialize bundled demo assets through Node's ASAR-aware fs before decoding.
    const token = randomUUID(), seedFolder = path.join(this.root, 'staging', token); await fs.mkdir(seedFolder);
    const files = [];
    for (const asset of paths) { const name = path.basename(asset), source = path.join(seedFolder, name); await fs.writeFile(source, await fs.readFile(asset)); files.push({ id: randomUUID(), source, name, relative: name, size: (await fs.stat(source)).size }); }
    this.scans.set(token, { base: seedFolder, files, skipped: [], upload: true });
    const result = this.startImport({ token, selected: this.scans.get(token).files.map(f => f.id), mode: 'copy', title: '京都・慢慢走', date: '2026.10.12 — 10.18', sort: 'name' });
    while (this.jobs.get(result.jobId).status === 'running') await new Promise(r => setTimeout(r, 50));
    const job = this.jobs.get(result.jobId); if (job.status !== 'complete') error(job.error);
    const d = this.raw(job.bookId), byName = Object.fromEntries(d.photos.map(p => [path.parse(p.name).name, p.id]));
    d.demo = true; d.coverId = byName.kyoto;
    d.photos.find(p => p.id === byName.coffee).caption = '轉角的咖啡店，下次還想再來。';
    d.pages = [ { id: randomUUID(), layout: 'journal', title: '在京都，把步調放慢', note: '清晨走進巷弄，才發現最喜歡的風景，往往不在行程表上。\n\n在小店坐了一個下午，喝杯咖啡，讓時間慢一點。', date: '2026.10.14', photoIds: [byName.kyoto, byName.garden, byName.coffee, byName.temple] }, { id: randomUUID(), layout: 'hero', title: '留一點時間，給風景', note: '樹影落在木廊上，什麼都不做，也是一種旅行。', date: '2026.10.15', photoIds: [byName.garden, byName.temple] } ];
    this.put(d); this.db.prepare('DELETE FROM history WHERE bookId=?').run(d.id); this.db.prepare('INSERT INTO settings(key,value) VALUES(?,?)').run('demoSeeded', '1');
  }
}
