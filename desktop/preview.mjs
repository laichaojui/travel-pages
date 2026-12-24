import express from 'express';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { Library } from './library.mjs';

export async function startPreview() {
  const root = process.env.TRAVEL_PAGES_DATA || path.resolve('../../work/travel-pages-preview-data');
  const library = await new Library(root, path.resolve('public/assets'), path.resolve('dist/shared')).init();
  await library.seedDemo();
  const api = express(), downloads = new Map();
  api.use((req, res, next) => {
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(req.hostname)) return res.status(403).json({ error: '僅允許本機存取。' });
    if (req.headers['sec-fetch-site'] === 'cross-site' || (req.method !== 'GET' && req.headers['x-travel-pages'] !== '1')) return res.status(403).json({ error: '請由旅頁介面操作。' });
    res.setHeader('Cache-Control', 'no-store'); next();
  });
  api.post('/api/photo/:token', async (req, res) => { await library.uploadStream(req.params.token, decodeURIComponent(req.headers['x-file-name'] || ''), req); res.json({ ok: true }); });
  api.post('/api/restore-file', async (req, res) => {
    const filename = path.join(library.root, 'staging', randomUUID() + '.zip'); let size = 0;
    try { await pipeline(req, new Transform({ transform(chunk, enc, cb) { size += chunk.length; cb(size > 30 * 1024 ** 3 ? new Error('備份檔案超過 30 GB。') : null, chunk); } }), createWriteStream(filename, { flags: 'wx' })); const book = await library.restore(filename); res.json(book); } finally { await fs.rm(filename, { force: true }); }
  });
  api.post('/api/frame/:slot',express.raw({type:'application/octet-stream',limit:'100mb'}),async(req,res)=>{const file=path.join(library.root,'staging',randomUUID()+'.image');try{await fs.writeFile(file,req.body);res.json(await library.importFrame(file,Number(req.params.slot)));}finally{await fs.rm(file,{force:true});}});
  api.use(express.json({ limit: '256mb' }));
  for(const method of ['importEffect','duplicateDesign','trashMedia','purgeMedia'])api.post('/api/'+method,async(req,res)=>res.json(await library[method](req.body)));
  api.post('/api/poster',async(req,res)=>res.json(await library.savePoster(req.body.id,req.body.data)));
  api.get('/api/list', async (req, res) => res.json(await library.list(req.query.trash === '1')));
  api.get('/api/share-status/:id', (req, res) => res.json(library.shareStatus(req.params.id)));
  api.get('/api/settings', (req, res) => res.json(library.settings()));
  api.post('/api/shelf',async(req,res)=>res.json(library.saveShelf(req.body)));
  api.get('/api/versions/:id', (req, res) => res.json(library.versions(req.params.id)));
  api.post('/api/recover', async (req, res) => res.json(await library.recover(req.body.id, req.body.revision)));
  api.get('/api/book/:id', async (req, res) => res.json(await library.get(req.params.id)));
  api.get('/api/job/:id', (req, res) => res.json(library.job(req.params.id)));
  api.get('/api/scan/:id', (req, res) => res.json(library.scanResult(req.params.id)));
  api.get('/media/:id', async (req, res) => res.sendFile(await library.media(req.params.id, req.query.size)));
  api.get('/api/download/:id', (req, res) => { const file = downloads.get(req.params.id); if (!file) return res.sendStatus(404); res.download(file.path, file.name); });
  api.post('/api/save', async (req, res) => res.json(await library.save(req.body)));
  api.post('/api/upload-session', async (req, res) => res.json({ token: await library.createUpload() }));
  api.post('/api/discard', async (req, res) => { await library.discardScan(req.body.token); res.json({ ok: true }); });
  api.post('/api/import', (req, res) => res.json(library.startImport(req.body)));
  api.post('/api/cancel', (req, res) => { library.cancelJob(req.body.jobId); res.json({ ok: true }); });
  api.post('/api/trash', async (req, res) => res.json(await library.trash(req.body.id, req.body.restore)));
  api.post('/api/backup', async (req, res) => { const id = randomUUID(), destination = path.join(library.root, 'staging', id + '.zip'); const result = await library.backup(req.body.id, destination, { share: req.body.purpose === 'share', web: req.body.purpose === 'web-share' }); downloads.set(id, { path: destination, name: '旅行書-' + new Date().toISOString().slice(0, 10) + '.zip' }); res.json({ ...result, download: '/api/download/' + id }); });
  api.use((err, req, res, next) => { console.error(err.message); if (!res.headersSent) res.status(400).json({ error: err.type === 'entity.too.large' ? '檔案太大，單張上限 100 MB。' : err.message }); });
  return { api, library };
}
