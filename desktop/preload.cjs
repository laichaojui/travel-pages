const { contextBridge, ipcRenderer } = require('electron');
const invoke = (method, ...args) => ipcRenderer.invoke('travel:' + method, ...args);
contextBridge.exposeInMainWorld('travel', {
  desktop: true,
  scanMap:id=>invoke('scanMap',id),mapStatus:id=>invoke('mapStatus',id),cancelMap:id=>invoke('cancelMap',id),
  reorderPreview:(id,group)=>invoke('reorderPreview',id,group),reorderBook:input=>invoke('reorderBook',input),reorderStatus:id=>invoke('reorderStatus',id),cancelReorder:id=>invoke('cancelReorder',id),
  appInfo:()=>invoke('appInfo'),createShortcut:()=>invoke('createShortcut'),
  movie:(id,options)=>invoke('movie',id,options),movieStatus:id=>invoke('movieStatus',id),cancelMovie:id=>invoke('cancelMovie',id),
  ebook:(id,format)=>invoke('ebook',id,format),ebookStatus:id=>invoke('ebookStatus',id),cancelEbook:id=>invoke('cancelEbook',id),
  importEffect:input=>invoke('importEffect',input),duplicateDesign:input=>invoke('duplicateDesign',input),trashMedia:input=>invoke('trashMedia',input),purgeMedia:input=>invoke('purgeMedia',input),
  savePoster:(id,data)=>invoke('savePoster',id,data),
  shareStatus:id=>invoke('shareStatus',id), startPlayback:id=>invoke('startPlayback',id), playbackStatus:id=>invoke('playbackStatus',id), cancelPlayback:id=>invoke('cancelPlayback',id),
  chooseFrame:slot=>invoke('chooseFrame',slot),confirmClose:()=>invoke('confirmClose'),
  onCloseRequest: callback=>{const listener=()=>callback();ipcRenderer.on('travel:close-request',listener);return()=>ipcRenderer.removeListener('travel:close-request',listener);},
  list: trash => invoke('list', trash), get: id => invoke('get', id), save: doc => invoke('save', doc), settings: () => invoke('settings'),
  versions: id => invoke('versions', id), recover: (id, revision) => invoke('recover', id, revision),
  saveShelf: input => invoke('saveShelf',input),
  chooseFolder: recursive => invoke('chooseFolder', recursive), rescan: (token, recursive) => invoke('rescan', token, recursive), discard: token => invoke('discard', token),
  import: opts => invoke('import', opts), job: id => invoke('job', id), cancel: id => invoke('cancel', id), trash: (id, restore) => invoke('trash', id, restore),
  backup: (id,purpose) => invoke('backup', id, purpose), restore: () => invoke('restore'), relink: id => invoke('relink', id), showFolder: () => invoke('showFolder'),
  media: (id, size = 'preview') => 'travel-media://photo/' + encodeURIComponent(id) + '?size=' + size
});
