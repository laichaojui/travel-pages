import {app,shell} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import nativeFs from 'original-fs';
const disk=nativeFs.promises;
import {createDesktopShortcut} from '../desktop/shortcut.mjs';
const source=path.resolve(process.argv[2]||'');
app.disableHardwareAcceleration();
app.setPath('userData',path.resolve('../../work/direct-install-helper'));
const hash=async file=>{const h=createHash('sha256');for await(const bytes of nativeFs.createReadStream(file))h.update(bytes);return h.digest('hex');};
app.whenReady().then(async()=>{
 try{
  const pkg=JSON.parse(await fs.readFile(path.join(source,'resources/app.asar/package.json'),'utf8'));
  if(pkg.name!=='travel-pages'||!/^\d+\.\d+\.\d+$/.test(pkg.version))throw Error('不是可辨識的旅頁 Windows 成品。');
  const programRoot=path.join(process.env.LOCALAPPDATA,'Programs/TravelPages'),target=path.join(programRoot,'app-'+pkg.version);
  if(!path.resolve(target).toLowerCase().startsWith(path.resolve(programRoot).toLowerCase()+path.sep))throw Error('安裝路徑無效。');
  const files=[];async function walk(dir,relative=''){for(const entry of await disk.readdir(dir,{withFileTypes:true})){const name=path.join(relative,entry.name);if(entry.isSymbolicLink())throw Error('安裝來源不可包含符號連結。');if(entry.isDirectory())await walk(path.join(dir,entry.name),name);else files.push(name);}}await walk(source);
  await fs.mkdir(target,{recursive:true});
  for(const file of files){const from=path.join(source,file),to=path.join(target,file);if(await disk.stat(to).then(s=>s.isFile()).catch(()=>false)&&await hash(from)===await hash(to))continue;await fs.mkdir(path.dirname(to),{recursive:true});await disk.copyFile(from,to);if(await hash(from)!==await hash(to))throw Error('安裝核對失敗：'+file);}
  const desktop=app.getPath('desktop'),shortcut=path.join(desktop,'旅頁.lnk');let previous=null;try{previous=shell.readShortcutLink(shortcut).target;}catch{}
  const result=await createDesktopShortcut({shell,target:path.join(target,'Travel Pages.exe'),desktop,iconSource:path.join(target,'resources/travel-pages.ico'),iconFolder:path.join(app.getPath('appData'),'TravelPages')});
  if(shell.readShortcutLink(result.path).target!==result.target)throw Error('桌面捷徑核對失敗。');
  const record={...result,version:pkg.version,previous,verifiedFiles:files.length,unpackOnLaunch:false};
  if(process.argv.includes('--open'))record.openResult=await shell.openPath(result.path);
  await fs.writeFile('../../work/direct-install-result.json',JSON.stringify(record,null,2));console.log(JSON.stringify(record));app.exit(0);
 }catch(e){console.error(e);app.exit(1);}
});
