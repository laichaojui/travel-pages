import {atlasSvg} from '../src/map-atlas.js';
export function mapSvg(points,value){return atlasSvg(value||{enabled:true,mode:points.some(p=>p.cityId)?'cities':undefined,points},'epub-atlas');}
