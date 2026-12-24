import {app,BrowserWindow} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
app.disableHardwareAcceleration();app.setPath('userData',path.resolve('../../work/atlas-native-'+process.pid));app.on('window-all-closed',()=>{});
const runtime=process.env.TRAVEL_PAGES_TEST_ASAR||path.resolve('.');
const {Library}=await import(pathToFileURL(path.join(runtime,'desktop/library.mjs')).href);
const {searchCities}=await import(pathToFileURL(path.join(runtime,'src/city-map.js')).href);
app.whenReady().then(async()=>{
 let lib,win;
 try{
  const fixture=JSON.parse(await fs.readFile('../../work/v0416-map-fixture.json','utf8'));
  lib=await new Library(path.join(fixture.root,'Library'),path.join(runtime,process.env.TRAVEL_PAGES_TEST_ASAR?'dist/client/assets':'public/assets'),path.join(runtime,'dist/shared')).init();
  const original=await lib.get(fixture.bookId),before=JSON.stringify(lib.raw(original.id));
  const cities=names=>({enabled:true,mode:'cities',points:names.map((q,i)=>({...searchCities(q)[0],id:'city-'+i,pageId:original.pages[0].id,photoIds:original.pages[0].photoIds}))});
  const legacy={enabled:true,points:Array.from({length:48},(_,i)=>({id:'old-'+i,label:'地點 '+(i+1),latitude:i<24?34.0522+i*.0001:37.7749+(i-24)*.0001,longitude:i<24?-118.2437:-122.4194,pageId:original.pages[0].id,photoIds:[original.photos[i%original.photos.length].id]}))};
  const scenarios=[['美國加州','2011美國加州',legacy,['US'],['US-CA'],2],['日本京都','日本城市旅記',cities(['京都','大阪']),['JP'],['JP-26','JP-27'],2],['中國江蘇','蘇州與南京',cities(['蘇州','南京']),['CN'],['CN-JS'],2],['希臘杜拜','希臘與杜拜',cities(['雅典','杜拜','台北']),['GR','AE','TW'],['GR-A1'],3]];
  const safe=v=>JSON.stringify(v).replace(/</g,'\\u003c'),results=[];
  win=new BrowserWindow({show:false,width:1364,height:960,useContentSize:true,webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}});
  for(const [name,title,map,countries,regions,count] of scenarios){
    const snapshot=JSON.stringify(map),book={...original,title,travelMap:map};
    const html=`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(path.join(lib.sharedAssets,'reader.css')).href}"><style>body:has(.print-book){width:1364px;height:960px}.print-book{display:flex}.print-leaf{flex-shrink:0}</style></head><body><div id="root"></div><script>window.travelPrint=${safe({book,start:3,end:5})};window.travel={media:()=>''};</script><script defer src="${pathToFileURL(path.join(lib.sharedAssets,'reader.js')).href}"></script></body></html>`;
    const file=path.join(fixture.root,'atlas-preview.html');await fs.writeFile(file,html);await win.loadFile(file);
    for(let i=0;i<400;i++){if(await win.webContents.executeJavaScript('!!window.travelPrintReady'))break;if(i===399)throw Error('Atlas render timeout');await new Promise(r=>setTimeout(r,75));}
    const result=await win.webContents.executeJavaScript(`({countries:[...document.querySelectorAll('.atlas-country')].map(p=>p.dataset.country),regions:[...document.querySelectorAll('.atlas-region')].map(p=>p.dataset.region),cities:document.querySelectorAll('.atlas-city').length,context:document.querySelectorAll('.atlas-context-country[d]').length,continentLabels:[...document.querySelectorAll('.atlas-continent-label')].map(n=>n.textContent),arrows:document.querySelectorAll('.city-route-segment[marker-end]').length,alaska:!!document.querySelector('.atlas-state[data-region="US-AK"][d]'),hawaii:!!document.querySelector('.atlas-state[data-region="US-HI"][d]'),unchanged:JSON.stringify(window.travelPrint.book.travelMap)===${safe(snapshot)},bad:[...document.querySelectorAll('svg path')].some(p=>/NaN|Infinity/.test(p.getAttribute('d'))),noCoordinates:!/[0-9]+[.][0-9]{4}°/.test(document.body.textContent)})`);
    if(result.context<200||!result.continentLabels.length||result.bad||!result.unchanged||!result.noCoordinates||result.cities!==count||result.arrows!==count-1||countries.some(cc=>!result.countries.includes(cc))||regions.some(code=>!result.regions.includes(code)))throw Error(name+JSON.stringify(result));
    if(name==='美國加州'&&(!result.alaska||!result.hawaii))throw Error('US inset states missing');
    await win.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    let screenshot;
    for(let attempt=0;attempt<4;attempt++){try{screenshot=await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});break;}catch(e){if(attempt===3)throw e;await new Promise(r=>setTimeout(r,350));}}
    await fs.writeFile('../../work/大洲行程地圖-'+name+'.png',screenshot.toPNG());results.push({name,...result});
  }
  if(JSON.stringify(lib.raw(original.id))!==before)throw Error('Original fixture book changed');
  await fs.writeFile('../../work/v0419-atlas-native-result.json',JSON.stringify({runtime,results,sourcePreserved:true}));console.log('Country/state atlas native rendering passed',results);win.destroy();lib.close();app.exit(0);
 }catch(e){console.error(e);win?.destroy();lib?.close();app.exit(1);}
});
