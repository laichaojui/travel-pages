import fs from 'node:fs/promises';
import path from 'node:path';

export async function sharedReaderFiles(book, readerFolder, imageFolder) {
  const data = JSON.stringify(book).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>旅頁 · 分享旅行書</title><link rel="stylesheet" href="reader.css"></head><body><div id="root"></div>
<script>window.sharedBook=${data};
const photos=new Map(window.sharedBook.photos.map(p=>[p.id,p]));
window.sharedBook.photos.forEach(p=>{p.posterReady=true;p.offline=false;p.effectAvailable=!!p.effectSha;});
window.travel={desktop:false,media(id,size='preview'){const p=photos.get(id);if(!p)return '';return size==='effect'&&p.effectSha?'effects/'+p.id+'.webp':size==='original'||size==='playback'?'media/'+p.id+p.ext:'thumbs/'+p.id+'.webp';}};
</script><script defer src="reader.js"></script></body></html>`;
  const css = (await fs.readFile(path.join(readerFolder, 'reader.css'), 'utf8')).replace(/(["'(])\/assets\//g, '$1assets/');
  const fontNames = await fs.readdir(path.join(readerFolder, 'fonts')).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const fonts = await Promise.all(fontNames.filter(name => /\.woff2?$/.test(name)).map(async name => ({
    path: 'fonts/' + name, data: await fs.readFile(path.join(readerFolder, 'fonts', name))
  })));
  const licenseNames = await fs.readdir(path.join(readerFolder, 'licenses'));
  const licenses = await Promise.all(licenseNames.filter(name => name.endsWith('.txt')).map(async name => ({
    path: 'licenses/' + name, data: await fs.readFile(path.join(readerFolder, 'licenses', name))
  })));
  return [
    { path: 'index.html', data: Buffer.from(html) },
    { path: 'reader.css', data: Buffer.from(css) },
    { path: 'reader.js', data: await fs.readFile(path.join(readerFolder, 'reader.js')) },
    ...fonts,
    ...licenses,
    { path: 'assets/cover-linen.png', data: await fs.readFile(path.join(imageFolder, 'cover-linen.png')) },
    { path: '開啟方式.txt', data: Buffer.from('請先將整個 ZIP 解壓縮，再用 Chrome 或 Edge 開啟 index.html。\r\n照片、影片、字型與閱讀程式都存放在解壓縮資料夾中，請保留完整資料夾。\r\n影片已提供 H.264／AAC 相容播放副本。\r\n手機會自動顯示單頁，可左右滑動、點目錄跳章節及放大照片。\r\n手機點連結閱讀時，請將整個資料夾放到可提供靜態網頁的 HTTPS 空間，再傳送網站網址。\r\n') }
  ];
}
