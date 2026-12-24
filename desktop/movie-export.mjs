import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import ffmpeg from 'ffmpeg-static';
import sharp from 'sharp';
import {bookStructure} from '../src/layouts.js';

export function moviePlan(book,options={}){
  const start=Number(options.start??1),end=Number(options.end??Math.min(3,book.pages.length)),seconds=Number(options.seconds??4),height=Number(options.height??720);
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start||end>book.pages.length)throw Error('請選擇有效的內頁跨頁範圍。');
  if(!Number.isFinite(seconds)||seconds<.5||seconds>20||![720,1080].includes(height))throw Error('影片停留時間或畫質無效。');
  const structure=bookStructure(book),scenes=[];
  if(options.front!==false){scenes.push([0]);for(let i=1;i<structure.bodyStart;i+=2)scenes.push([i,i+1]);}
  for(let i=start-1;i<end;i++)scenes.push([structure.bodyStart+i*2,structure.bodyStart+i*2+1]);
  if(options.front!==false)scenes.push([structure.backIndex]);
  const fps=24,holdFrames=Math.round(seconds*fps),turnFrames=16;
  return {start,end,height,width:height===720?1280:1920,fps,holdFrames,turnFrames,scenes,frames:scenes.length*holdFrames+(scenes.length-1)*turnFrames};
}
const exists=f=>f?fs.access(f).then(()=>true).catch(()=>false):false;
const safe=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');

export async function exportMovie(library,id,destination,options,BrowserWindow){
  const book=library.raw(id),plan=moviePlan(book,options);
  if(book.deletedAt||library.busy.has(id))throw Error('這本書正在處理中，請先完成或取消其他工作。');
  const normalized=p=>path.resolve(p).toLowerCase();
  const target=normalized(destination),physicalTarget=normalized(await fs.realpath(destination).catch(async()=>path.join(await fs.realpath(path.dirname(destination)),path.basename(destination))));
  const libraryRoot=normalized(await fs.realpath(library.root));
  if(physicalTarget.startsWith(libraryRoot+path.sep))throw Error('請將影片另存到書庫以外的資料夾，避免覆蓋書庫檔案。');
  for(const row of library.db.prepare('SELECT doc FROM books').all())for(const photo of JSON.parse(row.doc).photos)for(const file of [photo.local,photo.source,photo.thumb,photo.effectFile].filter(Boolean)){
    if(target===normalized(file)||physicalTarget===normalized(file))throw Error('輸出位置與原始媒體相同，請另選檔名或資料夾；原始檔已保留。');
  }
  library.busy.add(id);library.movieJobs||=new Map();
  const job={status:'running',stage:'準備影片圖片',done:0,total:0,cancelled:false,seconds:0};library.movieJobs.set(id,job);
  const stage=path.join(library.root,'staging','movie-'+randomUUID()),partial=destination+'.'+randomUUID()+'.partial';
  let win,child,finished,timer,encodingError;
  job.cancel=()=>{job.cancelled=true;child?.kill();if(win&&!win.isDestroyed())win.destroy();};
  const check=()=>{if(job.cancelled)throw Error('已取消影片匯出，原書保留。');if(encodingError)throw encodingError;};
  try{
    const used=new Set([book.coverId,...book.pages.slice(plan.start-1,plan.end).flatMap(p=>p.photoIds)]);
    book.photos=book.photos.filter(p=>used.has(p.id)&&!p.deletedAt);const active=new Set(book.photos.map(p=>p.id));
    book.pages.forEach(p=>p.photoIds=p.photoIds.filter(id=>active.has(id)));if(!active.has(book.coverId))book.coverId=book.photos[0]?.id||'';
    job.total=book.photos.length;await fs.mkdir(path.join(stage,'media'),{recursive:true});
    for(const p of book.photos){
      check();job.name=p.name;const image=!p.kind||p.kind==='image';
      const effect=['popout','scene'].includes(p.effectMode)&&await exists(p.effectFile);
      const source=effect?p.effectFile:image&&await exists(p.local||p.source)?p.local||p.source:await exists(p.thumb+'.poster.webp')?p.thumb+'.poster.webp':p.thumb;
      if(!await exists(source))throw Error('無法讀取影片畫面：'+p.name);
      await sharp(source,{limitInputPixels:200000000}).rotate().resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true}).flatten({background:'#faf6ec'}).jpeg({quality:88}).toFile(path.join(stage,'media',p.id+'.jpg'));
      p.offline=true;p.posterReady=true;p.effectAvailable=false;job.done++;
    }
    check();job.stage='開啟翻書攝影棚';job.done=0;job.total=plan.scenes.length;
    win=new BrowserWindow({show:false,width:plan.width,height:plan.height,useContentSize:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,offscreen:true}});
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
    const html=`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(path.join(library.sharedAssets,'reader.css')).href}"><style>.cover-design{background-image:url("${pathToFileURL(path.join(library.assets,'cover-linen.png')).href}")}</style></head><body><div id="root"></div><script>window.travelPrint=true;window.travelMovie=${safe({book})};window.travel={desktop:false,media(id){return 'media/'+encodeURIComponent(id)+'.jpg'}};</script><script defer src="${pathToFileURL(path.join(library.sharedAssets,'reader.js')).href}"></script></body></html>`;
    await fs.writeFile(path.join(stage,'movie.html'),html);await win.loadFile(path.join(stage,'movie.html'));
    const started=Date.now();while(!await win.webContents.executeJavaScript('!!window.travelMovieReady')){check();if(Date.now()-started>60000)throw Error('翻書畫面載入逾時，請重試。');await new Promise(r=>setTimeout(r,100));}
    child=spawn(ffmpeg.replace('app.asar'+path.sep,'app.asar.unpacked'+path.sep),['-nostdin','-hide_banner','-loglevel','error','-y','-progress','pipe:1','-f','image2pipe','-framerate',String(plan.fps),'-c:v','mjpeg','-i','pipe:0','-an','-c:v','libx264','-preset','veryfast','-crf','22','-pix_fmt','yuv420p','-threads','2','-movflags','+faststart','-f','mp4',partial],{windowsHide:true,stdio:['pipe','pipe','pipe']});
    job.child=child;let detail='',progress='';
    child.stderr.on('data',c=>detail=(detail+c).slice(-3000));
    child.stdout.on('data',c=>{progress+=c.toString();const lines=progress.split('\n');progress=lines.pop();for(const line of lines)if(line.startsWith('out_time_us=')){const n=Number(line.slice(12))/1e6;if(Number.isFinite(n))job.seconds=n;}});
    child.stdin.on('error',e=>{encodingError=e;});
    finished=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',code=>code===0?resolve():reject(Error(detail||'影片編碼未完成。')));});finished.catch(e=>{encodingError=e;});
    timer=setInterval(()=>{if(job.cancelled)job.cancel();},150);
    const send=async buffer=>{check();if(!child.stdin.write(buffer))await new Promise((resolve,reject)=>{const clear=()=>{child.stdin.off('drain',drain);child.stdin.off('error',error);child.off('close',close);};const drain=()=>{clear();resolve();},error=e=>{clear();reject(e);},close=()=>error(Error('影片編碼已停止。'));child.stdin.once('drain',drain);child.stdin.once('error',error);child.once('close',close);});};
    const capture=async(current,next=null,p=0)=>{
      check();const render=win.webContents.executeJavaScript(`window.travelMovieSet(${safe(current)},${safe(next)},${p})`);
      let timeout;try{await Promise.race([render,new Promise((_,reject)=>timeout=setTimeout(()=>reject(Error('翻頁圖片載入逾時，請確認圖片可讀取。')),60000))]);}finally{clearTimeout(timeout);}
      check();return(await win.webContents.capturePage()).toJPEG(90);
    };
    for(let i=0;i<plan.scenes.length;i++){
      job.stage='拍攝與編碼翻書影片';job.name=i===0?'封面／起始頁':'第 '+(i+1)+' 個畫面';
      const buffer=await capture(plan.scenes[i]);for(let hold=0;hold<plan.holdFrames;hold++)await send(buffer);
      if(i+1<plan.scenes.length)for(let turn=1;turn<=plan.turnFrames;turn++)await send(await capture(plan.scenes[i],plan.scenes[i+1],turn/plan.turnFrames));
      job.done=i+1;
    }
    check();job.stage='完成 MP4 封裝';child.stdin.end();await finished;check();
    await fs.rename(partial,destination);job.status='complete';
    return {path:destination,bytes:(await fs.stat(destination)).size,seconds:plan.frames/plan.fps,scenes:plan.scenes.length,width:plan.width,height:plan.height};
  }catch(e){job.status=job.cancelled?'cancelled':'failed';job.error=job.cancelled?'已取消影片匯出，原書保留。':e.message;throw Error(job.error);}
  finally{clearInterval(timer);if(child&&child.exitCode===null)child.kill();await finished?.catch(()=>{});delete job.child;delete job.cancel;if(win&&!win.isDestroyed())win.destroy();library.busy.delete(id);await fs.rm(partial,{force:true}).catch(()=>{});await fs.rm(stage,{recursive:true,force:true}).catch(()=>{});}
}
