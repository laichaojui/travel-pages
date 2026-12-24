import {app} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const runtime=process.env.TRAVEL_PAGES_TEST_ASAR||path.resolve('.');
const {Library,hashFile}=await import(pathToFileURL(path.join(runtime,'desktop/library.mjs')).href);
const {reorderPreview,reorderBook}=await import(pathToFileURL(path.join(runtime,'desktop/reorder.mjs')).href);
const fixture=JSON.parse(await fs.readFile('../../work/v0415-chronology-fixture.json','utf8'));
app.disableHardwareAcceleration();app.setPath('userData',path.join(fixture.root,'ReorderNative-'+process.pid));
app.whenReady().then(async()=>{
 let lib;
 try{
  lib=await new Library(path.join(fixture.root,'Library'),path.join(runtime,'dist/client/assets'),path.join(runtime,'dist/shared')).init();
  const source=lib.raw(fixture.bookId),before=JSON.stringify(source),preview=reorderPreview(lib,source.id,4);if(preview.count!==4)throw Error('Wrong preview count');
  const copy=await reorderBook(lib,{bookId:source.id,revision:source.revision,perSpread:4},hashFile);
  if(copy.id===source.id||JSON.stringify(lib.raw(source.id))!==before||copy.photos[0].name!=='20261201_080000.jpg')throw Error('Native reorder failed');
  if(!copy.pages.some(p=>p.note===source.pages[0].note))throw Error('Notes lost');
  await fs.writeFile('../../work/v0415-native-result.json',JSON.stringify({sourcePreserved:true,notesPreserved:true,preview,copyId:copy.id}));
  console.log('Native packaged chronological-copy export passed');lib.close();app.exit(0);
 }catch(e){console.error(e);lib?.close();app.exit(1);}
});
