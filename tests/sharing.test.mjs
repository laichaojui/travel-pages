import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import yauzl from 'yauzl';
import { Library, hashFile } from '../desktop/library.mjs';
import { readerSize } from '../src/reader-size.js';

test('fit reader grows on a wide screen and keeps pages inside available space', () => {
  assert.ok(readerSize(3440, 1200).width > 610);
  assert.equal(readerSize(3440, 1200, 'standard').width, 610);
  for (const [width, height] of [[3440,1200],[1920,800],[1000,550],[400,400],[300,200]]) {
    const size = readerSize(width, height);
    assert.ok(size.width * 2 <= width);
    assert.ok(size.height <= height);
    assert.ok(Math.abs(size.width / size.height - 0.71) < 0.01);
  }
});

function zipEntries(file) {
  return new Promise((resolve, reject) => {
    yauzl.open(file, { lazyEntries: true }, (error, zip) => {
      if (error) return reject(error);
      const entries = new Map();
      zip.on('error', reject); zip.on('end', () => resolve(entries));
      zip.on('entry', entry => zip.openReadStream(entry, (error, stream) => {
        if (error) return reject(error);
        const chunks = []; stream.on('error', reject); stream.on('data', chunk => chunks.push(chunk));
        stream.on('end', () => { entries.set(entry.fileName, Buffer.concat(chunks)); zip.readEntry(); });
      }));
      zip.readEntry();
    });
  });
}

test('app and standalone web shares preserve the source book and omit trashed photos', async () => {
  const root = await fs.mkdtemp(path.resolve('../../work/sharing-test-'));
  const source = path.join(root, 'source'); await fs.mkdir(source);
  await sharp({ create: { width: 1600, height: 1000, channels: 3, background: '#59734e' } }).png().toFile(path.join(source, '原照.png'));
  await sharp({ create: { width: 100, height: 100, channels: 3, background: '#d6bf97' } }).png().toFile(path.join(source, '回收照片.png'));
  const lib = await new Library(path.join(root, 'library'), path.resolve('public/assets'), path.resolve('dist/shared')).init();
  try {
    const scan = await lib.scanFolder(source);
    const { jobId } = lib.startImport({ token: scan.token, selected: scan.files.map(f => f.id), title: '分享 </script> 測試', mode: 'copy', sort: 'name' });
    while (lib.job(jobId).status === 'running') await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(lib.job(jobId).status, 'complete');
    const id = lib.job(jobId).bookId;
    let book = lib.raw(id); book.preface = '旅行導讀'; book.pages[0].note = '保留心得'; lib.put(book);
    const trashedId = book.photos.find(photo => photo.name === '回收照片.png').id;
    await lib.trashMedia({ bookId: id, revision: book.revision, photoIds: [trashedId] });
    const before = JSON.stringify(lib.raw(id));
    const originalHash = await hashFile(path.join(source, '原照.png'));
    const appZip = path.join(root, 'app.zip'); await lib.backup(id, appZip, { share: true });
    const restored = await lib.restore(appZip);
    assert.equal(restored.photos.length, 1); assert.equal(restored.preface, '旅行導讀'); assert.equal(restored.pages[0].note, '保留心得');
    const webZip = path.join(root, 'web.zip'); await lib.backup(id, webZip, { web: true });
    const files = await zipEntries(webZip);
    assert.ok(files.has('reader.js')); assert.ok(files.has('reader.css')); assert.ok(files.has('index.html'));
    assert.ok(files.has('licenses/fontsource-noto-serif-tc.txt'));
    const css = files.get('reader.css').toString();
    assert.ok(files.get('reader.css').length < 500000, 'mobile readers must not load every font inside the initial stylesheet');
    const fontPaths = [...css.matchAll(/url\(["']?([^\s)"']+\.woff2?)["']?\)/g)].map(match => match[1].replace(/^\.\//, ''));
    assert.ok(fontPaths.length > 0);
    for (const fontPath of fontPaths) assert.ok(files.has(fontPath), 'missing offline font ' + fontPath);
    assert.ok(files.get('index.html').toString().includes('\\u003c/script>'));
    assert.ok(!files.get('index.html').toString().includes('分享 </script>'));
    assert.ok(!files.has('manifest.json'));
    assert.ok(![...files.keys()].some(name => name.includes(trashedId)));
    const extracted = path.join(root, 'web-reader'); await fs.mkdir(extracted);
    for (const [name, data] of files) { const target = path.join(extracted, name); await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, data); }
    assert.equal(JSON.stringify(lib.raw(id)), before);
    assert.equal(await hashFile(path.join(source, '原照.png')), originalHash);
    console.log('Standalone reader fixture', extracted);
  } finally { lib.close(); }
});
