import { app, BrowserWindow } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const runtime=process.env.TRAVEL_PAGES_TEST_ASAR||path.resolve('.');
const {Library,hashFile}=await import(pathToFileURL(path.join(runtime,'desktop/library.mjs')).href);
const {exportEbook}=await import(pathToFileURL(path.join(runtime,'desktop/ebook.mjs')).href);
const {pdfRenderer}=await import(pathToFileURL(path.join(runtime,'desktop/pdf-export.mjs')).href);
import { PDFDocument } from 'pdf-lib';
const base=path.resolve('../..'),fixture=JSON.parse(await fs.readFile(path.join(base,'work/v049-ebook-fixture.json'),'utf8'));
app.setPath('userData',path.join(fixture.root,'ElectronTest'));
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
  let lib;
  try{
    lib=await new Library(path.join(fixture.root,'Library'),path.join(runtime,process.env.TRAVEL_PAGES_TEST_ASAR?'dist/client/assets':'public/assets'),path.join(runtime,'dist/shared')).init();
    const output=path.join(fixture.root,'旅行.pdf');
    const result=await exportEbook(lib,fixture.bookId,output,'pdf',pdfRenderer(BrowserWindow,lib.sharedAssets,lib.assets));
    const pdf=await PDFDocument.load(await fs.readFile(output));
    if(pdf.getPageCount()<34)throw Error('PDF pages missing');
    if(JSON.stringify(lib.raw(fixture.bookId))!==fixture.before||await hashFile(fixture.original)!==fixture.sha)throw Error('Original changed');
    await fs.writeFile(path.join(base,'work/v049-native-pdf-result.json'),JSON.stringify({...result,pages:pdf.getPageCount(),sourcePreserved:true}));
    console.log('Native PDF export passed',pdf.getPageCount(),'pages',result.bytes,'bytes');
    lib.close();app.exit(0);
  }catch(e){console.error(e);lib?.close();app.exit(1);}
});
