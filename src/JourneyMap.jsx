import React,{useId,useMemo} from 'react';
import {atlasModel,atlasSvg} from './map-atlas';
import {mapPageIndex} from './travel-map';
import './journey-map.css';
export function JourneyMapGraphic({points,value}){
  const id=useId();
  const map=useMemo(()=>value||{enabled:true,mode:points?.some(p=>p.cityId)?'cities':undefined,points:points||[]},[value,points]);
  const svg=useMemo(()=>map.points.length?atlasSvg(map,id):'',[map,id]);
  if(!map.points.length)return <p>搜尋並選擇城市，即可預覽完整大洲與行程地圖。</p>;
  return <div className="journey-map-graphic" dangerouslySetInnerHTML={{__html:svg}}/>;
}
export function JourneyMapFace({book,leaf,onJump}){
  const model=atlasModel(book.travelMap),points=model.points;
  return <div className="story-face journey-map-face"><div className="story-kicker"><span>THE JOURNEY, MAPPED</span><i/></div><h2>{leaf===3?'大洲與行程地圖':'旅行城市'}</h2>{leaf===3?<><p className="map-deck">{book.title} · {points.length} 個旅行城市</p><JourneyMapGraphic value={book.travelMap}/><small className="map-credit">國家、州省輪廓：Natural Earth（公有領域）<br/>城市：GeoNames · CC BY 4.0 · geonames.org</small></>:<><p className="map-deck">依城市順序 · 點城市翻到相關書頁</p><div className="journey-map-stops">{points.map((p,i)=>{const index=mapPageIndex(book,p);return <button key={p.id} disabled={!onJump||index<0} onPointerDown={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()} onClick={()=>onJump?.(index)}><b>{String(i+1).padStart(2,'0')}</b><span>{p.label}<small>{[p.country,p.region].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' › ')}{p.photoIds.length>0?' · '+p.photoIds.length+' 張照片':''}{index>=0?' · 查看照片':''}</small></span></button>;})}</div><small className="map-credit">同一城市合併一個標記；虛線箭頭表達城市順序。{model.unresolved>0&&<><br/>另有 {model.unresolved} 處尚待確認城市，原地點資料仍保留。</>}</small></>}<div className="story-folio"><span>大洲與行程地圖</span><b>{String(leaf).padStart(2,'0')}</b></div></div>;
}
