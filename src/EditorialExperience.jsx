import React,{useState} from 'react';
import { ArrowCounterClockwise } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise';
import { Cube } from '@phosphor-icons/react/dist/csr/Cube';
import { ImageSquare } from '@phosphor-icons/react/dist/csr/ImageSquare';
import {api} from './api';
import './editorial.css';

export function DimensionalPhoto({item,original=false}){
 const [angle,setAngle]=useState({x:0,y:0}),mode=item.effectMode||'none',effect=!original&&mode!=='none';
 return <div className={'dimensional-scene mode-'+(effect?mode:'none')} onPointerMove={e=>{if(!effect||e.pointerType==='touch')return;const r=e.currentTarget.getBoundingClientRect();setAngle({x:-(e.clientY-r.top-r.height/2)/r.height*9,y:(e.clientX-r.left-r.width/2)/r.width*11});}} onPointerLeave={()=>setAngle({x:0,y:0})}>
 <div className="dimensional-card" style={{'--tilt-x':angle.x+'deg','--tilt-y':angle.y+'deg'}}><img src={api.media(item.id,effect&&item.effectAvailable&&mode!=='lift'?'effect':original?'original':'preview')} alt={item.caption||item.name}/></div>
 {effect&&<span className="dimensional-hint"><Cube size={16}/>移動滑鼠，觀看立體視角</span>}
 </div>;
}

export function EditorialLeaf({book,spread,index,side,printedPage,layout,items,onMedia,onNote,Tile}){
 const main=items.find(p=>p.role==='hero')||items.find(p=>p.highlight)||items[0],details=items.filter(p=>p.id!==main?.id),notes=spread.noteMode==='show'||(spread.noteMode!=='hide'&&!!spread.note?.trim()),chapter=spread.chapterTitle||spread.title||book.title;
 const caption=p=>p?.caption||'';
 const figure=(p,i=0)=>p&&<figure key={p.id}><Tile item={p} slot={i} onMedia={onMedia}/>{caption(p)&&<figcaption>{caption(p)}</figcaption>}</figure>;
 const writing=<div className="editorial-writing">{spread.note?<div className="editorial-copy">{spread.note.split('\n').map((t,i)=><p key={i}>{t||'\u00a0'}</p>)}</div>:<button className="write-invitation" onClick={onNote}>寫下這段旅行故事</button>}</div>;
 return <div className={'editorial-leaf editorial-'+layout+' editorial-'+side+(!notes?' no-copy':'')}>
 {layout==='chapter'?side==='left'?<div className="chapter-photo">{figure(main)}</div>:<div className="chapter-opening"><span className="editorial-kicker">A NEW CHAPTER · {String(index+1).padStart(2,'0')}</span><h2>{chapter}</h2><div className="editorial-rule"/><p className="chapter-date">{spread.date}</p>{notes&&writing}<small>{book.title}</small></div>:
 side==='left'?<><div className="editorial-kicker">{layout==='reportage'?String(index+1).padStart(2,'0')+' / ':''}{spread.date||'TRAVEL JOURNAL'}<i/></div><h2 className="editorial-title">{spread.chapterStart?chapter:spread.title||chapter}</h2><div className={'editorial-main '+(layout==='showcase'?'showcase-main':'')}>{figure(main)}</div></>:
 <>{notes&&layout==='minimal'&&<><h3 className="editorial-subtitle">{spread.noteTitle||'留在旅途裡的片刻'}</h3>{writing}</>}<div className={'editorial-details count-'+details.length}>{details.map((p,i)=>figure(p,i))}</div>{notes&&layout!=='minimal'&&<><div className="editorial-rule"/><h3 className="editorial-subtitle">{spread.noteTitle||'旅行手記'}</h3>{writing}</>}{!details.length&&!notes&&<div className="editorial-pause"><span>THE QUIET MOMENTS</span><h3>{chapter}</h3><p>{book.date}</p></div>}</>}
 <div className="editorial-folio"><span>{book.title}</span><b>{String(printedPage).padStart(2,'0')}</b></div>
 </div>;
}
