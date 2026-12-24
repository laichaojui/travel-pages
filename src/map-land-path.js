import {geoPath,geoProjection} from 'd3-geo';
import {mapGeometry} from './travel-map.js';
// Clip on the sphere before projecting, so distant land cannot fill local oceans
// when a coastline crosses the opposite meridian.
export function landPath(land,points,width=600,height=660){
  const {anchor,factor,cx,cy,scale}=mapGeometry(points,width,height);
  const projection=geoProjection((lambda,phi)=>[lambda*factor,phi])
    .rotate([-anchor,0]).scale(scale*180/Math.PI)
    .translate([width/2-cx*scale,height/2-cy*scale])
    .clipExtent([[0,0],[width,height]]);
  return geoPath(projection)(land)||'';
}
