import {app,BrowserWindow} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import ffmpeg from 'ffmpeg-static';
const runtime=process.env.TRAVEL_PAGES_TEST_ASAR||path.resolve('.');
const {Library}=await import(pathToFileURL(path.join(runtime,'desktop/library.mjs')).href);
const {exportMovie}=await import(pathToFileURL(path.join(runtime,'desktop/movie-export.mjs')).href);
const root=await fs.mkdtemp(path.resolve('../../work/movie-demo-'));
app.setPath('userData',path.join(root,'ElectronTest'));app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
  let lib;
  try{
    lib=await new Library(path.join(root,'Library'),path.join(runtime,process.env.TRAVEL_PAGES_TEST_ASAR?'dist/client/assets':'public/assets'),path.join(runtime,'dist/shared')).init();await lib.seedDemo();const id=(await lib.list())[0].id;
    const output=path.resolve('../旅頁-翻書影片示範.mp4');const result=await exportMovie(lib,id,output,{start:1,end:2,seconds:2,height:720,front:true},BrowserWindow);
    const run=promisify(execFile);await run(ffmpeg,['-v','error','-i',output,'-f','null','-'],{windowsHide:true});
    const high=await exportMovie(lib,id,path.join(root,'1080p.mp4'),{start:2,end:2,seconds:.5,height:1080,front:false},BrowserWindow);
    const decoded=await run(ffmpeg,['-hide_banner','-i',high.path,'-f','null','-'],{windowsHide:true});if(!decoded.stderr.includes('1920x1080'))throw Error('Wrong 1080p size');
    await fs.writeFile('../../work/v0410-demo-result.json',JSON.stringify({...result,highResolutionVerified:true,root}));console.log('Packaged demo and 1080p passed',JSON.stringify(result));lib.close();app.exit(0);
  }catch(e){console.error(e);lib?.close();app.exit(1);}
});
