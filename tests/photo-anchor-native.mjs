import {app,BrowserWindow} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const runtime=process.env.TRAVEL_PAGES_TEST_ASAR||path.resolve('.');
const {Library}=await import(pathToFileURL(path.join(runtime,'desktop/library.mjs')).href);
const fixture=JSON.parse(await fs.readFile('../../work/v0411-frame-fixture.json','utf8'));
app.disableHardwareAcceleration();
app.setPath('userData',path.join(fixture.root,'AnchorTest-'+process.pid));app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 let lib,win;
 try{
  lib=await new Library(path.join(fixture.root,'Library'),path.join(runtime,'dist/client/assets'),path.join(runtime,'dist/shared')).init();
  const book=await lib.get(fixture.bookId);book.pages.push({...book.pages[0],id:crypto.randomUUID()});
  const images=Object.fromEntries(lib.raw(fixture.bookId).photos.map(p=>[p.id,pathToFileURL(p.thumb).href]));
  const client=path.join(runtime,'dist/client'),safe=v=>JSON.stringify(v).replace(/</g,'\\u003c');
  let html=await fs.readFile(path.join(client,'index.html'),'utf8');
  html=html.replaceAll('src="./','src="'+pathToFileURL(client+path.sep).href).replaceAll('href="./','href="'+pathToFileURL(client+path.sep).href);
  const setup=`<script>const b=${safe(book)},images=${safe(images)};window.travel={desktop:true,list:async()=>[b],settings:async()=>({shelfDecorations:{frames:[]}}),get:async()=>b,save:async value=>value,appInfo:async()=>({version:'test'}),media:id=>images[id]};</script>`;
  html=html.replace('<head>','<head>'+setup);const file=path.join(fixture.root,'corner.html');await fs.writeFile(file,html);
  win=new BrowserWindow({show:false,width:1400,height:1000,useContentSize:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});await win.loadFile(file);await fs.appendFile('../../work/v0413-native-trace.log','loaded\n');
  win.webContents.on('console-message',(_e,_level,message)=>console.log('Renderer:',message));
  const wait=async expression=>{const start=Date.now();while(!await win.webContents.executeJavaScript(expression)){if(Date.now()-start>20000)throw Error('Timed out: '+expression);await new Promise(r=>setTimeout(r,50));}};
  await wait(`!!document.querySelector('.volume-cover')`);await win.webContents.executeJavaScript(`document.querySelector('.volume-cover').click()`);
  await wait(`!!document.querySelector('.cover-open-affordance')`);await win.webContents.executeJavaScript(`document.querySelector('.cover-open-affordance').click()`);
  await wait(`document.querySelector('.physical-pagination span')?.textContent.includes('1–2')`);await new Promise(r=>setTimeout(r,1100));await win.webContents.executeJavaScript(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='首頁').click()`);
  await wait(`document.querySelector('.physical-pagination span')?.textContent.includes('5–6')`);
  await new Promise(r=>setTimeout(r,1100));

  const results=[];
  const verify=async(label)=>{
    const rows=await win.webContents.executeJavaScript(`Array.from(document.querySelectorAll('.story-photo.kind-image')).filter(n=>n.offsetWidth&&n.getBoundingClientRect().width>0).map(n=>{const image=n.querySelector('img'),button=n.querySelector('.photo-enlarge');if(!button)return null;const r=image.getBoundingClientRect(),b=button.getBoundingClientRect(),style=getComputedStyle(image);let left=r.left,top=r.top,width=r.width,height=r.height;if(!n.classList.contains('fit-adaptive')&&style.objectFit==='contain'){const scale=Math.min(width/image.naturalWidth,height/image.naturalHeight);left+=(width-image.naturalWidth*scale)/2;top+=(height-image.naturalHeight*scale)/2;width=image.naturalWidth*scale;height=image.naturalHeight*scale;}return {name:image.alt,mode:n.className,button:[b.right,b.top],expected:[left+width-6,top+6],natural:[image.naturalWidth,image.naturalHeight]};}).filter(Boolean)`);
    if(rows.length!==2)throw Error('Expected two visible photo controls: '+JSON.stringify(rows));
    for(const row of rows)if(Math.abs(row.button[0]-row.expected[0])>2||Math.abs(row.button[1]-row.expected[1])>2)throw Error(label+' misplaced button '+JSON.stringify(row));
    results.push({label,rows});await fs.appendFile('../../work/v0413-native-trace.log',label+'\n');
  };
  for(const mode of ['adaptive','contain']){
    if(mode==='contain')for(const photo of book.photos){
      await win.webContents.executeJavaScript(`document.querySelector('[aria-label="檢視照片：'+${JSON.stringify(photo.name)}+ '"]').click()`);
      await wait(`!!document.querySelector('[aria-label="照片與備註"]')`);
      await win.webContents.executeJavaScript(`{const select=Array.from(document.querySelectorAll('.modal label')).find(n=>n.textContent.startsWith('裁切方式')).querySelector('select');select.value='contain';select.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.modal [aria-label="關閉視窗"]').click();}`);
      await new Promise(r=>setTimeout(r,200));
    }
    for(const [width,height]of [[1400,1000],[1000,760]]){win.setContentSize(width,height);await new Promise(r=>setTimeout(r,1200));await verify(mode+' '+width);}
  }
  await win.webContents.executeJavaScript(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='閱讀模式').click()`);await wait(`!!document.querySelector('.app.reading')`);await new Promise(r=>setTimeout(r,1000));await verify('reading mode');
  
  console.log('Screenshot mode',await win.webContents.executeJavaScript('document.querySelector(".app").className'));
  await fs.writeFile(path.join(fixture.root,'photo-controls-fixed.png'),(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
  await fs.writeFile('../../work/v0413-anchor-result.json',JSON.stringify({root:fixture.root,results}));
  console.log('Photo controls follow portrait/landscape images in adaptive, contain, resized and reading modes');win.destroy();lib.close();app.exit(0);
 }catch(e){console.error(e);win?.destroy();lib?.close();app.exit(1);}
});
