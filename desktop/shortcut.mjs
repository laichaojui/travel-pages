import fs from 'node:fs/promises';
import path from 'node:path';

export function shortcutTarget(environment,executable){
  const target=environment.PORTABLE_EXECUTABLE_FILE||executable;
  if(!path.isAbsolute(target)||!target.toLowerCase().endsWith('.exe'))throw Error('找不到旅頁啟動檔，請由正式 Windows 版建立捷徑。');
  return path.resolve(target);
}
export async function createDesktopShortcut({shell,target,desktop,iconSource,iconFolder}){
  await fs.access(target);await fs.mkdir(iconFolder,{recursive:true});
  const icon=path.join(iconFolder,'旅頁.ico');await fs.copyFile(iconSource,icon);
  const file=path.join(desktop,'旅頁.lnk');
  if(!shell.writeShortcutLink(file,'create',{target,cwd:path.dirname(target),description:'旅頁 · 本機旅行照片書',icon,iconIndex:0,appUserModelId:'com.travelpages.desktop'}))throw Error('無法建立桌面捷徑，請確認桌面資料夾可以寫入。');
  return {path:file,target};
}
