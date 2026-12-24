import exifr from 'exifr';
import {mediaTime} from '../src/chronology.js';
import {cleanMap} from '../src/travel-map.js';
import {groupCityPhotos} from '../src/city-map.js';
export async function scanMap(library,id){
  library.mapJobs||=new Map();
  if(library.mapJobs.get(id)?.status==='running')throw Error('正在讀取這本書的定位。');
  const book=library.raw(id),photos=book.photos.filter(p=>!p.deletedAt&&(!p.kind||p.kind==='image'));
  const job={status:'running',done:0,total:photos.length,cancelled:false};library.mapJobs.set(id,job);
  const entries=[];let missing=0,failed=0;
  try{
    const sorted=[...photos].sort((a,b)=>(mediaTime(a).time??Infinity)-(mediaTime(b).time??Infinity)||a.name.localeCompare(b.name,'zh-Hant',{numeric:true}));
    for(const p of sorted){
      if(job.cancelled)throw Error('已取消讀取定位，書本未變更。');job.name=p.name;
      try{const gps=await exifr.gps(p.local||p.source);if(gps&&Number.isFinite(gps.latitude)&&Number.isFinite(gps.longitude)&&Math.abs(gps.latitude)<=90&&Math.abs(gps.longitude)<=180)entries.push({id:p.id,...gps});else missing++;}catch{failed++;}job.done++;
    }
    if(job.cancelled)throw Error('已取消讀取定位，書本未變更。');
    const grouped=groupCityPhotos(entries),all=grouped.points,points=all.slice(0,48);
    job.status='complete';return {travelMap:cleanMap({enabled:true,mode:'cities',points},book.photos,book.pages),located:entries.length,missing,failed,unmatched:grouped.unmatched,omitted:Math.max(0,all.length-48)};
  }catch(e){job.status=job.cancelled?'cancelled':'failed';throw e;}
}
