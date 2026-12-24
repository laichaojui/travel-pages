import {app,BrowserWindow,ipcMain} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import sharp from 'sharp';
const runtime=process.env.TRAVEL_PAGES_TEST_ASAR||path.resolve('.');
const {Library}=await import(pathToFileURL(path.join(runtime,'desktop/library.mjs')).href);
const fixture=JSON.parse(await fs.readFile('../../work/v0414-video-fixture.json','utf8'));
app.disableHardwareAcceleration();app.setPath('userData',path.join(fixture.root,'PosterTest-'+process.pid));app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 let lib,win;
 try{
  lib=await new Library(path.join(fixture.root,'Library'),path.join(runtime,'dist/client/assets'),path.join(runtime,'dist/shared')).init();
  const before=JSON.stringify(lib.raw(fixture.bookId)),book=await lib.get(fixture.bookId),raw=lib.raw(fixture.bookId),files=Object.fromEntries(raw.photos.map(p=>[p.id,{preview:pathToFileURL(p.thumb).href,poster:pathToFileURL(p.thumb+'.poster.webp').href,playback:pathToFileURL(lib.playback.file(p)).href,original:pathToFileURL(p.local).href}]));
  const preload=path.join(fixture.root,'poster-preload.cjs');await fs.writeFile(preload,"const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('testPoster',{save:(id,data)=>ipcRenderer.invoke('poster-save',id,data)});");
  ipcMain.handle('poster-save',(_event,id,data)=>lib.savePoster(id,data));
  const client=path.join(runtime,'dist/client'),safe=v=>JSON.stringify(v).replace(/</g,'\\u003c');let html=await fs.readFile(path.join(client,'index.html'),'utf8');html=html.replaceAll('src="./','src="'+pathToFileURL(client+path.sep).href).replaceAll('href="./','href="'+pathToFileURL(client+path.sep).href);
  const setup=`<script>const b=${safe(book)},files=${safe(files)},ready=new Set();window.posterSources=[];window.travel={desktop:true,list:async()=>[b],settings:async()=>({shelfDecorations:{frames:[]}}),get:async()=>b,appInfo:async()=>({version:'test'}),playbackStatus:async()=>({status:'complete'}),startPlayback:async()=>({status:'complete'}),savePoster:async(id,data)=>{await window.testPoster.save(id,data);ready.add(id);return{ok:true}},media(id,size='preview'){if(size==='playback'||size==='original')window.posterSources.push(size);return size==='preview'?(ready.has(id)?files[id].poster:files[id].preview):files[id][size]||files[id].preview;}};</script>`;
  html=html.replace('<head>','<head>'+setup);const file=path.join(fixture.root,'poster-app.html');await fs.writeFile(file,html);
  win=new BrowserWindow({show:false,width:1400,height:1000,useContentSize:true,webPreferences:{preload,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});await win.loadFile(file);
  const wait=async expr=>{const started=Date.now();while(!await win.webContents.executeJavaScript(expr)){if(Date.now()-started>30000)throw Error('Timeout: '+expr);await new Promise(r=>setTimeout(r,100));}};
  await wait(`!!document.querySelector('.volume-cover')`);await win.webContents.executeJavaScript(`document.querySelector('.volume-cover').click()`);await wait(`!!document.querySelector('.cover-open-affordance')`);await win.webContents.executeJavaScript(`document.querySelector('.cover-open-affordance').click()`);await wait(`document.querySelector('.physical-pagination span')?.textContent.includes('1–2')`);await new Promise(r=>setTimeout(r,1100));await win.webContents.executeJavaScript(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='首頁').click()`);
  await wait('ready.size===5');
  const sources=await win.webContents.executeJavaScript('window.posterSources');if(!sources.includes('playback')||sources.includes('original'))throw Error('Poster did not use compatible source');
  for(const p of raw.photos){const file=p.thumb+'.poster.webp';if((await fs.stat(file)).size<100||(await sharp(file).metadata()).width<100)throw Error('Invalid poster '+p.name);}
  if(JSON.stringify(lib.raw(fixture.bookId))!==before)throw Error('Book changed');
  await fs.writeFile('../../work/v0414-poster-result.json',JSON.stringify({posters:5,compatibleSource:true,bookPreserved:true}));console.log('Native AVI/MOV/M4V/MKV/WMV playback-cache posters passed');win.destroy();lib.close();app.exit(0);
 }catch(e){console.error(e);win?.destroy();lib?.close();app.exit(1);}
});
