import {atlasModel} from './map-atlas';
import {JourneyMapFace} from './JourneyMap';
import {cityPath} from './travel-map';
import React, { useEffect } from 'react';
import { StoryLeaf, PrefaceFace, ContentsFace, CoverFace } from './BookExperience';
import { bookStructure } from './layouts';
import './print-book.css';

export function BookLeaf({book,leaf}) {
  const structure=bookStructure(book);
  if(leaf===0||leaf===structure.backIndex)return <CoverFace book={book} back={leaf===structure.backIndex}/>;
  if(leaf<3)return <PrefaceFace book={book} side={leaf===1?'left':'right'}/>;
  if(leaf<structure.tocStart)return <JourneyMapFace book={book} leaf={leaf}/>;
  if(leaf<structure.bodyStart)return <ContentsFace book={book} structure={structure} leaf={leaf-structure.tocStart} onJump={()=>{}}/>;
  const index=Math.floor((leaf-structure.bodyStart)/2);
  return <StoryLeaf book={book} spread={book.pages[index]} index={index} side={(leaf-structure.bodyStart)%2?'right':'left'} printedPage={leaf} onMedia={()=>{}}/>;
}

export function PrintBook() {
  const { book, start, end, appendix } = window.travelPrint;
  const structure=bookStructure(book);
  useEffect(()=>{let active=true;(async()=>{
    const images=[...document.images];images.forEach(image=>image.loading='eager');
    await Promise.all(images.map(image=>image.decode()));await document.fonts.ready;
    if(active)window.travelPrintReady=true;
  })().catch(e=>window.travelPrintError=e.message);return()=>{active=false;};},[]);
  if(appendix)return <main className="print-appendix"><h1>完整手記與照片備註</h1><p>本附錄保留完整文字，避免原書固定版面中的捲動區文字在列印時被截斷。</p>{book.travelMap?.enabled&&<section><h2>城市總覽地圖 · 城市清單</h2><ol>{atlasModel(book.travelMap).points.map(p=><li key={p.id}>{cityPath(p)}</li>)}</ol></section>}{book.preface&&<section><h2>序 · 旅程導讀</h2><p>{book.preface}</p></section>}{book.pages.map((p,i)=>p.note&&<section key={p.id}><h2>原書第 {structure.bodyStart+i*2}–{structure.bodyStart+i*2+1} 頁 · {p.noteTitle||p.chapterTitle||p.title||'旅行手記'}</h2><p>{p.note}</p></section>)}{book.photos.filter(p=>p.caption||p.kind==='video'||p.kind==='audio').map(p=><section key={p.id}><h2>{p.name}</h2>{p.kind&&p.kind!=='image'&&<p>電子書僅保留{p.kind==='video'?'影片':'聲音'}靜態預覽；原始影音保存在旅頁旅行書與完整備份中。</p>}<p>{p.caption}</p></section>)}</main>;
  return <main className="print-book">{Array.from({length:end-start},(_,i)=>start+i).map(leaf=>{
    const content=<BookLeaf book={book} leaf={leaf}/>;
    return <section className="print-leaf" key={leaf}>{content}</section>;
  })}</main>;
}
