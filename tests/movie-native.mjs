import {app,BrowserWindow} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import ffmpeg from 'ffmpeg-static';
const runtime=process.env.TRAVEL_PAGES_TEST_ASAR||path.resolve('.');
const {Library,hashFile}=await import(pathToFileURL(path.join(runtime,'desktop/library.mjs')).href);
const {exportMovie,moviePlan}=await import(pathToFileURL(path.join(runtime,'desktop/movie-export.mjs')).href);
const fixture=JSON.parse(await fs.readFile('../../work/v049-ebook-fixture.json','utf8'));
app.setPath('userData',path.join(fixture.root,'MovieElectronTest'));app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
  let lib;
  try{
    lib=await new Library(path.join(fixture.root,'Library'),path.join(runtime,process.env.TRAVEL_PAGES_TEST_ASAR?'dist/client/assets':'public/assets'),path.join(runtime,'dist/shared')).init();
    const before=JSON.stringify(lib.raw(fixture.bookId)),out=path.join(fixture.root,'翻書測試.mp4'),options={start:1,end:2,seconds:.5,height:720,front:true};
    try{await exportMovie(lib,fixture.bookId,fixture.original,options,BrowserWindow);throw Error('Original overwrite was allowed');}catch(e){if(!e.message.includes('書庫以外')&&!e.message.includes('原始媒體相同'))throw e;}
    const result=await exportMovie(lib,fixture.bookId,out,options,BrowserWindow);
    const run=promisify(execFile),decoded=await run(ffmpeg,['-hide_banner','-i',out,'-progress','pipe:1','-f','null','-'],{windowsHide:true,maxBuffer:1000000});
    if(!decoded.stderr.includes('1280x720')||!decoded.stderr.includes('h264'))throw Error('Wrong video format');
    const frames=Number([...decoded.stdout.matchAll(/^frame=(\d+)/gm)].at(-1)[1]);if(frames!==moviePlan(lib.raw(fixture.bookId),options).frames)throw Error('Missing frames: '+frames);
    if(JSON.stringify(lib.raw(fixture.bookId))!==before||await hashFile(fixture.original)!==fixture.sha)throw Error('Source changed');
    const cancelled=path.join(fixture.root,'取消測試.mp4');let cancelledDuringEncoding=false;
    const timer=setInterval(()=>{const j=lib.movieJobs.get(fixture.bookId);if(j?.child){cancelledDuringEncoding=true;j.cancelled=true;}},50);
    try{await exportMovie(lib,fixture.bookId,cancelled,{...options,seconds:4},BrowserWindow);throw Error('Cancellation failed');}catch(e){if(!e.message.includes('已取消'))throw e;}finally{clearInterval(timer);}
    if(!cancelledDuringEncoding||await fs.stat(cancelled).catch(()=>null)||lib.busy.has(fixture.bookId))throw Error('Cancellation cleanup failed');
    if((await fs.readdir(path.join(fixture.root,'Library/staging'))).some(n=>n.startsWith('movie-')))throw Error('Staging leaked');
    await fs.writeFile('../../work/v0410-movie-result.json',JSON.stringify({...result,frames,cancelledDuringEncoding,originalPreserved:true}));
    console.log('Native movie export/decode/cancellation passed',JSON.stringify(result));lib.close();app.exit(0);
  }catch(e){console.error(e);lib?.close();app.exit(1);}
});
