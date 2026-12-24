import data from './city-data.json' with {type:'json'};
import {distance,cityPath} from './travel-map.js';
export {cityPath} from './travel-map.js';

const countryNames=new Intl.DisplayNames(['zh-Hant'],{type:'region'});
let searchIndex;
const fold=text=>String(text||'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase().replace(/[\s·›>,，。_-]+/g,'');
const countryName=code=>{try{return countryNames.of(code)||code;}catch{return code;}};
export function cityPoint(row){
  return {cityId:row[0],label:row[1],countryCode:row[2],country:countryName(row[2]),regionCode:row[3],region:data.regions[row[2]+'.'+row[3]]||'',latitude:row[4],longitude:row[5],photoIds:[],source:'manual'};
}
export function searchCities(query){
  const key=fold(query);if(key.length<1)return [];
  searchIndex||=data.cities.map(row=>({row,name:fold(row[1]),aliases:row[7].split('|').map(fold),path:fold(cityPath(cityPoint(row)))}));
  return searchIndex.map(({row,name,aliases,path})=>{
    const score=name===key||aliases.includes(key)?0:name.startsWith(key)||aliases.some(a=>a.startsWith(key))?1:aliases.some(a=>a.includes(key))?2:path.includes(key)?3:99;
    return {row,score};
  }).filter(x=>x.score<99).sort((a,b)=>a.score-b.score||b.row[6]-a.row[6]).slice(0,12).map(x=>cityPoint(x.row));
}
// City centres are suggestions, not administrative-boundary reverse geocoding.
export function nearestCity(point){
  let major,medium,local;
  for(const row of data.cities){
    if(Math.abs(point.latitude-row[4])>.5)continue;
    const d=distance(point,{latitude:row[4],longitude:row[5]});
    if(d>50000)continue;
    const candidate={row,d};
    if((row[6]>=250000||row[8]==='PPLC')&&d<=45000&&(!major||d<major.d))major=candidate;
    if(row[6]>=50000&&d<=30000&&(!medium||d<medium.d))medium=candidate;
    if(d<=20000&&(!local||d<local.d))local=candidate;
  }
  const selected=major||medium||local;
  return selected?cityPoint(selected.row):null;
}
export function mergeCities(points){
  const merged=new Map();
  for(const point of points){
    const key=point.cityId?'city:'+point.cityId:'name:'+fold([point.country,point.region,point.label].join('|'));
    if(!merged.has(key))merged.set(key,{...point,photoIds:[...new Set(point.photoIds||[])]});
    else{const previous=merged.get(key);previous.photoIds=[...new Set([...previous.photoIds,...(point.photoIds||[])])];if(!previous.pageId)previous.pageId=point.pageId;}
  }
  return [...merged.values()].map((p,i)=>({...p,id:'city-stop-'+i}));
}
export function groupCityPhotos(entries){
  const points=[];let unmatched=0;
  for(const entry of entries){const city=nearestCity(entry);if(!city){unmatched++;continue;}points.push({...city,source:'gps',photoIds:[entry.id]});}
  return {points:mergeCities(points),unmatched};
}
export function cityOverview(value){
  const points=(value?.points||[]).map(point=>{
    if(value.mode==='cities')return {...point};
    const city=nearestCity(point);
    return city?{...point,...city,photoIds:point.photoIds||[],pageId:point.pageId,source:point.source}:{...point,needsCity:true};
  });
  return {enabled:value?.enabled??true,mode:'cities',points:mergeCities(points)};
}
