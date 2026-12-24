import {scanMap} from './journey-map.mjs';
import { app, BrowserWindow, ipcMain, dialog, protocol, net, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { Library, hashFile } from './library.mjs';
import {reorderPreview,reorderBook} from './reorder.mjs';
import { exportEbook } from './ebook.mjs';
import {exportMovie} from './movie-export.mjs';
import {createDesktopShortcut,shortcutTarget} from './shortcut.mjs';
import { pdfRenderer } from './pdf-export.mjs';
import { localMediaResponse } from './media.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
protocol.registerSchemesAsPrivileged([{ scheme: 'travel-media', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled:true } }]);
app.setName('旅頁');
app.setPath('userData', process.env.TRAVEL_PAGES_DATA ? path.resolve(process.env.TRAVEL_PAGES_DATA) : path.join(app.getPath('appData'), 'TravelPages'));
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); } else {
  let window, library, allowClose=false;
  app.on('will-quit',()=>{for(const job of library?.movieJobs?.values()||[]){job.cancelled=true;job.child?.kill();}});
  app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); } });
  app.whenReady().then(async () => {
  try {
    const configFile = path.join(app.getPath('appData'), 'TravelPages', 'storage.json');
    const config = process.env.TRAVEL_PAGES_DATA ? {} : await fs.readFile(configFile, 'utf8').then(JSON.parse).catch(() => ({}));
    library = await new Library(config.libraryRoot ? path.resolve(config.libraryRoot) : path.join(app.getPath('userData'), 'Library'), path.join(here, '../dist/client/assets')).init();
    // Image assets are copied to dist/client/assets by Vite's public directory.
    await library.seedDemo();
    protocol.handle('travel-media', async req => {
      try { const url = new URL(req.url); if (url.hostname !== 'photo') return new Response('Not found', { status: 404 }); return localMediaResponse(await library.media(decodeURIComponent(url.pathname.slice(1)), url.searchParams.get('size')), req); } catch { return new Response('Not found', { status: 404 }); }
    });
    const makeShortcut=()=>createDesktopShortcut({shell,target:shortcutTarget(process.env,process.execPath),desktop:app.getPath('desktop'),iconSource:path.join(process.resourcesPath,'travel-pages.ico'),iconFolder:app.getPath('userData')});
    const methods = {
      scanMap:id=>scanMap(library,id),mapStatus:id=>{const j=library.mapJobs?.get(id);return j?{status:j.status,done:j.done,total:j.total,name:j.name}:null;},cancelMap:id=>{const j=library.mapJobs?.get(id);if(j)j.cancelled=true;return {ok:true};},
      reorderPreview:(id,group)=>reorderPreview(library,id,group),reorderBook:input=>reorderBook(library,input,hashFile),reorderStatus:id=>{const j=library.reorderJobs?.get(id);return j?{status:j.status,stage:j.stage,done:j.done,total:j.total,name:j.name,error:j.error}:null;},cancelReorder:id=>{const j=library.reorderJobs?.get(id);if(j?.status==='running')j.cancelled=true;return{ok:true};},
      appInfo:()=>({version:app.getVersion()}),createShortcut:makeShortcut,
      list: trash => library.list(trash), get: id => library.get(id), save: doc => library.save(doc), settings: () => library.settings(),
      versions: id => library.versions(id), recover: (id, revision) => library.recover(id, revision),
      importEffect:input=>library.importEffect(input), duplicateDesign:input=>library.duplicateDesign(input), trashMedia:input=>library.trashMedia(input), purgeMedia:input=>library.purgeMedia(input),
      savePoster:(id,data)=>library.savePoster(id,data),
      movieStatus:id=>{const j=library.movieJobs?.get(id);return j?{status:j.status,stage:j.stage,done:j.done,total:j.total,name:j.name,seconds:j.seconds,error:j.error}:null;},
      cancelMovie:id=>{const j=library.movieJobs?.get(id);if(j?.status==='running')j.cancel();return{ok:true};},
      movie:async(id,options)=>{const book=library.raw(id);const result=await dialog.showSaveDialog(window,{title:'匯出翻書 MP4 影片',defaultPath:book.title.replace(/[<>:"/\\|?*]/g,'_')+'-翻書影片.mp4',filters:[{name:'MP4 影片',extensions:['mp4']}]});return result.canceled?null:exportMovie(library,id,result.filePath,options,BrowserWindow);},
      ebookStatus:id=>{const j=library.ebookJobs?.get(id);return j?{status:j.status,stage:j.stage,done:j.done,total:j.total,name:j.name,error:j.error}:null;},
      cancelEbook:id=>{const j=library.ebookJobs?.get(id);if(j?.status==='running')j.cancelled=true;return {ok:true};},
      ebook:async(id,format)=>{if(!['pdf','epub'].includes(format))throw Error('不支援的電子書格式。');const book=library.raw(id);const result=await dialog.showSaveDialog(window,{title:'匯出 '+format.toUpperCase()+' 電子書',defaultPath:book.title.replace(/[<>:"/\\|?*]/g,'_')+'.'+format,filters:[{name:format.toUpperCase()+' 電子書',extensions:[format]}]});return result.canceled?null:exportEbook(library,id,result.filePath,format,pdfRenderer(BrowserWindow,library.sharedAssets,library.assets));},
      shareStatus:id=>library.shareStatus(id), startPlayback:id=>library.startPlayback(id), playbackStatus:id=>library.playbackStatus(id), cancelPlayback:id=>library.cancelPlayback(id),
      confirmClose: () => {allowClose=true;window.close();},
      chooseFrame: async slot => {const r=await dialog.showOpenDialog(window,{title:'從電腦選擇相框照片',properties:['openFile'],filters:[{name:'照片',extensions:['jpg','jpeg','png','webp']}]});return r.canceled?null:library.importFrame(r.filePaths[0],slot);},
      saveShelf: input => library.saveShelf(input),
      chooseFolder: async (recursive = true) => { const result = await dialog.showOpenDialog(window, { title: '選擇旅行照片／影音資料夾', properties: ['openDirectory'] }); return result.canceled ? null : library.scanFolder(result.filePaths[0], recursive); },
      rescan: async (token, recursive) => { const scan = library.scans.get(token); if (!scan) throw new Error('預覽已失效。'); const result = await library.scanFolder(scan.base, recursive); await library.discardScan(token); return result; },
      discard: token => library.discardScan(token), import: opts => library.startImport(opts), job: id => library.job(id), cancel: id => library.cancelJob(id), trash: (id, restore) => library.trash(id, restore),
      backup: async (id, purpose) => {
        const book = library.raw(id), web = purpose === 'web-share', share = purpose === 'share' || web;
        const result = await dialog.showSaveDialog(window, {
          title: web ? '匯出免安裝網頁旅行書' : share ? '匯出分享旅行書' : '完整備份旅行書',
          defaultPath: book.title.replace(/[<>:"/\\|?*]/g, '_') + (web ? '-網頁分享.zip' : share ? '-分享旅行書.zip' : '-完整備份.zip'),
          filters: [{ name: share ? '旅頁分享旅行書' : '旅頁完整備份', extensions: ['zip'] }]
        });
        return result.canceled ? null : library.backup(id, result.filePath, { share, web });
      },
      restore: async () => { const result = await dialog.showOpenDialog(window, { title: '還原旅行書（建立新副本）', properties: ['openFile'], filters: [{ name: '旅頁完整備份', extensions: ['zip'] }] }); return result.canceled ? null : library.restore(result.filePaths[0]); },
      relink: async id => { const result = await dialog.showOpenDialog(window, { title: '選擇照片的新位置（依內容核對）', properties: ['openDirectory'] }); return result.canceled ? null : library.relink(id, result.filePaths[0]); },
      showFolder: () => shell.openPath(library.root)
    };
    window = new BrowserWindow({ width: 1487, height: 1089, minWidth: 1000, minHeight: 760, title: '旅頁 · 把旅行，翻成一本書', backgroundColor: '#f4f0e8', autoHideMenuBar: true, show: true,
      webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true } });
    // Portable executables may be extracted through a Windows 8.3 path alias.
    // Pin the actual URL of our completed load instead of comparing with an ESM-normalized path.
    let resolveTrustedPage;
    const trustedPage = new Promise(resolve => { resolveTrustedPage = resolve; });
    for (const [method, handler] of Object.entries(methods)) ipcMain.handle('travel:' + method, async (event, ...args) => { const entry = await trustedPage; if (event.sender !== window.webContents || event.senderFrame?.url !== entry || event.senderFrame !== window.webContents.mainFrame) throw new Error('無法執行此操作。'); return handler(...args); });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', e => e.preventDefault());
    window.webContents.session.setPermissionRequestHandler((contents, permission, callback) => callback(false));
    window.on('close', e=>{if(!allowClose){e.preventDefault();window.webContents.send('travel:close-request');}});
    window.once('ready-to-show', () => window.show());
    await window.loadFile(path.join(here, '../dist/client/index.html'));
    resolveTrustedPage(window.webContents.getURL());
    if (process.env.TRAVEL_PAGES_VERIFY === '1') window.setTitle('旅頁 · 驗證專用書庫');
    window.show();
    app.on('before-quit', e => {if(!allowClose){e.preventDefault();window.close();}else library.close();});
    app.on('window-all-closed', () => app.quit());
  } catch (e) { dialog.showErrorBox('旅頁啟動失敗', e.message); app.quit(); }
  });
}
