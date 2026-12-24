import {app,shell} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const root=path.resolve('../../work'),resources=path.resolve('delivery-v0415-final/win-unpacked/resources');
const {createDesktopShortcut}=await import(pathToFileURL(path.join(resources,'app.asar/desktop/shortcut.mjs')).href);
app.disableHardwareAcceleration();
app.setPath('userData',path.join(root,'desktop-shortcut-helper'));
app.whenReady().then(async()=>{
 try{
  const source=path.resolve('delivery-v0415-final/TravelPages-0.4.15-Windows.exe'),folder=path.join(process.env.LOCALAPPDATA,'Programs/TravelPages'),target=path.join(folder,'旅頁-0.4.15.exe');
  await fs.mkdir(folder,{recursive:true});await fs.copyFile(source,target);
  const hash=buffer=>createHash('sha256').update(buffer).digest('hex');if(hash(await fs.readFile(source))!==hash(await fs.readFile(target)))throw Error('Desktop app copy mismatch');
  const result=await createDesktopShortcut({shell,target,desktop:app.getPath('desktop'),iconSource:path.join(resources,'travel-pages.ico'),iconFolder:path.join(app.getPath('appData'),'TravelPages')});
  const link=shell.readShortcutLink(result.path);if(link.target!==target)throw Error('Desktop shortcut verification failed');
  const record={...result,version:'0.4.15',icon:link.icon,verified:true};await fs.writeFile(path.join(root,'v0415-desktop-install.json'),JSON.stringify(record,null,2));console.log(JSON.stringify(record));app.exit(0);
 }catch(e){console.error(e);app.exit(1);}
});
