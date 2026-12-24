import {app,BrowserWindow} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {PDFDocument} from 'pdf-lib';
app.disableHardwareAcceleration();app.setPath('userData',path.resolve('../../work/map-native-'+process.pid));app.on('window-all-closed',()=>{});
const runtime=process.env.TRAVEL_PAGES_TEST_ASAR||path.resolve('.');
const {Library}=await import(pathToFileURL(path.join(runtime,'desktop/library.mjs')).href);
const {exportEbook}=await import(pathToFileURL(path.join(runtime,'desktop/ebook.mjs')).href);
const {pdfRenderer}=await import(pathToFileURL(path.join(runtime,'desktop/pdf-export.mjs')).href);
const {searchCities}=await import(pathToFileURL(path.join(runtime,'src/city-map.js')).href);
const {bookStructure}=await import(pathToFileURL(path.join(runtime,'src/layouts.js')).href);
app.whenReady().then(async()=>{
 let lib,win;
 try{
  const fixture=JSON.parse(await fs.readFile('../../work/v0416-map-fixture.json','utf8'));
  lib=await new Library(path.join(fixture.root,'Library'),path.join(runtime,process.env.TRAVEL_PAGES_TEST_ASAR?'dist/client/assets':'public/assets'),path.join(runtime,'dist/shared')).init();
  const book=await lib.get(fixture.bookId),before=JSON.stringify(lib.raw(book.id)),st=bookStructure(book);
  book.title='加州與內華達 · 城市旅記';book.travelMap={enabled:true,mode:'cities',points:['洛杉磯','舊金山','拉斯維加斯'].map((q,i)=>({...searchCities(q)[0],id:'city-'+i,pageId:book.pages[0].id,photoIds:book.pages[0].photoIds}))};
  const images=Object.fromEntries(lib.raw(book.id).photos.map(p=>[p.id,pathToFileURL(p.thumb).href]));
  const safe=v=>JSON.stringify(v).replace(/</g,'\\u003c');
  const html=`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(path.join(lib.sharedAssets,'reader.css')).href}"><style>body:has(.print-book){width:1364px;height:960px}.print-book{display:flex}.print-leaf{flex-shrink:0}</style></head><body><div id="root"></div><script>window.travelPrint=${safe({book,start:3,end:5})};const images=${safe(images)};window.travel={media:id=>images[id]};</script><script defer src="${pathToFileURL(path.join(lib.sharedAssets,'reader.js')).href}"></script></body></html>`;
  const file=path.join(fixture.root,'map-preview.html');await fs.writeFile(file,html);
  win=new BrowserWindow({show:false,width:1364,height:960,useContentSize:true,webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}});
  await win.loadFile(file);for(let i=0;i<300;i++){if(await win.webContents.executeJavaScript('!!window.travelPrintReady'))break;if(i===299)throw Error('Map render timeout');await new Promise(r=>setTimeout(r,100));}
  const result=await win.webContents.executeJavaScript(`({faces:document.querySelectorAll('.journey-map-face').length,pins:document.querySelectorAll('.journey-map-face .atlas-city circle').length,arrows:[...document.querySelectorAll('.city-route-segment')].filter(p=>p.getAttribute('stroke-dasharray')==='7 7'&&p.getAttribute('marker-end')).length,hierarchy:document.body.textContent.includes('美國 › 加州'),noCoordinates:!/[0-9]+[.][0-9]{4}°/.test(document.body.textContent),bad:[...document.querySelectorAll('svg path')].some(p=>/NaN|Infinity/.test(p.getAttribute('d'))),folios:[...document.querySelectorAll('.story-folio b')].map(n=>n.textContent)})`);
  if(result.faces!==2||result.pins!==3||result.arrows!==2||!result.hierarchy||!result.noCoordinates||result.bad||result.folios.join(',')!=='03,04')throw Error(JSON.stringify(result));
  await fs.writeFile('../../work/國家州省地圖-美國示範.png',(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());win.destroy();win=null;
  const pdf=path.join(fixture.root,'map.pdf');await exportEbook(lib,book.id,pdf,'pdf',pdfRenderer(BrowserWindow,lib.sharedAssets,lib.assets));
  const parsed=await PDFDocument.load(await fs.readFile(pdf));if(parsed.getPageCount()<st.totalSheets)throw Error('Missing map PDF leaves');
  if(JSON.stringify(lib.raw(book.id))!==before)throw Error('Source book changed');
  await fs.writeFile('../../work/v0419-native-map-result.json',JSON.stringify({runtime,pdf,pages:parsed.getPageCount(),...result,sourcePreserved:true}));
  console.log('Native map render/PDF passed',result,pdf);lib.close();app.exit(0);
 }catch(e){console.error(e);win?.destroy();lib?.close();app.exit(1);}
});
