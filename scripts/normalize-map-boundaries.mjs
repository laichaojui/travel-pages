import fs from 'node:fs';
import {geoArea} from 'd3-geo';
// D3 uses clockwise spherical exteriors. Round/simplify can invert tiny islands;
// normalize each ring independently so a small island never fills the globe.
for(const file of ['src/map-countries.json','src/map-regions.json']){
  const data=JSON.parse(fs.readFileSync(file));let reversed=0;
  const normalize=(ring,exterior)=>{
    const area=geoArea({type:'Polygon',coordinates:[ring]});
    if(Math.min(Math.abs(area),Math.abs(4*Math.PI-area))<1e-14)return null;
    if((exterior&&area>2*Math.PI)||(!exterior&&area<2*Math.PI)){reversed++;return [...ring].reverse();}return ring;
  };
  for(const feature of data.features){
    const g=feature.geometry,polygons=g.type==='Polygon'?[g.coordinates]:g.coordinates;
    const fixed=polygons.map(p=>{const outer=normalize(p[0],true);return outer?[outer,...p.slice(1).map(r=>normalize(r,false)).filter(Boolean)]:null;}).filter(Boolean);
    g.coordinates=g.type==='Polygon'?fixed[0]||[]:fixed;
  }
  fs.writeFileSync(file,JSON.stringify(data));console.log(file,'normalized rings',reversed);
}
