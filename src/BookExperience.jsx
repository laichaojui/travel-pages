import {JourneyMapFace} from './JourneyMap';
import React, { createContext, forwardRef, useContext, useEffect, useLayoutEffect, useImperativeHandle, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PageFlip } from 'page-flip';
import { ArrowLeft } from '@phosphor-icons/react/dist/csr/ArrowLeft';
import { ArrowRight } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { BookOpen } from '@phosphor-icons/react/dist/csr/BookOpen';
import { Plus } from '@phosphor-icons/react/dist/csr/Plus';
import { PencilSimple } from '@phosphor-icons/react/dist/csr/PencilSimple';
import { Trash } from '@phosphor-icons/react/dist/csr/Trash';
import { Images } from '@phosphor-icons/react/dist/csr/Images';
import { SquaresFour } from '@phosphor-icons/react/dist/csr/SquaresFour';
import { List } from '@phosphor-icons/react/dist/csr/List';
import { X } from '@phosphor-icons/react/dist/csr/X';
import { Play } from '@phosphor-icons/react/dist/csr/Play';
import { MusicNotes } from '@phosphor-icons/react/dist/csr/MusicNotes';
import { FilmSlate } from '@phosphor-icons/react/dist/csr/FilmSlate';
import { ShareNetwork } from '@phosphor-icons/react/dist/csr/ShareNetwork';
import { api } from './api';
import { chooseLayout,bookStructure } from './layouts';
import './book-experience.css';
import { useShelfLayout } from './ShelfLayout';
import { assignBookSlots } from './shelf-layout';
import {videoPoster} from './videoPoster';
import {EditorialLeaf} from './EditorialExperience';
import {readerSize} from './reader-size';
import {photoFrameSize} from './photo-frame';
import './photo-frame.css';
const ReaderImageQuality = createContext(false);
export const PhotoFrameEditing = createContext(false);

const kindOf = p => p?.kind || 'image';
export const mediaSummary = b => { const images = b.photos.filter(p => !p.deletedAt&&kindOf(p) === 'image').length, video = b.photos.filter(p => !p.deletedAt&&p.kind === 'video').length, audio = b.photos.filter(p => !p.deletedAt&&p.kind === 'audio').length; return [images && images + ' 張照片', video && video + ' 段影片', audio && audio + ' 段聲音'].filter(Boolean).join(' · ') || '空白旅行書'; };

export function WoodShelf({ books, trashed, isTrash, onOpen, onCreate, onRename, onShare, onTrash, onRecover, onToggleTrash, onRestore, decorations, onDecorate, onSaveLayout }) {
  const [columns, setColumns] = useState(4), ref = useRef(null), cabinet = useRef(null);
  useEffect(() => { const ro = new ResizeObserver(([e]) => setColumns(Math.max(1,Math.min(4,Math.floor((e.contentRect.width-(e.contentRect.width<760?150:240))/(e.contentRect.width<760?185:240)))))); ro.observe(ref.current); return () => ro.disconnect(); }, []);
  const placement = useShelfLayout(decorations, cabinet, onSaveLayout, books.length, columns);
  const bookSlots = assignBookSlots(isTrash ? trashed : books, isTrash ? null : placement.bookSlots);
  const items = [...bookSlots];
  if (!isTrash && !placement.editing) items.push({ id: '__new' });
  const rowCount = isTrash ? Math.max(1, Math.ceil(items.length / columns))
    : Math.max(2, Math.ceil(items.length / columns) + Number(placement.editing && items.length % columns === 0));
  const rows = Array.from({ length: rowCount }, (_, row) =>
    Array.from({ length: columns }, (_, column) => items[row * columns + column]));
  const frameFor = slot => { const configured=decorations?.frames?.find(f=>f.slot===slot),b=configured?books.find(b=>b.id===configured.bookId):books.find(b=>!b.demo)||books[0];if(configured?.assetId)return {id:'frame:'+configured.assetId};const photo=configured?b?.photos.find(p=>p.id===configured.photoId):slot===0?b?.photos.find(p=>!p.deletedAt&&kindOf(p)==='image'&&p.id===b.coverId)||b?.photos.find(p=>!p.deletedAt&&kindOf(p)==='image'):null;return photo; };
  return <main className="wood-library" ref={ref}><div className="wood-heading"><div><span className="eyebrow">THE TRAVEL LIBRARY</span><h1>{isTrash ? '暫存的旅行書' : '我的旅行書櫃'}</h1><p>{isTrash ? '每段回憶，都可以再拿回書架。' : '走過的路、看過的風景，都在這裡成為一本書。'}</p></div><div>{!isTrash && !placement.editing && <><button className="text-button" onClick={() => onDecorate(0)}><Images size={18}/>佈置書櫃</button><button className="outline" onClick={placement.begin}>移動書本與擺設</button></>}<button className="text-button" onClick={onToggleTrash}>{isTrash ? <BookOpen size={18}/> : <Trash size={18}/>}{isTrash ? '回到書櫃' : '回收區'}</button><button className="outline" onClick={onRestore}>還原旅行書</button></div></div>
    {!isTrash && placement.controls}<section ref={cabinet} {...placement.cabinetEvents} className={"wood-cabinet"+(placement.editing?" arranging-shelf":"")} aria-label="木質旅行書櫃">{rows.map((row, ri) => <div className="wood-shelf-row" key={ri} style={{ '--columns': columns }}>{!isTrash && placement.renderRow(ri, rows.length, frameFor, onDecorate)}<div className="wood-row-books">{row.map((b, column) => {
      const index = ri * columns + column;
      const target = placement.bookTarget(b, index, bookSlots);
      if (!b) return placement.editing && !isTrash
        ? <button key={index} className="empty-book-slot" data-book-slot={index} onClick={target.onClick} aria-label={'移到第 ' + (ri + 1) + ' 層第 ' + (column + 1) + ' 格'}>空書位</button>
        : <div key={index}/>;
      return b.id === '__new' ? <button className="blank-volume" key={b.id} onClick={onCreate}><Plus size={32} weight="thin"/><strong>新增旅行書</strong><span>選一個旅行資料夾<br/>收藏照片、影片與聲音</span></button> : <article className={"wood-volume"+(target.className||"")} key={b.id} data-book-slot={index}>{!isTrash && <span className="shelf-book-light" aria-hidden="true"/>}<button className="volume-cover" onPointerDown={target.onPointerDown} onPointerUp={target.onPointerUp} onLostPointerCapture={target.onLostPointerCapture} onClick={placement.editing ? target.onClick : () => !isTrash && onOpen(b.id)} disabled={isTrash} aria-label={(placement.editing ? "移動旅行書：" : "打開旅行書：") + b.title}><CoverDesign book={b} mini/></button><div className="volume-tools" inert={placement.editing || undefined}><span>{bookStructure(b).totalPages} 頁{b.demo ? ' · 示範書' : ''}</span>{isTrash ? <button onClick={() => onRecover(b.id)}>取回</button> : <><button aria-label={'更改書名：' + b.title} onClick={() => onRename(b.id)}><PencilSimple size={14}/>更改書名</button><button aria-label={'分享旅行書：' + b.title} onClick={() => onShare(b.id)}><ShareNetwork size={14}/>分享</button><button aria-label={'移至回收區：' + b.title} onClick={() => onTrash(b)}><Trash size={14}/></button></>}</div></article>})}</div>{isTrash && !trashed.length && <p className="empty-shelf-text">回收區目前沒有旅行書。</p>}</div>)}</section><p className="shelf-bottom-note">一本書，一段旅程。點書封翻開；書名、封面與內容都能再次編輯。</p></main>;
}

function MediaTile({ item, slot, onMedia }) {
  const [poster,setPoster]=useState('');
  const originalQuality = useContext(ReaderImageQuality);
  const editing=useContext(PhotoFrameEditing),tile=useRef(null);
  const [box,setBox]=useState({width:0,height:0}),[natural,setNatural]=useState({width:0,height:0});
  const [photoBounds,setPhotoBounds]=useState(null);
  const adaptive=item?.fit==='adaptive'&&kindOf(item)==='image';
  useEffect(()=>{
    if(!adaptive||!tile.current)return;
    const observer=new ResizeObserver(([entry])=>setBox({width:entry.contentRect.width,height:entry.contentRect.height}));
    observer.observe(tile.current);return()=>observer.disconnect();
  },[adaptive,item?.id]);
  useLayoutEffect(()=>{
    const node=tile.current,image=node?.querySelector('img');
    if(!image||window.travelPrint)return;
    const measure=()=>{
      if(!image.naturalWidth||!image.offsetWidth||!image.offsetHeight)return;
      const style=getComputedStyle(image);
      let rect={left:image.offsetLeft,top:image.offsetTop,width:image.offsetWidth,height:image.offsetHeight};
      if(!adaptive&&['contain','scale-down'].includes(style.objectFit)){
        const fitted=photoFrameSize({width:image.clientWidth,height:image.clientHeight},{width:image.naturalWidth,height:image.naturalHeight});
        if(fitted){
          if(style.objectFit==='scale-down'){const scale=Math.min(1,fitted.width/image.naturalWidth);fitted.width=image.naturalWidth*scale;fitted.height=image.naturalHeight*scale;}
          const position=style.objectPosition.split(' '),fraction=value=>value?.endsWith('%')?parseFloat(value)/100:.5;
          rect={left:image.offsetLeft+image.clientLeft+(image.clientWidth-fitted.width)*fraction(position[0]),top:image.offsetTop+image.clientTop+(image.clientHeight-fitted.height)*fraction(position[1]||position[0]),...fitted};
        }
      }
      setPhotoBounds(old=>old&&Object.keys(rect).every(key=>Math.abs(old[key]-rect[key])<.25)?old:rect);
    };
    const observer=new ResizeObserver(measure);observer.observe(node);observer.observe(image);image.addEventListener('load',measure);measure();
    return()=>{observer.disconnect();image.removeEventListener('load',measure);};
  },[adaptive,item?.id,item?.fit,box.width,box.height,natural.width,natural.height]);
  useEffect(()=>{const ready=event=>{if(event.detail?.id===item?.id)setPoster(event.detail.url);};window.addEventListener('travel-poster-ready',ready);return()=>window.removeEventListener('travel-poster-ready',ready);},[item?.id]);
  useEffect(()=>{let live=true;if(!window.travelPrint&&item?.kind==='video'&&!item.offline)videoPoster(item).then(url=>{if(live)setPoster(url);}).catch(()=>{});return()=>{live=false;};},[item?.id,item?.posterReady]);
  if (!item) return null;
  const kind = kindOf(item);
  const size=adaptive?photoFrameSize(box,natural.width?natural:{width:item.displayWidth||item.width,height:item.displayHeight||item.height}):null;
  const open=(event,options)=>{event.stopPropagation();onMedia(item.id,options);};
  return <div ref={tile} className={'story-photo slot-' + slot + ' kind-' + kind+' fit-'+(item.fit||'cover')+' effect-'+(item.effectMode||'none')} onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()} onClick={() => onMedia(item.id)} style={{ '--photo-x': (item.focusX ?? 50) + '%', '--photo-y': (item.focusY ?? 50) + '%' }}><img src={item.effectAvailable&&['popout','scene'].includes(item.effectMode)?api.media(item.id,'effect'):poster||api.media(item.id,originalQuality&&kind==='image'&&!item.offline?'original':'preview')} alt={item.caption || item.name} loading="lazy" draggable={false} onLoad={e=>setNatural({width:e.currentTarget.naturalWidth,height:e.currentTarget.naturalHeight})} style={size?{width:size.width,height:size.height}:undefined}/>{item.highlight&&kind==='image'&&<span className="photo-effect-badge">{item.effectMode&&item.effectMode!=='none'?'立體精選':'精選'}</span>}{kind !== 'image' && <span className="media-play">{kind === 'video' ? <Play size={30} weight="fill"/> : <MusicNotes size={32}/>}<small>{window.travelPrint ? (kind === 'video' ? '影片靜態預覽' : '聲音靜態預覽') : kind === 'video' ? '點選播放影片' : '聽一段旅行的聲音'}</small></span>}{item.offline && <span className="media-offline">原檔離線</span>}{item.caption && <span className="tile-caption">{item.caption}</span>}{!window.travelPrint&&<><button className="photo-open" aria-label={'檢視'+(kind==='image'?'照片':kind==='video'?'影片':'聲音')+'：'+item.name} onClick={event=>open(event)}/>{kind==='image'&&<div className="photo-frame-tools" style={photoBounds?{top:photoBounds.top+6,left:photoBounds.left+6,right:'auto',width:Math.max(0,photoBounds.width-12)}:undefined}>{editing&&<button className="photo-frame-fit" aria-label={(adaptive?'填滿相框：':'適配比例：')+item.name} onClick={event=>open(event,{fit:adaptive?'cover':'adaptive'})}>{adaptive?'填滿相框':'適配比例'}</button>}<button className="photo-enlarge" aria-label={'放大完整照片：'+item.name} onClick={event=>open(event,{original:true})}>放大</button></div>}</>}</div>;
}

export function StoryLeaf({ book, spread, index, side, onMedia, onNote, printedPage }) {
  const layout = chooseLayout(spread, book.photos, index), items = spread.photoIds.map(id => book.photos.find(p => p.id === id)).filter(p=>p&&!p.deletedAt);
  if(['minimal','reportage','showcase','chapter'].includes(layout))return <EditorialLeaf book={book} spread={spread} index={index} side={side} printedPage={printedPage} layout={layout} items={items} onMedia={onMedia} onNote={onNote} Tile={MediaTile}/>;
  const showNote=spread.noteMode==='show'||(spread.noteMode!=='hide'&&!!spread.note?.trim());
  let left, right;
  if (layout === 'duo') { left = items.filter((p, i) => i % 2 === 0); right = items.filter((p, i) => i % 2 === 1); }
  else if (layout === 'grid') { left = items.slice(0, Math.ceil(items.length / 2)); right = items.slice(Math.ceil(items.length / 2)); }
  else if (layout === 'editorial') { left = items.slice(0, 1); right = items.slice(1); }
  else if (layout === 'postcard') { left = items.slice(0, 2); right = items.slice(2); }
  else if (layout === 'portrait') { left = items.slice(0, items.length > 2 ? 2 : 1); right = items.slice(left.length); }
  else if (layout === 'hero' || layout === 'cinema') { left = items.slice(0, 1); right = items.slice(1); }
  else { left = items.slice(0, 3); right = items.slice(3); }
  if(!showNote&&items.length>1&&(!right.length||layout==='journal')){left=items.slice(0,Math.ceil(items.length/2));right=items.slice(left.length);}
  const selected = side === 'left' ? left : right, landscapePair=selected.length===2&&selected.every(p=>(p.displayWidth||p.width)>(p.displayHeight||p.height)*1.1), chapter = String(index + 1).padStart(2, '0');
  return <div className={'story-face face-' + side + ' design-' + layout + (!showNote?' photo-only':'')+(landscapePair?' landscape-pair':'')} data-layout={layout}>
    {side === 'left' && <><div className="story-kicker"><span>{spread.date || 'CHAPTER ' + chapter}</span><i/></div><h2 className="story-title">{(spread.chapterStart&&spread.chapterTitle)||spread.title||'旅行的片刻'}</h2></>}
    <div className={'story-pictures count-' + selected.length}>{selected.map((p, i) => <MediaTile item={p} slot={i} key={p.id} onMedia={onMedia}/>)}{!selected.length && side === 'left' && <div className="quiet-moment"><BookOpen size={45} weight="thin"/><span>為這一頁，留一段故事。</span></div>}</div>
    {side === 'right' && showNote && <div className="story-writing"><span className="writing-kicker">NOTES FROM THE JOURNEY</span><h3>{spread.note ? '留在這一頁的心情' : '把這一刻，留給以後'}</h3>{spread.note ? <div className="story-note">{spread.note.split('\n').map((t, i) => <p key={i}>{t || '\u00a0'}</p>)}</div> : onNote && <button className="write-invitation" onMouseDown={e => e.stopPropagation()} onClick={onNote}><PencilSimple size={20} weight="thin"/>寫下這一頁的旅行心得</button>}{selected.length === 0 && <div className="quote-ornament"><span>{book.title}</span><small>{book.date}</small></div>}</div>}
    <div className="story-folio"><span>{side === 'left' ? book.title : spread.date}</span><b>{String(printedPage).padStart(2,'0')}</b></div>
  </div>;
}

export function PrefaceFace({book,side,onEdit}) {
  const originalQuality = useContext(ReaderImageQuality);
  return <div className={'story-face preface-face face-'+side}>{side==='left'?<><div className="story-kicker"><span>BEFORE THE JOURNEY</span><i/></div><h2 className="preface-title">序</h2><h3 className="preface-book-title">{book.title}</h3>{book.coverId&&<img className="preface-photo" src={api.media(book.coverId,originalQuality&&kindOf(book.photos.find(p=>p.id===book.coverId))==='image'?'original':'preview')} alt="旅行的開場照片"/>}<p className="preface-date">{book.date}</p><p className="preface-author">{book.author||'我的旅行紀錄'}</p></>:<><span className="writing-kicker">A FEW WORDS BEFORE WE BEGIN</span><h2 className="preface-heading">寫在旅程之前</h2>{book.preface?<div className="story-note preface-copy">{book.preface.split('\n').map((t,i)=><p key={i}>{t||'\u00a0'}</p>)}</div>:<div className="preface-placeholder"><p>這次旅行，你期待什麼？</p><p>想看見的風景、想留住的心情，<br/>或想對自己與讀者說的話，<br/>都可以寫在這裡。</p></div>}{onEdit&&<button className="preface-edit" onMouseDown={e=>e.stopPropagation()} onClick={onEdit}><PencilSimple size={17}/>編輯序／旅程導讀</button>}</>}<div className="story-folio"><span>{side==='left'?'序 · 旅程導讀':book.title}</span><b>{side==='left'?'01':'02'}</b></div></div>;
}
export function ContentsFace({book,structure,leaf,onJump}) {
 const perPage=Math.max(1,Math.ceil(structure.chapters.length/structure.tocLeaves)),entries=structure.chapters.slice(leaf*perPage,(leaf+1)*perPage);
 return <div className="story-face contents-face"><div className="story-kicker"><span>CONTENTS</span><i/></div><h2>目錄{leaf>0&&<small> · 續</small>}</h2><p className="toc-intro">{book.title} · 點章節直接翻到該頁</p><div className="printed-toc">{entries.map((c,i)=><button key={c.id} onMouseDown={e=>e.stopPropagation()} onClick={()=>onJump(c.index)}><span className="toc-chapter-number">{String(leaf*perPage+i+1).padStart(2,'0')}</span><span className="toc-title">{c.title}</span><i/><b>{c.page}</b></button>)}</div>{!entries.length&&<div className="toc-closing"><BookOpen size={42} weight="thin"/><p>每一頁，都是再走一次。</p><small>{mediaSummary(book)}</small></div>}<div className="story-folio"><span>目錄</span><b>{String(leaf+structure.tocStart).padStart(2,'0')}</b></div></div>;
}

function CoverDesign({book,mini=false}) {
 const originalQuality = useContext(ReaderImageQuality);
 const Title=mini?'h2':'h1',photo=book.photos.find(p=>p.id===book.coverId),length=Array.from(book.title||'').length;
 return <div className={'cover-design'+(mini?' cover-mini':'')} style={{'--cover-title-size':(length>24?4.6:length>14?5.6:7.3)+'cqw'}}>
  <span className="cover-edition">TRAVEL PAGES <span>旅途珍藏</span></span>
  <div className="cover-photograph">{book.coverId?<img src={api.media(book.coverId,!mini&&originalQuality&&kindOf(photo)==='image'?'original':'preview')} alt={mini?'':book.title+'封面'} draggable={false} loading={mini?'lazy':'eager'} style={{objectPosition:(photo?.focusX??50)+'% '+(photo?.focusY??50)+'%'}}/>:<BookOpen size={mini?36:72} weight="thin"/>}</div>
  <div className="cover-title-block"><span className="cover-subtitle">{book.subtitle||'TRAVEL JOURNAL'}</span><Title title={book.title}>{book.title}</Title><p className="cover-date">{book.date||'值得珍藏的旅行時光'}</p></div>
  <span className="cover-author">{book.author||'我的旅行紀錄'}</span>
 </div>;
}
export function CoverFace({ book, back, onOpen }) {
 return <div className={'hard-cover-face '+(back?'back-cover-face':'premium-front-cover')}>{back?<><BookOpen size={48} weight="thin"/><h2>旅程會結束，<br/>回憶一直都在。</h2><p>{book.title}</p><small>TRAVEL PAGES</small></>:<><CoverDesign book={book}/><button className="cover-open-affordance" aria-label="翻開旅行書" onMouseDown={e=>e.stopPropagation()} onClick={onOpen}><ArrowRight size={17}/></button></>}</div>;
}

export const BookReader = forwardRef(function BookReader(props, ref) {
  const { book, view, pageIndex, initialLeaf, animation, blocked, reading, onSpread, onShelf, shelfLabel = '回到木質書櫃', onRename, onNote, onPhotos, onLayout, onMedia, onAddPage, onPreface, onChapters } = props;
  const structure=bookStructure(book);
  const startLeaf = Number.isInteger(initialLeaf) ? Math.max(0, Math.min(initialLeaf, structure.backIndex)) : view === 'cover' ? 0 : pageIndex * 2 + structure.bodyStart;
  const mount = useRef(null), engine = useRef(null), faces = useRef([]), latest = useRef(props); latest.current = props;
  const [hosts, setHosts] = useState([]), [size, setSize] = useState(null), [active, setActive] = useState(startLeaf), [contents, setContents] = useState(false), [flipping, setFlipping] = useState(false), [error, setError] = useState('');
  const [bookSize,setBookSize]=useState(() => { const saved=localStorage.getItem('travel-reader-size'); return ['standard','large','fit'].includes(saved)?saved:'fit'; });
  const position=useRef(startLeaf);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const next = readerSize(entry.contentRect.width, entry.contentRect.height, bookSize);
      setSize(old => old?.width === next.width && old?.height === next.height ? old : next);
    });
    observer.observe(mount.current);
    return () => observer.disconnect();
  }, [bookSize]);
  const command = (direction, jump) => { const p = latest.current, pf = engine.current; if (!pf || p.blocked || !['read','fold_corner'].includes(pf.getState())) return; try { if (jump !== undefined) pf.turnToPage(jump); else if (direction > 0) p.animation ? pf.flipNext('bottom') : pf.turnToNextPage(); else p.animation ? pf.flipPrev('bottom') : pf.turnToPrevPage(); } catch {} };
  useImperativeHandle(ref, () => ({ next: () => command(1), previous: () => command(-1), jump: i => command(0, i * 2 + bookStructure(latest.current.book).bodyStart), cover: () => command(0, 0) }));
  // The flip engine owns its DOM island; React portals own only the content within each sheet.
  // This prevents DOM reconciliation conflicts when the engine folds/moves page elements.
  useEffect(() => {
    if (!size) return;
    const el = document.createElement('div'); el.className = 'physical-book'; mount.current.appendChild(el);
    const total = structure.totalSheets, nodes = [];
    for (let i = 0; i < total; i++) { const node = document.createElement('div'); node.className = 'physical-sheet ' + (i === 0 || i === total - 1 ? 'cover-sheet' : 'paper-sheet'); node.dataset.density = i === 0 || i === total - 1 ? 'hard' : 'soft'; el.appendChild(node); nodes.push(node); }
    faces.current = nodes; setHosts(nodes);
    const pf = new PageFlip(el, { width: size.width, height: size.height, size: 'fixed', showCover: true, startPage:Math.min(position.current,total-1), drawShadow: true, maxShadowOpacity: 0.45, flippingTime: latest.current.animation ? 950 : 1, usePortrait: false, autoSize: true, showPageCorners: false, useMouseEvents: true, clickEventForward: true, disableFlipByClick: true, mobileScrollSupport: true, swipeDistance: 25 });
    engine.current = pf;
    let initializing = true;
    pf.on('flip', e => { const n=e.data,st=bookStructure(latest.current.book);position.current=n;setActive(n);if (!initializing) latest.current.onSpread(Math.max(0,Math.min(latest.current.book.pages.length-1,Math.floor((n-st.bodyStart)/2))),n===0,n>=st.backIndex,n); });
    pf.on('changeState', e => setFlipping(['flipping','user_fold'].includes(e.data)));
    try { pf.loadFromHTML(nodes); position.current = pf.getCurrentPageIndex(); setActive(position.current); setFlipping(false); } catch(e) { setError(e.message); }
    initializing = false;
    return () => { faces.current = []; engine.current = null; pf.destroy(); };
  }, [book.id, structure.totalSheets, size?.width,size?.height, animation]);
  useEffect(() => { const pf=engine.current;if(!pf||!['read','fold_corner'].includes(pf.getState()))return;if(active>0&&active<structure.bodyStart&&view==='spread'&&pageIndex===0)return;const target=view==='cover'?0:pageIndex*2+structure.bodyStart;if(pf.getCurrentPageIndex()!==target&&!(active===structure.backIndex&&pageIndex===book.pages.length-1))pf.turnToPage(target); },[view,pageIndex]);
  const preload=useRef(new Map());
  useEffect(()=>{const ids=new Set([book.coverId,...book.pages.slice(Math.max(0,pageIndex-1),pageIndex+2).flatMap(p=>p.photoIds)]);for(const id of ids){if(!preload.current.has(id)){const img=new Image();img.decoding='async';img.src=api.media(id);img.decode?.().catch(()=>{});preload.current.set(id,img);}}for(const id of preload.current.keys())if(!ids.has(id))preload.current.delete(id);return()=>{};},[book.id,pageIndex]);
  const closed=active===0,back=active===structure.backIndex,inPreface=active===1,inMap=active>=3&&active<structure.tocStart,inContents=active>=structure.tocStart&&active<structure.bodyStart;
  const pagePortals=hosts.map((node,i)=>{const spread=Math.floor((i-structure.bodyStart)/2),total=hosts.length;if(i>=structure.bodyStart&&i<total-1&&Math.abs(spread-pageIndex)>2)return null;let content;
    if(i===0)content=<CoverFace book={book} onOpen={()=>command(1)}/>;
    else if(i===total-1)content=<CoverFace book={book} back/>;
    else if(i<=2)content=<PrefaceFace book={book} side={i===1?'left':'right'} onEdit={!reading?onPreface:null}/>;
    else if(i<structure.tocStart)content=<JourneyMapFace book={book} leaf={i} onJump={index=>command(0,structure.bodyStart+index*2)}/>;
    else if(i<structure.bodyStart)content=<ContentsFace book={book} structure={structure} leaf={i-structure.tocStart} onJump={index=>command(0,structure.bodyStart+index*2)}/>;
    else content=book.pages[spread]?<StoryLeaf book={book} spread={book.pages[spread]} index={spread} printedPage={i} side={i%2?'left':'right'} onMedia={onMedia} onNote={onNote}/>:null;
    return createPortal(<ReaderImageQuality.Provider value={bookSize!=='standard'&&(i===active||i===active+1)}>{content}</ReaderImageQuality.Provider>,node,book.id+'-'+i);
  });
  const pageLabel=closed?'封面 · 共 '+structure.totalPages+' 頁':back?'封底 · 共 '+structure.totalPages+' 頁':(inPreface?'序 · ':inMap?'地圖 · ':inContents?'目錄 · ':'')+'第 '+active+'–'+Math.min(active+1,structure.totalPages)+' 頁／共 '+structure.totalPages+' 頁';
  return <main className={'book-room ' + (closed ? 'book-is-closed' : '') + (back ? 'book-is-back' : '') + (blocked ? 'book-blocked' : '')} style={{ '--sheet-width': (size?.width || 500) + 'px' }}>
    <div className="reader-topline"><button onClick={onShelf}><ArrowLeft size={17}/>{shelfLabel}</button><button className="reader-book-name" onClick={onRename}>{book.title}<PencilSimple size={15}/></button><div className="reader-tools"><label className="book-size-choice">書本大小<select aria-label="書本大小" value={bookSize} onChange={e=>{setBookSize(e.target.value);localStorage.setItem('travel-reader-size',e.target.value);}}><option value="fit">適合視窗</option><option value="standard">標準</option><option value="large">大尺寸</option></select></label><button onClick={() => setContents(v => !v)}><List size={18}/>目錄</button></div></div>
    <div className="book-display">{!closed&&<button className="book-edge-turn turn-prev" aria-label="書本左側：上一頁" disabled={blocked||flipping} onClick={()=>command(-1)}><ArrowLeft size={21}/><span>上一頁</span></button>}{!back&&<button className="book-edge-turn turn-next" aria-label="書本右側：下一頁" disabled={blocked||flipping} onClick={()=>command(1)}><ArrowRight size={21}/><span>下一頁</span></button>}<div ref={mount} className="book-mount" aria-label="可拖曳書角翻頁的旅行書"/>{error && <p className="flip-error">無法開啟翻頁效果：{error}</p>}</div>
    <footer className="book-control-strip"><nav className="reader-shortcuts" aria-label="快速跳頁"><button className="outline" disabled={blocked || flipping || active === structure.tocStart} onClick={() => command(0, structure.tocStart)}>回到目錄</button><button className="outline" disabled={blocked || flipping || !book.pages.length || active === structure.bodyStart} onClick={() => command(0, structure.bodyStart)}>首頁</button><button className="outline" disabled={blocked || flipping || !book.pages.length || active === structure.backIndex - 2} onClick={() => command(0, structure.backIndex - 2)}>最後一頁</button></nav><div className="physical-pagination"><button className="outline" disabled={closed || flipping} onClick={() => command(-1)}><ArrowLeft size={19}/>上一頁</button><span>{pageLabel}</span><button className="primary" disabled={back || flipping} onClick={() => command(1)}>{closed ? '翻開旅行書' : '下一頁'}<ArrowRight size={19}/></button></div>{!reading && !closed && !back && !inContents && !inMap && <div className="physical-editing"><button onClick={inPreface?onPreface:onNote}><PencilSimple size={17}/>{inPreface?'編輯序':'心得'}</button>{!inPreface&&<><button onClick={onPhotos}><Images size={17}/>照片與影音</button><button onClick={onLayout}><SquaresFour size={17}/>版型</button></>}</div>}<p className="flip-help">拖曳書角翻頁 · 也可使用左右方向鍵</p></footer>
    {contents && <aside className="book-contents"><header><span>旅行書目錄</span><button aria-label="關閉目錄" onClick={() => setContents(false)}><X size={20}/></button></header>{!reading&&<button onClick={()=>{setContents(false);onChapters();}}><PencilSimple size={17}/>編輯章節與標題</button>}<button onClick={() => { command(0, 0); setContents(false); }}>封面</button><button onClick={()=>{command(0,1);setContents(false);}}>序／旅程導讀 · 第 1 頁</button>{structure.mapLeaves>0&&<button onClick={()=>{command(0,3);setContents(false);}}>旅程地圖 · 第 3 頁</button>}<button onClick={()=>{command(0,structure.tocStart);setContents(false);}}>書內目錄 · 第 {structure.tocStart} 頁</button>{structure.chapters.map(c=><button key={c.id} className={'chapter-entry'+(!closed&&pageIndex===c.index?' selected':'')} onClick={()=>{command(0,structure.bodyStart+c.index*2);setContents(false);}}><span>{c.page}</span><strong>{c.title}</strong><small>{c.date}</small></button>)}{!reading && <button onClick={() => { onAddPage(); setContents(false); }}><Plus size={18}/>新增跨頁</button>}</aside>}
  {pagePortals}</main>;
});

export function MediaPlayer({ item }) {
  const [failure, setFailure] = useState('');
  const [job, setJob] = useState({ status: 'idle' });
  const [requesting, setRequesting] = useState(false);
  const kind = kindOf(item), compatible = job.status === 'complete';
  useEffect(()=>{if(!compatible||kind!=='video'||!api.savePoster)return;let active=true;videoPoster(item,true).then(url=>{if(active)window.dispatchEvent(new CustomEvent('travel-poster-ready',{detail:{id:item.id,url}}));}).catch(()=>{});return()=>{active=false;};},[item.id,compatible,kind]);
  useEffect(() => {
    if (!api.startPlayback || kind !== 'video') return;
    let disposed = false, timer;
    const poll = async () => {
      try {
        const state = await api.playbackStatus(item.id);
        if (disposed) return;
        setJob(state);
        if (state.status === 'running') timer = setTimeout(poll, 1000);
      } catch { if (!disposed) setFailure('無法讀取播放副本狀態，請重新開啟影片後再試。'); }
    };
    poll();
    return () => { disposed = true; clearTimeout(timer); };
  }, [item.id, kind, job.status]);
  const prepare = async () => {
    setRequesting(true); setFailure('');
    try { setJob(await api.startPlayback(item.id)); }
    catch (e) { setFailure(e.message.replace(/Error invoking remote method '[^']+': Error: /g, '')); }
    finally { setRequesting(false); }
  };
  const cancel = async () => {
    try { await api.cancelPlayback(item.id); }
    catch { setFailure('取消失敗，請稍後重試。'); }
  };
  const playbackError = event => {
    const code = event.currentTarget.error?.code;
    setFailure(code === 2 ? '影片讀取失敗，請確認檔案仍可存取。' :
      code === 1 ? '影片播放已中斷，請重新開啟後再試。' :
      compatible ? '播放副本無法播放，請重新開啟影片後再試。' :
      '目前無法直接播放這支影片，可能是 AVI／MOV／MKV 等容器或 HEVC／H.265 等編碼相容性問題。可製作相容播放副本後再試。');
  };
  if (item.offline && !compatible) return <div className="playback-error">原檔目前離線，請先重新連結資料夾。心得與備註仍保留。</div>;
  return <div className={'media-player ' + kind}>
    {kind === 'video' ? <video key={item.id + compatible} controls playsInline preload="metadata" poster={api.media(item.id)} src={api.media(item.id, compatible ? 'playback' : 'original')} onLoadedData={() => setFailure('')} onError={playbackError}/> :
      <><MusicNotes size={58} weight="thin"/><h3>聽一段旅行的聲音</h3><audio key={item.id} controls preload="metadata" src={api.media(item.id, 'original')} onError={() => setFailure('聲音檔無法播放，請確認檔案可讀取與編碼受支援。')}/></>}
    {failure && <p role="alert" className="playback-error">{failure}</p>}
    {kind === 'video' && api.startPlayback && <div className="compatible-playback">
      {compatible ? <p role="status">正在使用 H.264 相容播放副本</p> : job.status === 'running' ?
        <><p role="status">正在本機製作…已處理 {job.seconds || 0} 秒影片</p><button className="outline" onClick={cancel}>取消製作</button></> :
        <><button className="outline" disabled={requesting} onClick={prepare}>{requesting ? '正在準備…' : '製作相容播放副本'}</button>{job.error && <p role="alert">{job.error}</p>}</>}
      <small>H.264／AAC · 長邊最多 1920 像素。製作期間可關閉影片視窗，工作會繼續。播放副本存於本機，備份還原後可重新製作。</small>
    </div>}
    <p className="playback-note">點播放後開始；關閉視窗即停止播放。</p>
  </div>;
}
