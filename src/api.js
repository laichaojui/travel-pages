const request = async (url, options = {}) => {
  const response = await fetch(url, { ...options, headers: { 'x-travel-pages': '1', ...options.headers } });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '操作失敗，請再試一次。');
  return result;
};
const post = (url, data) => request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
export const api = window.travel || {
  desktop: false,
  importEffect:input=>post('/api/importEffect',input),duplicateDesign:input=>post('/api/duplicateDesign',input),trashMedia:input=>post('/api/trashMedia',input),purgeMedia:input=>post('/api/purgeMedia',input),
  shareStatus: id => request('/api/share-status/' + id),
  savePoster:(id,data)=>post('/api/poster',{id,data}),
  uploadFrame:(file,slot)=>request('/api/frame/'+slot,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file}),
  list: trash => request('/api/list' + (trash ? '?trash=1' : '')),
  get: id => request('/api/book/' + id), save: doc => post('/api/save', doc), settings: () => request('/api/settings'),
  versions: id => request('/api/versions/' + id), recover: (id, revision) => post('/api/recover', { id, revision }),
  saveShelf: input=>post('/api/shelf',input),
  import: options => post('/api/import', options), job: id => request('/api/job/' + id), cancel: jobId => post('/api/cancel', { jobId }),
  discard: token => post('/api/discard', { token }), trash: (id, restore) => post('/api/trash', { id, restore }), backup: (id, purpose) => post('/api/backup', { id, purpose }),
  media: (id, size = 'preview') => '/media/' + id + '?size=' + size,
  upload: async (files, progress) => {
    const { token } = await post('/api/upload-session', {});
    try { let i = 0; for (const file of files) { await request('/api/photo/' + token, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'x-file-name': encodeURIComponent(file.webkitRelativePath || file.name) }, body: file }); progress(++i, files.length); } const result = await request('/api/scan/' + token); return { ...result, folderName: files[0]?.webkitRelativePath?.split('/')[0] || '我的旅行' }; }
    catch (e) { await post('/api/discard', { token }); throw e; }
  },
  restoreFile: file => request('/api/restore-file', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file })
};
