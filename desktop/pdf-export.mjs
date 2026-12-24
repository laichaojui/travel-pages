import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PDFDocument, PDFName } from 'pdf-lib';
import { bookStructure } from '../src/layouts.js';

export function pdfRenderer(BrowserWindow, sharedAssets, imageAssets) {
  return async(book,stage,destination,job,check)=>{
    const result=await PDFDocument.create();result.setTitle(book.title);result.setAuthor(book.author||'旅頁');result.setCreator('旅頁 PDF 電子書');result.setLanguage('zh-Hant');
    const structure=bookStructure(book),total=structure.totalSheets,links=[];
    const ranges=[];for(let start=0;start<total;start+=24)ranges.push({start,end:Math.min(total,start+24)});
    if(book.travelMap?.enabled||book.preface||book.pages.some(p=>p.note)||book.photos.some(p=>p.caption||['video','audio'].includes(p.kind)))ranges.push({appendix:true});
    job.total=total;job.done=0;
    const safe=value=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
    const win=new BrowserWindow({show:false,width:720,height:1020,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    win.webContents.on('will-navigate',event=>event.preventDefault());
    try{
      for(const range of ranges){
        check();job.stage=range.appendix?'排版完整手記附錄':'排版 PDF 頁面';
        const file=path.join(stage,'print.html');
        const html=`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(path.join(sharedAssets,'reader.css')).href}"><style>.cover-design{background-image:url("${pathToFileURL(path.join(imageAssets,'cover-linen.png')).href}")}${range.appendix?'@page{margin:18mm}body:has(.print-appendix){margin:0}':''}</style></head><body><div id="root"></div><script>window.travelPrint=${safe({book,...range})};window.travel={desktop:false,media(id){return 'media/'+encodeURIComponent(id)+'.jpg'}};</script><script defer src="${pathToFileURL(path.join(sharedAssets,'reader.js')).href}"></script></body></html>`;
        await fs.writeFile(file,html);await win.loadFile(file);
        const started=Date.now();
        while(!await win.webContents.executeJavaScript('!!window.travelPrintReady')){
          check();const failure=await win.webContents.executeJavaScript('window.travelPrintError||null');if(failure)throw Error('電子書圖片無法載入：'+failure);
          if(Date.now()-started>120000)throw Error('PDF 圖片載入逾時，請重試或將旅行書拆為較小本。');
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        if(!range.appendix){
          const boxes=await win.webContents.executeJavaScript(`Array.from(document.querySelectorAll('.print-leaf')).flatMap((page,i)=>{const box=page.getBoundingClientRect();return Array.from(page.querySelectorAll('.printed-toc button')).map(button=>{const r=button.getBoundingClientRect();return {leaf:${range.start}+i,target:Number(button.querySelector('b').textContent),rect:[r.left/box.width,1-(r.bottom-box.top)/box.height,r.right/box.width,1-(r.top-box.top)/box.height]};});})`);
          links.push(...boxes);
        }
        check();const bytes=await win.webContents.printToPDF({printBackground:true,preferCSSPageSize:true,generateTaggedPDF:true});
        const chunk=await PDFDocument.load(bytes);for(const page of await result.copyPages(chunk,chunk.getPageIndices()))result.addPage(page);
        job.done=range.appendix?total:range.end;
      }
      for(const link of links){const page=result.getPage(link.leaf),target=result.getPage(link.target),size=page.getSize();page.node.addAnnot(result.context.register(result.context.obj({Type:'Annot',Subtype:'Link',Rect:link.rect.map((n,i)=>n*(i%2?size.height:size.width)),Border:[0,0,0],Dest:[target.ref,PDFName.of('Fit')]})));}
      check();job.stage='儲存 PDF 電子書';await fs.writeFile(destination,await result.save());
    }finally{if(!win.isDestroyed())win.destroy();}
  };
}
