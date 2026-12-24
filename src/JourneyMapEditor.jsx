import React,{useEffect,useMemo,useRef,useState} from 'react';
import {api} from './api';
import {cleanMap} from './travel-map';
import {cityOverview,cityPath,mergeCities,searchCities} from './city-map';
import {JourneyMapGraphic} from './JourneyMap';

export function JourneyMapEditor({book,onApply,onClose}){
  const [map,setMap]=useState(()=>cityOverview(structuredClone(book.travelMap))),[busy,setBusy]=useState(false);
  const [progress,setProgress]=useState(null),[message,setMessage]=useState(''),[error,setError]=useState('');
  const [query,setQuery]=useState(''),[replacing,setReplacing]=useState(null),searchInput=useRef(null);
  const results=useMemo(()=>searchCities(query),[query]);
  useEffect(()=>{if(!busy||!api.mapStatus)return;const timer=setInterval(()=>api.mapStatus(book.id).then(setProgress).catch(()=>{}),400);return()=>clearInterval(timer);},[busy,book.id]);
  const update=(i,patch)=>setMap(m=>({...m,points:m.points.map((p,n)=>n===i?{...p,...patch}:p)}));
  const scan=async()=>{
    setBusy(true);setError('');setMessage('');
    try{
      const result=await api.scanMap(book.id);setMap(cityOverview(result.travelMap));setReplacing(null);setQuery('');
      setMessage(`預覽 ${result.travelMap?.points.length||0} 個城市。${result.missing} 張沒有定位，${result.failed} 張無法讀取。`+(result.unmatched?`${result.unmatched} 張未找到附近城市，可手動加入城市並連到書頁。`:'')+(result.omitted?`超過 48 個城市，另有 ${result.omitted} 個未列入。`:''));
    }catch(e){setError(e.message);}finally{setBusy(false);}
  };
  const choose=city=>{
    setMap(m=>{const points=[...m.points];if(replacing!==null){const old=points[replacing];points[replacing]={...city,photoIds:old.photoIds||[],pageId:old.pageId};}else points.push({...city});return {...m,enabled:true,points:mergeCities(points)};});
    setMessage(`已加入或合併「${cityPath(city)}」到預覽，書本尚未變更。`);setReplacing(null);setQuery('');setError('');
  };
  const valid=useMemo(()=>cleanMap({...map,points:mergeCities(map.points)},book.photos,book.pages),[map,book.photos,book.pages]);
  const apply=()=>{if(map.points.some(p=>p.needsCity||!p.label?.trim())){setError('請先替待確認項目選擇城市，並填寫城市名稱。');return;}if(valid.points.length!==mergeCities(map.points).length){setError('有城市定位尚未完成，請重新選擇該城市。');return;}onApply(valid);};
  const reorder=(index,delta)=>setMap(m=>{const points=[...m.points];[points[index],points[index+delta]]=[points[index+delta],points[index]];return {...m,points};});
  return <div className="city-map-editor">
    <p>同一城市只留一個標記，顯示「國家 › 州／省 › 城市」。地圖放在序之後，占兩頁：上方從大洲看國家，再從國家全圖看造訪地區，下方放大州、省或都道府縣與城市行程。</p>
    <p className="info-note">這裡是預覽，按「套用到這本書」才更新地圖；原有照片、排版、心得與序保留。定位會對照附近主要城市，可能需要修正；不會上傳照片。</p>
    {api.scanMap&&<div className="map-editor-tools"><button className="outline" disabled={busy} onClick={scan}>從照片整理城市</button></div>}
    {busy&&<p role="status">讀取照片定位 {progress?.done||0}／{progress?.total||'…'} <button onClick={()=>api.cancelMap(book.id)}>取消讀取</button></p>}
    {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
    <section className="city-search" aria-label="搜尋城市"><label>{replacing===null?'新增城市':'更換第 '+(replacing+1)+' 個城市'}<input ref={searchInput} type="search" value={query} disabled={busy} placeholder="搜尋城市或地區，例如：洛杉磯、加州、Athens" onChange={e=>setQuery(e.target.value)}/></label>
      {replacing!==null&&<button className="text-button" disabled={busy} onClick={()=>{setReplacing(null);setQuery('');}}>取消更換</button>}
      {query.trim()&&<div className="city-search-results">{results.length?results.map(city=><button key={city.cityId} disabled={busy||(replacing===null&&map.points.length>=48)} onClick={()=>choose(city)}>{cityPath(city)}<small>選擇此城市</small></button>):<p>未找到城市，請試試英文名稱或鄰近主要城市。選擇後可編輯顯示名稱。</p>}</div>}
    </section>
    <label className="inline-check"><input type="checkbox" checked={map.enabled} disabled={busy} onChange={e=>setMap(m=>({...m,enabled:e.target.checked}))}/>在書內顯示城市總覽地圖</label>
    <div className="map-editor-preview"><JourneyMapGraphic points={valid.points}/></div>
    <div className="map-editor-list">{map.points.map((p,i)=><div className="map-stop-editor" key={p.id||p.cityId}>
      <strong>{i+1}. {p.needsCity?'待確認城市':cityPath(p)}</strong>
      <details className="city-stop-details"><summary>編輯名稱、國家地區與相關書頁</summary><label>城市顯示名稱<input maxLength={160} value={p.label} disabled={busy} onChange={e=>update(i,{label:e.target.value})}/></label>
      <div className="form-row"><label>國家<input maxLength={120} value={p.country||''} disabled={busy} onChange={e=>update(i,{country:e.target.value})}/></label><label>州／省／地區<input maxLength={120} value={p.region||''} disabled={busy} onChange={e=>update(i,{region:e.target.value})}/></label></div>
      <label>點城市時翻到<select value={p.pageId||''} disabled={busy} onChange={e=>update(i,{pageId:e.target.value,photoIds:[...new Set([...(p.photoIds||[]),...(book.pages.find(page=>page.id===e.target.value)?.photoIds||[])])]})}><option value="">自動連到相關書頁</option>{book.pages.map((page,index)=><option key={page.id} value={page.id}>跨頁 {index+1} · {page.chapterTitle||page.title||page.date}</option>)}</select></label></details>
      <div className="map-editor-tools"><button disabled={busy} onClick={()=>{setReplacing(i);setQuery(p.label);searchInput.current?.focus();searchInput.current?.scrollIntoView?.({block:'center',behavior:'smooth'});}}>更換城市</button><button disabled={busy||i===0} onClick={()=>reorder(i,-1)}>上移</button><button disabled={busy||i===map.points.length-1} onClick={()=>reorder(i,1)}>下移</button><button disabled={busy} onClick={()=>{setReplacing(null);setMap(m=>({...m,points:m.points.filter((_,n)=>n!==i)}));}}>移除城市</button></div>
    </div>)}</div>
    <p className="field-hint">修改名稱只改文字；改定位請用「更換城市」。連線表示城市順序，不是行車路線。城市資料：<a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>（CC BY 4.0），本機搜尋，無須帳號。</p>
    <footer><button className="text-button" disabled={busy} onClick={onClose}>取消，不變更書本</button><button className="primary" disabled={busy||(map.enabled&&!map.points.length)} onClick={apply}>套用到這本書</button></footer>
  </div>;
}
