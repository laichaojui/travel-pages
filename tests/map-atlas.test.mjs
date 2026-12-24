import fs from 'node:fs';
import {geoArea} from 'd3-geo';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {atlasModel,atlasSvg} from '../src/map-atlas.js';
import {searchCities} from '../src/city-map.js';
import {bookStructure} from '../src/layouts.js';

const city=name=>searchCities(name)[0];
test('US atlas shows full country, Alaska/Hawaii, all states, and full California independent of city positions',()=>{
  const la=city('洛杉磯'),sf=city('舊金山');
  const value={mode:'cities',enabled:true,points:[la,sf]},m=atlasModel(value),one=atlasModel({mode:'cities',points:[la]});
  assert.deepEqual(m.countries.map(c=>c.feature.properties.cc),['US']);
  assert.deepEqual(m.regions.map(c=>c.feature.properties.code),['US-CA']);
  for(const coordinate of [[-150,64],[-157,21],[la.longitude,la.latitude]]){
    const projected=m.countryProjection(coordinate);assert.ok(projected?.every(Number.isFinite));assert.ok(projected[0]>=18&&projected[0]<=582&&projected[1]>=48&&projected[1]<=266);
  }
  assert.deepEqual(one.regionProjection([-120,38]),m.regionProjection([-120,38]),'state framing must not depend on the photo/city bounding box');
  const svg=atlasSvg(value);assert.ok(svg.includes('data-region="US-AK"'));assert.ok(svg.includes('data-region="US-HI"'));assert.ok(svg.includes('data-region="US-CA"'));assert.ok(svg.includes('大洲底圖 · 美洲'));assert.ok(svg.includes('州／省放大 · 加州'));assert.ok(svg.includes('stroke-dasharray="7 7"'));assert.ok(svg.includes('marker-end='));assert.ok(!/NaN|Infinity/.test(svg));
});

test('same full-country and region pattern works for China, Japan and a multi-country book',()=>{
  for(const [name,cc,region]of [['蘇州','CN','CN-JS'],['京都','JP','JP-26'],['大阪','JP','JP-27'],['雅典','GR','GR-A1']]){
    const m=atlasModel({mode:'cities',points:[city(name)]});assert.equal(m.countries[0].feature.properties.cc,cc);assert.ok(m.regions.some(r=>r.feature.properties.code===region));assert.ok(m.countryPath(m.countries[0].feature).length>20);
  }
  const multi=atlasModel({mode:'cities',points:[city('雅典'),city('杜拜')]});assert.deepEqual(multi.countries.map(c=>c.feature.properties.cc),['GR','AE']);assert.equal(multi.points.length,2);
});

test('legacy 48-point maps are grouped only for display without mutating any saved map, note, page or media ID',()=>{
  const value={enabled:true,points:Array.from({length:48},(_,i)=>({id:'old-'+i,label:'地點 '+i,latitude:i<24?34.0522+i*.0001:37.7749+(i-24)*.0001,longitude:i<24?-118.2437:-122.4194,photoIds:['photo-'+i],pageId:'page'}))};
  const book={title:'2011美國加州',photos:value.points.map(p=>({id:p.photoIds[0]})),preface:'保留序',pages:[{id:'page',photoIds:['photo-0'],note:'保留心得'}],travelMap:value};
  const before=JSON.stringify(book),count=bookStructure(book).totalPages,model=atlasModel(value),svg=atlasSvg(value);
  assert.equal(model.points.length,2);assert.equal(model.points[0].photoIds.length,24);assert.equal(model.regions[0].label,'加州');assert.equal(JSON.stringify(book),before);assert.equal(bookStructure(book).totalPages,count);assert.ok(svg.includes('大洲底圖 · 美洲'));assert.equal(value.points.length,48);
});

test('all simplified region polygons retain their small-area spherical orientation',()=>{
  const regions=JSON.parse(fs.readFileSync('src/map-regions.json','utf8'));
  for(const feature of regions.features)assert.ok(geoArea(feature)<2*Math.PI,feature.properties.code+' has an inverted exterior');
});

test('Greece, UAE and Taiwan are placed on continuous European/Asian land with neighbouring borders',()=>{
  const value={enabled:true,mode:'cities',points:['雅典','杜拜','台北'].map(city)},m=atlasModel(value),svg=atlasSvg(value);
  assert.deepEqual(m.continents,['歐洲','亞洲']);
  for(const code of ['GR','AE','TW'])assert.ok(svg.includes('class="atlas-country" data-country="'+code+'"'));
  for(const code of ['IT','TR','IR','CN'])assert.ok(svg.includes('data-context-country="'+code+'" d="M'),'missing neighbouring land '+code);
  assert.ok(svg.includes('atlas-continent-label'));assert.ok(svg.includes('atlas-region-context'));assert.ok(svg.includes('marker-end='));
});
