import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';

test('mobile map and shifted contents navigate to the correct physical leaf', async () => {
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://reader.example.test/book/index.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console
  });
  const { window } = dom;
  const photos = [
    { id: 'photo-a', name: '花園.jpg', kind: 'image', ext: '.jpg', width: 1600, height: 1000 },
    { id: 'video-a', name: '影片.mp4', kind: 'video', ext: '.mp4', posterReady: true },
    { id: 'photo-b', name: '街景.jpg', kind: 'image', ext: '.jpg', width: 1600, height: 1000 },
    { id: 'photo-c', name: '風景.jpg', kind: 'image', ext: '.jpg', width: 1600, height: 1000 }
  ];
  const chapters = ['花園與街景', '城市漫步', '旅行影片'];
  window.sharedBook = { id: 'mobile-book', title: '手機閱讀測試', preface: '出發之前', coverId: 'photo-a', chapterMode: 'manual', photos,
    pages: chapters.map((title, index) => ({ id: 'page-' + index, title, chapterTitle: title, chapterStart: true, layout: 'duo',
      photoIds: photos.map(photo => photo.id), note: index === 2 ? '最後一頁的心得' : '', noteMode: 'auto' })) };
  window.sharedBook.travelMap={enabled:true,mode:'cities',points:[{id:'stop',label:'洛杉磯',country:'美國',countryCode:'US',region:'加州',regionCode:'CA',cityId:'5368361',latitude:34.0522,longitude:-118.2437,photoIds:['photo-a'],pageId:'page-0',source:'manual'}]};
  window.travel = { desktop: false, media: (id, size = 'preview') => 'media/' + id + (size === 'preview' ? '.webp' : '.jpg') };
  window.matchMedia = query => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} });
  window.ResizeObserver = class {
    constructor(callback) { this.callback = callback; }
    observe() { this.callback([{ contentRect: { width: 390, height: 600 } }]); }
    disconnect() {}
  };
  window.HTMLElement.prototype.setPointerCapture = function () {};
  window.HTMLElement.prototype.hasPointerCapture = function () { return false; };
  window.HTMLElement.prototype.releasePointerCapture = function () {};
  window.HTMLElement.prototype.getBoundingClientRect = function () {
    return { x: 0, y: 0, left: 0, top: 0, right: 390, bottom: 600, width: 390, height: 600, toJSON() {} };
  };
  const settle=async fn=>{for(let i=0;i<300;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}assert.fail('Map navigation timeout');};
  const button=text=>[...window.document.querySelectorAll('button')].find(n=>n.textContent.trim()===text);
  const label=()=>window.document.querySelector('.mobile-page-navigation span')?.textContent;
  try{
    window.eval(await fs.readFile('dist/shared/reader.js','utf8'));
    await settle(()=>label()==='封面');
    for(let i=1;i<=4;i++){button('下一頁 →').click();await settle(()=>label()?.startsWith('第 '+i+' 頁'));if(i===3){assert.ok(window.document.querySelector('.journey-map-face svg'));assert.ok(window.document.querySelector('.atlas-country[data-country=US]'));assert.ok(window.document.querySelector('.atlas-region[data-region="US-CA"]'));}if(i===4){assert.ok(window.document.querySelector('.journey-map-stops').textContent.includes('美國 › 加州'));assert.ok(!window.document.querySelector('.journey-map-stops').textContent.includes('37.98'));}}
    window.document.querySelector('.journey-map-stops button').click();await settle(()=>label()?.startsWith('第 7 頁'));
    button('目錄').click();await settle(()=>window.document.querySelector('.mobile-contents'));
    [...window.document.querySelectorAll('.mobile-contents button')].find(n=>n.textContent.includes('書內目錄')).click();await settle(()=>label()?.startsWith('第 5 頁'));
    assert.ok(window.document.querySelector('.printed-toc b').textContent==='7');
    button('首頁').click();await settle(()=>label()?.startsWith('第 7 頁'));
    assert.deepEqual(errors,[]);
  }finally{window.close();}
});
