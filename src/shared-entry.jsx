import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/noto-serif-tc/400.css';
import '@fontsource/noto-serif-tc/600.css';
import './travel.css';
import { BookReader, MediaPlayer } from './BookExperience';
import { OriginalPhotoViewer } from './OriginalPhotoViewer';
import { MobileBookReader } from './MobileBookReader';
import { bookStructure } from './layouts';
import './shared-reader.css';
import { PrintBook } from './PrintBook';
import {MovieBook} from './MovieBook';

function SharedBook() {
  const book = window.sharedBook;
  const [leaf, setLeaf] = useState(0), [selected, setSelected] = useState(null);
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 900px)').matches);
  const [layout, setLayout] = useState('auto');
  const single = layout === 'single' || (layout === 'auto' && narrow);
  const structure = bookStructure(book);
  const page = Math.max(0, Math.floor((leaf - structure.bodyStart) / 2));
  const reader = useRef(null);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 900px)');
    const change = event => setNarrow(event.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    const keyDown = event => {
      if (event.key === 'Escape') setSelected(null);
      if (selected || ['INPUT','SELECT','TEXTAREA','BUTTON'].includes(event.target.tagName)) return;
      if (event.key === 'ArrowRight') { event.preventDefault(); single ? setLeaf(value => Math.min(structure.backIndex, value + 1)) : reader.current?.next(); }
      if (event.key === 'ArrowLeft') { event.preventDefault(); single ? setLeaf(value => Math.max(0, value - 1)) : reader.current?.previous(); }
    };
    document.addEventListener('keydown', keyDown);
    return () => document.removeEventListener('keydown', keyDown);
  }, [selected, single, structure.backIndex]);
  const openMedia = id => setSelected(book.photos.find(photo => photo.id === id));
  return <div className={'shared-reader' + (single ? ' single-page' : '')}>
    <header className="shared-reader-header"><strong>旅頁 · {book.title}</strong><span>朋友分享的旅行書</span><button className="shared-layout-switch" onClick={() => setLayout(single ? 'spread' : 'single')}>{single ? '切換雙頁' : '切換單頁'}</button></header>
    {single ? <MobileBookReader book={book} leaf={leaf} onLeaf={setLeaf} onMedia={openMedia} blocked={!!selected}/> :
      <BookReader ref={reader} book={book} view={leaf === 0 ? 'cover' : 'spread'} pageIndex={page} initialLeaf={leaf} animation blocked={!!selected} reading
        onSpread={(index, cover, back, currentLeaf) => setLeaf(previous => previous === currentLeaf + 1 ? previous : currentLeaf)}
        onShelf={() => reader.current?.cover()} shelfLabel="回到封面" onRename={() => {}} onMedia={openMedia}/>}
    {selected && (selected.kind === 'video' || selected.kind === 'audio' ?
      <section className="shared-media" role="dialog" aria-modal="true" aria-label={selected.name}>
        <button className="outline" autoFocus onClick={() => setSelected(null)}>關閉影片或聲音</button><h2>{selected.name}</h2>
        <MediaPlayer key={selected.id} item={selected}/>{selected.caption && <p>{selected.caption}</p>}
      </section> : <OriginalPhotoViewer key={selected.id} item={selected} closeLabel="返回旅行書" onClose={() => setSelected(null)}/>)}
  </div>;
}

createRoot(document.getElementById('root')).render(window.travelMovie ? <MovieBook/> : window.travelPrint ? <PrintBook/> : <SharedBook/>);
