import {JourneyMapFace} from './JourneyMap';
import React, { useEffect, useRef, useState } from 'react';
import { bookStructure } from './layouts';
import { StoryLeaf, PrefaceFace, ContentsFace, CoverFace } from './BookExperience';
import { mobileReaderSize } from './reader-size';
import './mobile-reader.css';

export function MobileBookReader({ book, leaf, onLeaf, onMedia, blocked }) {
  const structure = bookStructure(book);
  const stage = useRef(null), swipe = useRef(null), suppressClick = useRef(false), clickTimer = useRef(null);
  const [size, setSize] = useState({ width: 280, height: 394 });
  const [contents, setContents] = useState(false);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize(mobileReaderSize(entry.contentRect.width, entry.contentRect.height)));
    observer.observe(stage.current);
    return () => { observer.disconnect(); clearTimeout(clickTimer.current); };
  }, []);
  useEffect(() => { stage.current.scrollTop = 0; }, [leaf]);
  const jump = target => {
    if (blocked) return;
    onLeaf(Math.max(0, Math.min(structure.backIndex, target)));
    setContents(false);
  };
  const pointerDown = event => {
    if (blocked || contents || event.button !== 0 || event.target.closest('input,textarea,select,a,.printed-toc,.journey-map-stops')) return;
    swipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY, time: Date.now() };
  };
  const pointerUp = event => {
    const start = swipe.current; swipe.current = null;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - start.time < 1500) {
      suppressClick.current = true;
      clearTimeout(clickTimer.current);
      clickTimer.current = setTimeout(() => { suppressClick.current = false; }, 350);
      jump(leaf + (dx < 0 ? 1 : -1));
    }
  };
  let content;
  if (leaf === 0 || leaf === structure.backIndex) content = <CoverFace book={book} back={leaf > 0} onOpen={() => jump(1)}/>;
  else if (leaf <= 2) content = <PrefaceFace book={book} side={leaf === 1 ? 'left' : 'right'}/>;
  else if (leaf < structure.tocStart) content = <JourneyMapFace book={book} leaf={leaf} onJump={index=>jump(structure.bodyStart+index*2)}/>;
  else if (leaf < structure.bodyStart) content = <ContentsFace book={book} structure={structure} leaf={leaf - structure.tocStart} onJump={index => jump(structure.bodyStart + index * 2)}/>;
  else {
    const index = Math.floor((leaf - structure.bodyStart) / 2);
    content = <StoryLeaf book={book} spread={book.pages[index]} index={index} side={leaf % 2 ? 'left' : 'right'} printedPage={leaf} onMedia={onMedia}/>;
  }
  const label = leaf === 0 ? '封面' : leaf === structure.backIndex ? '封底' : '第 ' + leaf + ' 頁／共 ' + structure.totalPages + ' 頁';
  return <main className="mobile-book-reader">
    <div className="mobile-leaf-stage" ref={stage} onPointerDown={pointerDown} onPointerUp={pointerUp} onPointerCancel={() => { swipe.current = null; }}
      onClickCapture={event => { if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; } }}>
      <div key={leaf} className={'mobile-book-page physical-sheet ' + (leaf === 0 || leaf === structure.backIndex ? 'cover-sheet' : 'paper-sheet')} style={{ width: size.width, height: size.height }}>
        {content}
      </div>
    </div>
    <footer className="mobile-reader-controls">
      <nav className="mobile-reader-shortcuts" aria-label="手機快速跳頁">
        <button disabled={blocked || leaf === 0} onClick={() => jump(0)}>封面</button>
        <button disabled={blocked} onClick={() => setContents(true)}>目錄</button>
        <button disabled={blocked || !book.pages.length || leaf === structure.bodyStart} onClick={() => jump(structure.bodyStart)}>首頁</button>
        <button disabled={blocked || leaf === structure.totalPages} onClick={() => jump(structure.totalPages)}>最後一頁</button>
      </nav>
      <div className="mobile-page-navigation">
        <button disabled={blocked || leaf === 0} onClick={() => jump(leaf - 1)}>← 上一頁</button>
        <span aria-live="polite">{label}</span>
        <button disabled={blocked || leaf === structure.backIndex} onClick={() => jump(leaf + 1)}>下一頁 →</button>
      </div>
      <p>左右滑動翻頁 · 點照片放大</p>
    </footer>
    {contents && <div className="mobile-contents-backdrop" onClick={event => { if (event.target === event.currentTarget) setContents(false); }}>
      <section className="mobile-contents" role="dialog" aria-modal="true" aria-label="旅行書目錄" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setContents(false); } }}>
        <header><h2>目錄</h2><button autoFocus onClick={() => setContents(false)}>關閉目錄</button></header>
        <nav aria-label="章節"><button onClick={() => jump(0)}>封面</button><button onClick={() => jump(1)}>序／旅程導讀 <span>1</span></button>{structure.mapLeaves>0&&<button onClick={()=>jump(3)}>旅程地圖 <span>3</span></button>}<button onClick={() => jump(structure.tocStart)}>書內目錄 <span>{structure.tocStart}</span></button>
          {structure.chapters.map(chapter => <button key={chapter.id} onClick={() => jump(chapter.page)}><span>{chapter.title}</span><b>{chapter.page}</b></button>)}
        </nav>
      </section>
    </div>}
  </main>;
}
