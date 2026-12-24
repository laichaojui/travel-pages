import {test} from 'node:test';
import assert from 'node:assert/strict';
import {searchCities,nearestCity,groupCityPhotos,cityOverview,mergeCities,cityPath} from '../src/city-map.js';
import {cleanMap,mapRoute,mapPageIndex} from '../src/travel-map.js';
import {mapSvg} from '../desktop/map-svg.mjs';

test('city lookup supplies country and state, merges city visits and keeps different cities separate',()=>{
  const la=searchCities('洛杉磯')[0],sf=searchCities('San Francisco').find(p=>p.countryCode==='US');
  assert.equal(cityPath(la),'美國 › 加州 › 洛杉磯');assert.ok(searchCities('加州').some(p=>p.cityId===la.cityId));
  assert.equal(nearestCity({latitude:34.0522,longitude:-118.2437}).cityId,la.cityId);
  assert.equal(nearestCity({latitude:34.10,longitude:-118.34}).cityId,la.cityId);
  const result=groupCityPhotos([{id:'a',latitude:34.0522,longitude:-118.2437},{id:'b',latitude:37.7749,longitude:-122.4194},{id:'c',latitude:34.10,longitude:-118.34},{id:'unknown',latitude:0,longitude:0}]);
  assert.equal(result.unmatched,1);assert.deepEqual(result.points.map(p=>p.cityId),[la.cityId,sf.cityId]);assert.deepEqual(result.points[0].photoIds,['a','c']);
  assert.equal(mergeCities([la,{...la,label:'Los Angeles'},sf]).length,2);
  const photos=[{id:'a'},{id:'b'},{id:'c'}],pages=[{id:'p',photoIds:['a','b','c']}];
  const saved=cleanMap({mode:'cities',enabled:true,points:[{...la,photoIds:['a']},{...la,photoIds:['c']},{...sf,photoIds:['b']}]},photos,pages);
  assert.equal(saved.points.length,2);assert.equal(saved.mode,'cities');assert.equal(cityPath(saved.points[0]),'美國 › 加州 › 洛杉磯');assert.deepEqual(saved.points[0].photoIds,['a','c']);
  const remapped=cleanMap(saved,[{id:'new-a'},{id:'new-b'},{id:'new-c'}],[{id:'new-page',photoIds:['new-a','new-b','new-c']}],new Map([['a','new-a'],['b','new-b'],['c','new-c']]));
  assert.deepEqual(remapped.points[0].photoIds,['new-a','new-c']);assert.equal(remapped.points[0].pageId,'new-page');assert.equal(remapped.points[0].region,'加州');
  assert.equal(mapPageIndex({pages:[{id:'first',photoIds:['a']},{id:'chosen',photoIds:['b']}]},{pageId:'chosen',photoIds:['a','b']}),1);
});

test('legacy map conversion is a pure preview; old data and unresolved locations are retained',()=>{
  const legacy={enabled:true,points:[{id:'old1',label:'景點一',latitude:34.0522,longitude:-118.2437,photoIds:['a']},{id:'old2',label:'景點二',latitude:34.10,longitude:-118.34,photoIds:['b']},{id:'old3',label:'未確認的旅行',latitude:0,longitude:0,photoIds:['c']}]};
  const before=JSON.stringify(legacy),preview=cityOverview(legacy);
  assert.equal(JSON.stringify(legacy),before);assert.equal(preview.mode,'cities');assert.equal(preview.points.length,2);assert.equal(preview.points[0].label,'洛杉磯');assert.deepEqual(preview.points[0].photoIds,['a','b']);assert.equal(preview.points[1].needsCity,true);assert.deepEqual(preview.points[1].photoIds,['c']);
});

test('dashed arrow routes stay visible outside markers, including short segments, and static SVG escapes labels',()=>{
  assert.equal(mapRoute([[100,100],[300,300],[310,305]]).length,2);
  assert.ok(mapRoute([[100,100],[110,110]])[0].d.includes('Q'));assert.ok(!mapRoute([[10,10],[10,10]])[0].d.includes('NaN'));
  const a=searchCities('洛杉磯')[0],b=searchCities('舊金山')[0],svg=mapSvg([{...a,label:'城市 <A> & B'},b]);
  assert.ok(svg.includes('stroke-dasharray="7 7"'));assert.ok(svg.includes('marker-end="url(#epub-atlas-arrow)"'));assert.ok(svg.includes('城市 &lt;A&gt; &amp; B'));assert.ok(svg.includes('GeoNames.org'));
  assert.ok(!svg.includes(a.latitude.toFixed(4)+'°'));
});
