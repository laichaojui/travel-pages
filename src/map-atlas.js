import countries from './map-countries.json' with {type:'json'};
import regions from './map-regions.json' with {type:'json'};
import {geoAlbersUsa,geoMercator,geoNaturalEarth1,geoAzimuthalEqualArea,geoPath,geoCentroid,geoContains,geoBounds} from 'd3-geo';
import {nearestCity,mergeCities} from './city-map.js';
import {cityPath,mapRoute} from './travel-map.js';

const byCountry=new Map(countries.features.map(f=>[f.properties.cc,f]));
const regionIndex=new Map();
for(const f of regions.features){const cc=f.properties.cc;if(!regionIndex.has(cc))regionIndex.set(cc,[]);regionIndex.get(cc).push(f);}
const cache=new WeakMap(),boundsCache=new WeakMap(),recentModels=new Map();
const collection=features=>({type:'FeatureCollection',features});
const escape=value=>String(value||'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const countryNames=new Intl.DisplayNames(['zh-Hant'],{type:'region'});
function countryName(feature){try{return countryNames.of(feature.properties.cc)||feature.properties.localName;}catch{return feature.properties.localName;}}
function contains(feature,point){
  let bounds=boundsCache.get(feature);if(!bounds){bounds=geoBounds(feature);boundsCache.set(feature,bounds);}
  const [[west,south],[east,north]]=bounds,lat=point.latitude,lon=point.longitude;
  return lat>=south&&lat<=north&&(west<=east?lon>=west&&lon<=east:lon>=west||lon<=east)&&geoContains(feature,[lon,lat]);
}
function regionFor(country,point){
  const list=regionIndex.get(country.properties.cc)||[],code=point.regionCode;
  const containing=list.find(f=>contains(f,point));if(containing)return containing;
  if(!code)return undefined;
  // GeoNames uses FIPS admin codes in most countries, not ISO subdivision codes.
  // For example Osaka is GeoNames 32 / FIPS JA32, but its ISO code is JP-27.
  const iso=list.find(f=>f.properties.code===country.properties.cc+'-'+code);
  const fips=list.find(f=>f.properties.fips.slice(2)===code);
  return ['US','CH','BE','ME'].includes(country.properties.cc)?iso||fips:fips||iso;
}
function projection(features,extent,usa=false){
  const object=collection(features);
  const center=geoCentroid(object);
  const p=usa?geoAlbersUsa():geoMercator().rotate([-center[0],0]);
  p.fitExtent(extent,object);if(!usa)p.clipExtent(extent);return p;
}

const continentSpecs={
  America:{label:'美洲',box:[-190,-60,-20,85],labels:[['北美洲',-110,58],['南美洲',-60,-15]]},
  Europe:{label:'歐洲',box:[-28,32,65,83],labels:[['歐洲',18,57]]},
  Asia:{label:'亞洲',box:[25,-12,200,83],labels:[['亞洲',95,45]]},
  Africa:{label:'非洲',box:[-25,-38,62,40],labels:[['非洲',20,5]]},
  Oceania:{label:'大洋洲',box:[105,-53,240,30],labels:[['大洋洲',145,-22]]},
  Antarctica:{label:'南極洲',box:[-180,-90,180,-55],labels:[['南極洲',0,-85]]}
};
const continentKey=name=>['North America','South America'].includes(name)?'America':name;
function continentalView(countryList){
  const keys=[...new Set(countryList.map(c=>continentKey(c.feature.properties.continent)).filter(k=>continentSpecs[k]))];
  const specs=keys.map(k=>continentSpecs[k]),extent=[[8,42],[248,253]];
  if(keys.length===1&&keys[0]==='Antarctica')return {keys,specs,projection:geoAzimuthalEqualArea().rotate([0,90]).fitExtent(extent,collection(countryList.map(c=>c.feature))).clipExtent(extent)};
  const west=Math.min(...specs.map(s=>s.box[0])),east=Math.max(...specs.map(s=>s.box[2]));
  const south=Math.min(...specs.map(s=>s.box[1])),north=Math.max(...specs.map(s=>s.box[3]));
  const p=geoNaturalEarth1();
  if(!specs.length||east-west>=350){p.fitExtent(extent,{type:'Sphere'});}
  else{
    const coordinates=[];
    for(let lon=west;lon<=east;lon+=5)for(let lat=south;lat<=north;lat+=5)coordinates.push([lon,lat]);
    coordinates.push([east,north],[east,south],[west,north]);
    p.rotate([-(west+east)/2,0]).fitExtent(extent,{type:'MultiPoint',coordinates});
  }
  return {keys,specs,projection:p.clipExtent(extent)};
}

// A display-only view. It never rewrites legacy maps or their saved 48 point IDs.
export function atlasModel(value){
  if(value&&cache.has(value))return cache.get(value);
  const signature=value?JSON.stringify(value):'';
  if(signature&&recentModels.has(signature)){
    const model=recentModels.get(signature);recentModels.delete(signature);recentModels.set(signature,model);cache.set(value,model);return model;
  }
  const source=(value?.points||[]).filter(p=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude));
  const located=[],selectedCountries=new Map(),selectedRegions=new Map();let unresolved=0;
  for(const p of source){
    const city=p.cityId&&value.mode==='cities'?p:nearestCity(p);
    const display=city?(value.mode==='cities'?{...city,...p}:{...p,...city,photoIds:p.photoIds||[],pageId:p.pageId}):null;
    if(display)located.push(display);else unresolved++;
    const reference=display||p;
    const country=byCountry.get(reference.countryCode)||countries.features.find(f=>contains(f,p));
    if(!country)continue;
    if(!selectedCountries.has(country.properties.cc))selectedCountries.set(country.properties.cc,{feature:country,label:reference.country||countryName(country)});
    const region=regionFor(country,reference);
    if(region&&!selectedRegions.has(region.properties.code))selectedRegions.set(region.properties.code,{feature:region,label:reference.region||region.properties.localName});
  }
  const points=mergeCities(located),countryList=[...selectedCountries.values()],regionList=[...selectedRegions.values()];
  const countryFeatures=countryList.map(p=>p.feature),regionFeatures=regionList.map(p=>p.feature);
  const model={points,countries:countryList,regions:regionList,unresolved};
  if(countryFeatures.length){
    const view=continentalView(countryList);model.continents=view.specs.map(s=>s.label);model.continentKeys=view.keys;model.continentLabels=view.specs.flatMap(s=>s.labels);
    model.countryProjection=view.projection;
    model.countryPath=geoPath(model.countryProjection);
    const focus=regionFeatures.length?regionFeatures:countryFeatures;
    model.regionProjection=projection(focus,[[28,358],[572,630]]);
    model.regionPath=geoPath(model.regionProjection);
  }
  if(value){cache.set(value,model);recentModels.set(signature,model);if(recentModels.size>8)recentModels.delete(recentModels.keys().next().value);}
  return model;
}

export function atlasSvg(value,prefix='travel-atlas'){
  const m=atlasModel(value),id=String(prefix).replace(/[^a-zA-Z0-9_-]/g,'');
  if(!m.countries.length)return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 660"><title>國家與州省地圖</title><rect width="600" height="660" fill="#e9efea"/><text x="30" y="80" font-size="18">請先確認城市，才能顯示完整國家與州省地圖。</text></svg>`;
  const countryTitle=m.countries.map(c=>c.label).join('、');
  const regionTitle=m.regions.length?m.regions.map(c=>c.label).join('、'):countryTitle;
  const selected=new Set(m.regions.map(c=>c.feature.properties.code));
  const borders=m.countries.flatMap(c=>regionIndex.get(c.feature.properties.cc)||[]);
  const continentTitle=m.continents.join('、')||'世界';
  const context=countries.features.map(f=>`<path class="atlas-context-country" data-context-country="${escape(f.properties.cc)}" d="${m.countryPath(f)||''}" fill="${m.continentKeys.includes(continentKey(f.properties.continent))?'#e2dcc6':'#edf0e4'}" stroke="#aebca7" stroke-width=".55"/>`).join('');
  const outline=m.countries.map(c=>`<path class="atlas-country" data-country="${escape(c.feature.properties.cc)}" d="${m.countryPath(c.feature)||''}" fill="#c69b6c" stroke="#697e70" stroke-width="1.1"/>`).join('');

  const national=geoPath(projection(m.countries.map(c=>c.feature),[[281,48],[586,245]],m.countries.length===1&&m.countries[0].feature.properties.cc==='US'));
  const nation=m.countries.map(c=>`<path class="atlas-national" d="${national(c.feature)||''}" fill="#ded6bd" stroke="#657968"/>`).join('');
  const states=borders.sort((a,b)=>Number(selected.has(a.properties.code))-Number(selected.has(b.properties.code))).map(f=>{
    const hit=selected.has(f.properties.code);
    return `<path class="atlas-state${hit?' visited':''}" data-region="${escape(f.properties.code)}" d="${national(f)||''}" fill="${hit?'#ad4b29':'none'}" stroke="${hit?'#783820':'#958e79'}" stroke-width="${hit?1.3:.65}"><title>${escape(f.properties.localName)}</title></path>`;
  }).join('');
  let callout='';
  if(m.regions.length===1){
    const [x,y]=national.centroid(m.regions[0].feature);
    if(Number.isFinite(x+y)){
      const tx=Math.max(321,Math.min(544,x)),ty=y<150?254:53;
      callout=`<path d="M${x},${y} L${tx},${ty}" stroke="#803c25" fill="none"/><circle cx="${x}" cy="${y}" r="4" fill="#79351c" stroke="white"/><text x="${tx}" y="${ty+5}" text-anchor="middle" font-size="16" fill="#833a1d" stroke="#faf6ec" stroke-width="5" paint-order="stroke">${escape(regionTitle.slice(0,8))}</text>`;
    }
  }
  const stateLabels=m.continentLabels.map(([name,lon,lat])=>{const [x,y]=m.countryProjection([lon,lat]);return `<text class="atlas-continent-label" x="${x}" y="${y}" text-anchor="middle" fill="#748773" font-size="13" opacity=".75">${escape(name)}</text>`;}).join('');
  const countryLabels=m.countries.map(c=>{const [x,y]=m.countryProjection(geoCentroid(c.feature));return `<g class="atlas-country-locator"><circle cx="${x}" cy="${y}" r="3" fill="#355642"/><text x="${x+(x>163?-7:7)}" y="${y+4}" text-anchor="${x>163?'end':'start'}" fill="#355642" font-size="11" stroke="#faf6ec" stroke-width="3" paint-order="stroke">${escape(c.label)}</text></g>`;}).join('');
  const focus=m.regions.length?m.regions.map(r=>r.feature):m.countries.map(c=>c.feature);
  const regionContext=countries.features.map(f=>`<path class="atlas-region-context" d="${m.regionPath(f)||''}" fill="#edf0e4" stroke="#b9c4b2" stroke-width=".6"/>`).join('');
  const focusOutlines=focus.map(f=>`<path class="atlas-region" data-region="${escape(f.properties.code)}" d="${m.regionPath(f)||''}" fill="#e2dcc6" stroke="#80947b" stroke-width="1.1"/>`).join('');
  const positions=m.points.map(p=>m.regionProjection([p.longitude,p.latitude]));
  const routes=mapRoute(positions).map(s=>`<path class="city-route-segment" d="${s.d}" fill="none" stroke="#ac6d45" stroke-width="2.5" stroke-dasharray="7 7" marker-end="url(#${id}-arrow)"/>`).join('');
  const markers=positions.map(([x,y],i)=>`<g class="atlas-city"><title>${escape(cityPath(m.points[i]))}</title><circle cx="${x}" cy="${y}" r="12" fill="#355642" stroke="#fffaf0" stroke-width="2"/><text x="${x}" y="${y+4}" text-anchor="middle" fill="white" font-size="11">${i+1}</text><text x="${x+(x>330?-18:18)}" y="${y+4}" text-anchor="${x>330?'end':'start'}" font-size="13" fill="#294537" stroke="#faf6ec" stroke-width="3" paint-order="stroke">${escape(m.points[i].label.slice(0,18))}</text></g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 660" role="img" aria-label="${escape(continentTitle)}大洲底圖，標示${escape(countryTitle)}與${escape(regionTitle)}州省放大圖，保留行程虛線箭頭"><title>大洲底圖：${escape(continentTitle)}；旅行國家：${escape(countryTitle)}；州省放大：${escape(regionTitle)}</title><defs><marker id="${id}-arrow" markerWidth="11" markerHeight="11" viewBox="0 0 8 8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L8 4L0 8Z" fill="#ac6d45"/></marker><clipPath id="${id}-country-clip"><rect x="1" y="40" width="255" height="230"/></clipPath><clipPath id="${id}-region-clip"><rect x="1" y="346" width="598" height="294"/></clipPath></defs><rect width="600" height="286" rx="7" fill="#e9efea"/><text x="18" y="26" fill="#355642" font-size="17">大洲底圖 · ${escape(continentTitle)}</text><g clip-path="url(#${id}-country-clip)">${context}${outline}${stateLabels}${countryLabels}</g><text x="18" y="279" font-size="10" fill="#687b69">金色為旅行國家</text><rect x="260" width="340" height="286" rx="7" fill="#f3eee2"/><text x="275" y="26" font-size="16" fill="#355642">國家全圖 · ${escape(countryTitle.slice(0,18))}</text>${nation}${states}${callout}<text x="275" y="279" font-size="11" fill="#883e22">${selected.has("US-CA")?"美國西岸 · 加州":"磚紅色為造訪地區"}</text><rect y="306" width="600" height="354" rx="7" fill="#e9efea"/><text x="18" y="332" fill="#355642" font-size="17">${m.countries.some(c=>c.feature.properties.cc==="JP")?"都道府縣放大":"州／省放大"} · ${escape(regionTitle.slice(0,29))}</text><g clip-path="url(#${id}-region-clip)">${regionContext}${focusOutlines}${routes}${markers}</g><text x="18" y="651" font-size="10" fill="#687b69">N ↑ · 虛線箭頭為行程順序示意</text><text x="582" y="651" text-anchor="end" font-size="9" fill="#687b69">Natural Earth · GeoNames.org</text></svg>`;
}
