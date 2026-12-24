import {cleanMap} from '../src/travel-map.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {chronologicalPlan} from '../src/chronology.js';
const exists=file=>file?fs.stat(file).then(s=>s.isFile()).catch(()=>false):false;
export function reorderPreview(library,id,perSpread=4){const source=library.raw(id);if(source.deletedAt)throw Error('請先將旅行書取回書櫃。');const plan=chronologicalPlan(source,Number(perSpread),randomUUID);return {stats:plan.stats,count:plan.photos.length,spreads:plan.pages.length,notes:plan.notes,first:plan.first,last:plan.last};}
export async function reorderBook(library,input,hashFile){
  const source=library.assertEditable(input.bookId,input.revision),plan=chronologicalPlan(source,Number(input.perSpread),randomUUID);
  const id=randomUUID(),stage=path.join(library.root,'staging',id),final=path.join(library.root,'books',id),map=new Map(plan.photos.map(p=>[p.id,randomUUID()]));
  library.busy.add(source.id);library.reorderJobs||=new Map();
  const job={status:'running',stage:'核對原始檔並建立時間重編副本',done:0,total:plan.photos.length,cancelled:false};library.reorderJobs.set(source.id,job);
  const check=()=>{if(job.cancelled)throw Error('已取消重新編排，原書保留。');};let moved=false,committed=false;
  try{
    const bytes=plan.photos.reduce((n,p)=>n+p.size,0),space=await fs.statfs(library.root);if(Number(space.bavail)*Number(space.bsize)<bytes+plan.photos.length*600000+100000000)throw Error('空間不足，無法建立保留原書的時間重編副本。');
    for(const dir of ['media','thumbs','effects'])await fs.mkdir(path.join(stage,dir),{recursive:true});
    const photos=[];
    for(const p of plan.photos){
      check();job.name=p.name;const original=p.local||p.source,pid=map.get(p.id);
      if(!await exists(original)||await hashFile(original)!==p.sha)throw Error('原檔離線或內容已變更：'+p.name+'，請先核對或重新連結。');check();
      const target=path.join(stage,'media',pid+p.ext);await fs.copyFile(original,target);if(await hashFile(target)!==p.sha)throw Error('複製期間原檔有變動：'+p.name);check();
      const thumb=await exists(p.thumb+'.poster.webp')?p.thumb+'.poster.webp':p.thumb;await fs.copyFile(thumb,path.join(stage,'thumbs',pid+'.webp'));
      let effectFile;if(p.effectFile){if(await hashFile(p.effectFile)!==p.effectSha)throw Error('效果圖內容已改變：'+p.name);await fs.copyFile(p.effectFile,path.join(stage,'effects',pid+'.webp'));effectFile=path.join(final,'effects',pid+'.webp');}
      photos.push({...p,id:pid,local:path.join(final,'media',pid+p.ext),source:null,thumb:path.join(final,'thumbs',pid+'.webp'),effectFile,posterReady:!!p.posterReady||thumb!==p.thumb,removedUsage:undefined});job.done++;
    }
    check();const now=new Date().toISOString();
    const doc={...source,id,title:source.title.slice(0,90)+'（時間重編副本）',photos,pages:plan.pages.map(p=>({...p,photoIds:p.photoIds.map(id=>map.get(id))})),coverId:map.get(source.coverId)||photos.find(p=>p.kind==='image')?.id||photos[0].id,chapterMode:'manual',revision:1,mode:'copy',sourceFolder:'',demo:false,createdAt:now,updatedAt:now,reorderSourceId:source.id};
    doc.travelMap=cleanMap(source.travelMap,doc.photos,doc.pages,map);
    job.stage='儲存重新編排的旅行書';await fs.rename(stage,final);moved=true;check();library.put(doc);committed=true;job.status='complete';return library.publicDoc(doc);
  }catch(e){job.status=job.cancelled?'cancelled':'failed';job.error=e.message;throw e;}
  finally{library.busy.delete(source.id);await fs.rm(stage,{recursive:true,force:true}).catch(()=>{});if(moved&&!committed)await fs.rm(final,{recursive:true,force:true}).catch(()=>{});}
}
