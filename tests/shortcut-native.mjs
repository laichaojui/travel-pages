import {app,shell} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createDesktopShortcut,shortcutTarget} from '../desktop/shortcut.mjs';
const root=await fs.mkdtemp(path.resolve('../../work/shortcut-test-'));
app.setPath('userData',path.join(root,'Electron'));
app.whenReady().then(async()=>{
 try{
  const target=path.join(root,'旅頁.exe');await fs.writeFile(target,'test only');
  if(shortcutTarget({PORTABLE_EXECUTABLE_FILE:target},'C:/Temp/Travel Pages.exe')!==target)throw Error('Portable launcher not used');
  const result=await createDesktopShortcut({shell,target,desktop:root,iconSource:path.resolve('build/travel-pages.ico'),iconFolder:path.join(root,'icon')});
  const link=shell.readShortcutLink(result.path);if(link.target!==target||link.icon!==path.join(root,'icon/旅頁.ico'))throw Error('Shortcut target/icon incorrect');
  console.log('Native desktop shortcut target and custom icon passed');app.exit(0);
 }catch(e){console.error(e);app.exit(1);}
});
