// Confirmed coordinates only. No photo recognition or network requests.
export function cleanMap(value, photos=[], pages=[], photoMap, pageMap) {
  if (!value || !Array.isArray(value.points)) return undefined;
  const active=new Set(photos.filter(p=>!p.deletedAt).map(p=>p.id));
  let points=value.points.slice(0,48).filter(p=>p && typeof p.latitude==='number' && typeof p.longitude==='number' && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && Math.abs(p.latitude)<=90 && Math.abs(p.longitude)<=180).map((p,i)=>{
    const photoIds=[...new Set((Array.isArray(p.photoIds)?p.photoIds:[]).map(id=>photoMap?photoMap.get(id):id).filter(id=>active.has(id)))];
    const page=(pageMap && pages.find(page=>page.id===pageMap.get(p.pageId))) || (!photoMap && pages.find(page=>page.id===p.pageId)) || pages.find(page=>photoIds.some(id=>page.photoIds.includes(id))); 
    const city=value.mode==='cities'?Object.fromEntries(['cityId','countryCode','country','regionCode','region'].map(key=>[key,String(p[key]||'').slice(0,120)])):{};
    return {id:'stop-'+i,label:String(p.label||'旅行地點 '+(i+1)).slice(0,160),latitude:p.latitude,longitude:p.longitude,photoIds,pageId:page?.id||'',source:p.source==='gps'?'gps':'manual',...city};
  });
  if(value.mode==='cities'){
    const merged=new Map();
    for(const p of points){const key=p.cityId||[p.country,p.region,p.label].join('|').normalize('NFKC').trim().toLowerCase();const previous=merged.get(key);if(previous){previous.photoIds=[...new Set([...previous.photoIds,...p.photoIds])];if(!previous.pageId)previous.pageId=p.pageId;}else merged.set(key,p);}
    points=[...merged.values()];
  }
  return {enabled:!!value.enabled&&points.length>0,points,...(value.mode==='cities'?{mode:'cities'}:{})};
}
export const mapEnabled=book=>!!book.travelMap?.enabled&&!!book.travelMap?.points?.length;
export function distance(a,b){const r=Math.PI/180,dlat=(b.latitude-a.latitude)*r,dlon=(b.longitude-a.longitude)*r,x=Math.sin(dlat/2)**2+Math.cos(a.latitude*r)*Math.cos(b.latitude*r)*Math.sin(dlon/2)**2;return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(Math.max(0,1-x)));}
export function groupLocations(entries){
  const points=[];
  for(const e of entries){let point=points.find(p=>distance(p,e)<250);if(!point){point={id:'stop-'+points.length,label:'地點 '+(points.length+1),latitude:e.latitude,longitude:e.longitude,source:'gps',photoIds:[]};points.push(point);}point.photoIds.push(e.id);}
  return points;
}
// Equirectangular local projection, centred on the route to handle the date line.
export function mapGeometry(points,width=600,height=660){
  const anchor=points[0]?.longitude||0,wrap=x=>((x-anchor+540)%360)-180;
  const lat=points.reduce((s,p)=>s+p.latitude,0)/(points.length||1),factor=Math.max(.15,Math.cos(lat*Math.PI/180));
  const raw=points.map(p=>[wrap(p.longitude)*factor,-p.latitude]);
  const xs=raw.map(p=>p[0]),ys=raw.map(p=>p[1]);
  const cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
  const scale=Math.min((width-100)/Math.max(.08,Math.max(...xs)-Math.min(...xs)),(height-100)/Math.max(.08,Math.max(...ys)-Math.min(...ys)));
  const project=coord=>[(wrap(coord[0])*factor-cx)*scale+width/2,(-coord[1]-cy)*scale+height/2];
  return {project,positions:points.map(p=>project([p.longitude,p.latitude])),anchor,factor,cx,cy,scale};
}

export const cityPath=point=>[point.country,point.region,point.label].filter((name,index,all)=>name&&all.indexOf(name)===index).join(' › ');
export function mapPageIndex(book,point){
  const selected=book.pages.findIndex(page=>page.id===point.pageId);
  return selected>=0?selected:book.pages.findIndex(page=>(point.photoIds||[]).some(id=>page.photoIds.includes(id)));
}
export function mapRoute(positions){
  return positions.slice(1).map((end,i)=>{
    const start=positions[i],dx=end[0]-start[0],dy=end[1]-start[1],length=Math.hypot(dx,dy);
    if(length<45)return {d:`M${start[0]},${start[1]-20}Q${(start[0]+end[0])/2},${Math.min(start[1],end[1])-70} ${end[0]},${end[1]-24}`};
    return {d:`M${start[0]+dx/length*20},${start[1]+dy/length*20}L${end[0]-dx/length*24},${end[1]-dy/length*24}`};
  }).filter(Boolean);
}
