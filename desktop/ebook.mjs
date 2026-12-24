import {atlasModel} from '../src/map-atlas.js';
import {cityPath,mapPageIndex} from '../src/travel-map.js';
import {mapSvg} from './map-svg.mjs';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { ZipArchive } from 'archiver';
import { bookStructure } from '../src/layouts.js';

export const xml = value => String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const paragraphs = value => String(value || '').split('\n').map(t => `<p>${xml(t) || '&#160;'}</p>`).join('');
const xhtml = (title, body) => `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="zh-Hant" xml:lang="zh-Hant"><head><title>${xml(title)}</title><link rel="stylesheet" href="style.css" type="text/css"/></head><body>${body}</body></html>`;
const available = file => file ? fs.access(file).then(() => true).catch(() => false) : false;

export async function writeEpub(book, stage, destination, check = () => {}) {
  const structure = bookStructure(book), photos = new Map(book.photos.map(p => [p.id, p]));
  const figure = id => { const p = photos.get(id); return p ? `<figure><img src="images/${p.id}.jpg" alt="${xml(p.caption || p.name)}"/>${p.kind && p.kind !== 'image' ? `<p class="media-label">${p.kind === 'video' ? '影片' : '聲音'}靜態預覽 · ${xml(p.name)}（電子書不含影音原檔）</p>` : ''}${p.caption ? `<figcaption>${paragraphs(p.caption)}</figcaption>` : ''}</figure>` : ''; };
  const chapters = [
    { id:'cover', title:book.title, body:`<section epub:type="cover"><p class="eyebrow">TRAVEL PAGES</p><h1>${xml(book.title)}</h1>${figure(book.coverId)}<p>${xml(book.subtitle)}</p><p>${xml(book.date)}</p><p>${xml(book.author)}</p></section>` },
    { id:'preface', title:'序 · 旅程導讀', body:`<section epub:type="preface"><h1>序 · 旅程導讀</h1>${paragraphs(book.preface || '每一頁，都是再走一次。')}<p class="notice">本電子書保留照片、章節與文字；影片、聲音及互動立體效果以靜態預覽呈現。</p></section>` },
    ...book.pages.map((p, index) => ({ id:'page-'+index, title:p.chapterTitle || p.title || '旅行的片刻', body:`<section id="printed-${structure.bodyStart+index*2}"><p class="eyebrow">原書第 ${structure.bodyStart+index*2}–${structure.bodyStart+index*2+1} 頁 · ${xml(p.date)}</p><h1>${xml(p.chapterTitle || p.title || '旅行的片刻')}</h1>${p.photoIds.map(figure).join('')}${p.note ? `<section><h2>${xml(p.noteTitle || '旅行手記')}</h2>${paragraphs(p.note)}</section>` : ''}</section>` }))
  ];
  if(structure.mapLeaves)chapters.splice(2,0,{id:'journey-map',title:'大洲與行程地圖',body:`<section><h1>大洲與行程地圖</h1><img src="journey-map.svg" alt="旅程地圖"/><p>城市順序示意，非實際道路。離線底圖：Natural Earth（公有領域）。城市資料：<a href="https://www.geonames.org/">GeoNames</a>（<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>），城市名稱以旅頁顯示名稱整理。</p><ol>${atlasModel(book.travelMap).points.map(p=>{const index=mapPageIndex(book,p);return `<li>${index>=0?`<a href="page-${index}.xhtml">${xml(cityPath(p))}</a>`:xml(cityPath(p))}</li>`;}).join('')}</ol></section>`});
  const nav = xhtml('目錄', `<nav epub:type="toc" id="toc"><h1>目錄</h1><ol><li><a href="cover.xhtml">封面</a></li><li><a href="preface.xhtml">序 · 旅程導讀</a></li>${structure.mapLeaves?'<li><a href="journey-map.xhtml">旅程地圖</a></li>':''}${structure.chapters.map(c => `<li><a href="page-${c.index}.xhtml">${xml(c.title)} · 原書第 ${c.page} 頁</a></li>`).join('')}</ol></nav>`);
  const manifest = chapters.map(c=>`<item id="${c.id}" href="${c.id}.xhtml" media-type="application/xhtml+xml"/>`).join('') + book.photos.map(p=>`<item id="img-${p.id}" href="images/${p.id}.jpg" media-type="image/jpeg"${p.id===book.coverId?' properties="cover-image"':''}/>`).join('');
  const opf = `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="zh-Hant"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book-id">urn:uuid:${randomUUID()}</dc:identifier><dc:title>${xml(book.title)}</dc:title><dc:language>zh-Hant</dc:language><dc:creator>${xml(book.author || '旅頁')}</dc:creator><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="style" href="style.css" media-type="text/css"/>${manifest}${structure.mapLeaves?'<item id="map-image" href="journey-map.svg" media-type="image/svg+xml"/>':''}</manifest><spine><itemref idref="cover"/><itemref idref="preface"/>${structure.mapLeaves?'<itemref idref="journey-map"/>':''}<itemref idref="nav"/>${chapters.filter(c=>!['cover','preface','journey-map'].includes(c.id)).map(c=>`<itemref idref="${c.id}"/>`).join('')}</spine></package>`;
  const zip = new ZipArchive({ zlib:{level:1} }), out = createWriteStream(destination,{flags:'wx'});
  const done = new Promise((resolve,reject)=>{out.once('close',resolve);out.once('error',reject);zip.once('error',reject);zip.once('warning',reject);});
  zip.pipe(out);
  const cancellation=setInterval(()=>{try{check();}catch(e){zip.abort();out.destroy(e);}},200);
  try {
    zip.append('application/epub+zip',{name:'mimetype',store:true});
    zip.append('<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',{name:'META-INF/container.xml'});
    zip.append(opf,{name:'EPUB/package.opf'}); zip.append(nav,{name:'EPUB/nav.xhtml'});
    zip.append('body{font-family:serif;line-height:1.85;margin:6%;color:#28382c}h1{font-weight:normal;line-height:1.5}h2{font-size:1.2em}p{overflow-wrap:anywhere}figure{margin:1.6em 0;break-inside:avoid}img{display:block;max-width:100%;max-height:85vh;margin:auto}figcaption,.eyebrow,.media-label{font-size:.85em;color:#7d6a51}.notice{padding:1em;border:1px solid #d6c8ae}a{color:inherit}',{name:'EPUB/style.css'});
    if(structure.mapLeaves)zip.append(mapSvg(book.travelMap.points,book.travelMap),{name:'EPUB/journey-map.svg'});
    for(const c of chapters){check();zip.append(xhtml(c.title,c.body),{name:`EPUB/${c.id}.xhtml`});}
    for(const p of book.photos){check();zip.file(path.join(stage,'media',p.id+'.jpg'),{name:`EPUB/images/${p.id}.jpg`});}
    await Promise.all([zip.finalize(),done]);
  } catch(e) {zip.abort();out.destroy();await done.catch(()=>{});throw e;}
  finally{clearInterval(cancellation);}
}

export async function exportEbook(library, id, destination, format, renderPdf) {
  if(!['pdf','epub'].includes(format))throw Error('不支援的電子書格式。');
  if(library.busy.has(id))throw Error('這本書正在處理中，請先完成或取消其他工作。');
  const book = library.raw(id); if(book.deletedAt)throw Error('請先將旅行書取回書櫃。');
  const used = new Set([book.coverId,...book.pages.flatMap(p=>p.photoIds)]);
  book.photos=book.photos.filter(p=>!p.deletedAt&&used.has(p.id));
  const active=new Set(book.photos.map(p=>p.id));book.pages.forEach(p=>p.photoIds=p.photoIds.filter(id=>active.has(id)));
  if(!active.has(book.coverId))book.coverId=book.photos[0]?.id||'';
  library.busy.add(id);
  const job={status:'running',stage:'準備電子書圖片',done:0,total:book.photos.length,cancelled:false};
  library.ebookJobs ||= new Map();library.ebookJobs.set(id,job);
  const check=()=>{if(job.cancelled)throw Error('已取消電子書匯出，原書保留。');};
  const stage=path.join(library.root,'staging','ebook-'+randomUUID()),partial=destination+'.'+randomUUID()+'.partial';
  try{
    await fs.mkdir(path.join(stage,'media'),{recursive:true});
    for(const p of book.photos){
      check();job.name=p.name;
      const isImage=!p.kind||p.kind==='image';
      const effect=['popout','scene'].includes(p.effectMode)&&await available(p.effectFile);
      const source=effect?p.effectFile:isImage&&await available(p.local||p.source)?p.local||p.source:await available(p.thumb+'.poster.webp')?p.thumb+'.poster.webp':p.thumb;
      if(!await available(source))throw Error('無法讀取電子書圖片：'+p.name);
      await sharp(source,{limitInputPixels:200000000}).rotate().resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true}).flatten({background:'#faf6ec'}).jpeg({quality:88}).toFile(path.join(stage,'media',p.id+'.jpg'));
      p.effectAvailable=false;p.offline=true;p.posterReady=true;job.done++;
    }
    check();job.stage=format==='pdf'?'排版 PDF 頁面':'封裝 EPUB 電子書';
    if(format==='epub')await writeEpub(book,stage,partial,check);
    else {if(!renderPdf)throw Error('PDF 列印元件尚未準備好。');await renderPdf(book,stage,partial,job,check);}
    check();await fs.rename(partial,destination);job.status='complete';
    return {path:destination,bytes:(await fs.stat(destination)).size,format,photos:book.photos.length};
  }catch(e){job.status=job.cancelled?'cancelled':'failed';job.error=e.message;throw e;}
  finally{library.busy.delete(id);await fs.rm(stage,{recursive:true,force:true}).catch(()=>{});await fs.rm(partial,{force:true}).catch(()=>{});}
}
