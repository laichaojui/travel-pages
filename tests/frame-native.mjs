import {app,BrowserWindow} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const runtime=process.env.TRAVEL_PAGES_TEST_ASAR||path.resolve('.');
const {Library,hashFile}=await import(pathToFileURL(path.join(runtime,'desktop/library.mjs')).href);
const fixture=JSON.parse(await fs.readFile('../../work/v0411-frame-fixture.json','utf8'));
app.setPath('userData',path.join(fixture.root,'FrameElectron'));app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 let lib,win;
 try{
  lib=await new Library(path.join(fixture.root,'Library'),path.join(runtime,process.env.TRAVEL_PAGES_TEST_ASAR?'dist/client/assets':'public/assets'),path.join(runtime,'dist/shared')).init();
  const before=JSON.stringify(lib.raw(fixture.bookId)),book=await lib.get(fixture.bookId);
  win=new BrowserWindow({show:false,width:1364,height:960,useContentSize:true,webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}});
  const images=Object.fromEntries(lib.raw(fixture.bookId).photos.map(p=>[p.id,pathToFileURL(p.thumb).href]));
  const safe=v=>JSON.stringify(v).replace(/</g,'\\u003c');
  for(const fit of ['cover','adaptive']){
    const copy=structuredClone(book);copy.photos.forEach(p=>p.fit=fit);
    const html=`<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(path.join(lib.sharedAssets,'reader.css')).href}"><style>body:has(.print-book){width:1364px;height:960px}.print-book{display:flex}.print-leaf{flex-shrink:0}</style></head><body><div id="root"></div><script>window.travelPrint=${safe({book:copy,start:5,end:7})};const images=${safe(images)};window.travel={media:id=>images[id]};</script><script defer src="${pathToFileURL(path.join(lib.sharedAssets,'reader.js')).href}"></script></body></html>`;
    const file=path.join(fixture.root,'frame.html');await fs.writeFile(file,html);await win.loadFile(file);const start=Date.now();while(!await win.webContents.executeJavaScript('!!window.travelPrintReady')){if(Date.now()-start>30000)throw Error('Frame render timeout');await new Promise(r=>setTimeout(r,50));}
    await new Promise(r=>setTimeout(r,100));
    const geometry=await win.webContents.executeJavaScript(`Array.from(document.querySelectorAll('.story-photo')).map(n=>{const i=n.querySelector('img'),a=n.getBoundingClientRect(),b=i.getBoundingClientRect();return {natural:[i.naturalWidth,i.naturalHeight],slot:[a.width,a.height],image:[b.width,b.height],fit:getComputedStyle(i).objectFit,mode:n.className};})`);
    if(geometry.length!==2)throw Error('Photos missing');
    if(fit==='adaptive')for(const g of geometry){if(g.fit!=='contain'||Math.abs(g.image[0]/g.image[1]-g.natural[0]/g.natural[1])>.005||g.image[0]>g.slot[0]+1||g.image[1]>g.slot[1]+1)throw Error('Incorrect adaptive geometry '+JSON.stringify(g));}
    await fs.writeFile(path.join(fixture.root,fit+'.png'),(await win.webContents.capturePage()).toPNG());
    if(fit==='adaptive')await fs.writeFile('../../work/v0411-frame-result.json',JSON.stringify({root:fixture.root,geometry,sourcePreserved:true}));
  }
  if(JSON.stringify(lib.raw(fixture.bookId))!==before||await hashFile(fixture.original)!==fixture.sha)throw Error('Source changed');
  console.log('Native rotated and landscape frame geometry passed',fixture.root);win.destroy();lib.close();app.exit(0);
 }catch(e){console.error(e);win?.destroy();lib?.close();app.exit(1);}
});
