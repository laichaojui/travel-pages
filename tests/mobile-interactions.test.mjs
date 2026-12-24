import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';

test('built mobile reader supports swipes, chapter jumps, original-photo pinch zoom and inline video', async () => {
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
  const settle = async predicate => {
    for (let count = 0; count < 200; count++) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('reader did not reach expected state');
  };
  const button = text => [...window.document.querySelectorAll('button')].find(node => node.textContent.trim() === text);
  const label = () => window.document.querySelector('.mobile-page-navigation span')?.textContent;
  const pointer = (node, type, x, y, id = 1) => {
    const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
    Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: 'touch' } });
    node.dispatchEvent(event);
  };
  try {
    window.eval(await fs.readFile('dist/shared/reader.js', 'utf8'));
    await settle(() => label() === '封面');
    assert.ok(window.document.querySelector('.single-page'));
    button('下一頁 →').click(); await settle(() => label()?.includes('第 1 頁'));
    button('首頁').click(); await settle(() => label()?.includes('第 5 頁'));
    const stage = window.document.querySelector('.mobile-leaf-stage');
    pointer(window.document.querySelector('.mobile-book-page .kind-image'), 'pointerdown', 300, 200); pointer(stage, 'pointerup', 80, 205);
    await settle(() => label()?.includes('第 6 頁'));
    window.document.querySelector('.mobile-book-page .kind-image').click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(window.document.querySelector('.original-photo-viewer'), null, 'a swipe must not also open a photo');
    window.document.querySelector('.mobile-book-page .kind-image').click();
    await settle(() => window.document.querySelector('.original-photo-viewer'));
    const image = window.document.querySelector('.original-photo-canvas img');
    Object.defineProperties(image, { naturalWidth: { value: 1600 }, naturalHeight: { value: 1000 } });
    image.dispatchEvent(new window.Event('load'));
    await settle(() => !button('原圖 100%').disabled);
    button('原圖 100%').click(); await settle(() => image.style.width === '1600px');
    const viewport = window.document.querySelector('.original-photo-viewport');
    pointer(viewport, 'pointerdown', 100, 200, 1); pointer(viewport, 'pointerdown', 200, 200, 2);
    pointer(viewport, 'pointermove', 300, 200, 2);
    await settle(() => image.style.width === '3200px');
    pointer(viewport, 'pointerup', 300, 200, 2); pointer(viewport, 'pointerup', 100, 200, 1);
    button('返回旅行書').click(); await settle(() => !window.document.querySelector('.original-photo-viewer'));
    assert.ok(label().includes('第 6 頁'));
    button('切換雙頁').click();
    await settle(() => window.document.querySelector('.physical-pagination')?.textContent.includes('5–6'));
    button('切換單頁').click(); await settle(() => label()?.includes('第 6 頁'));
    button('目錄').click(); await settle(() => window.document.querySelector('.mobile-contents'));
    [...window.document.querySelectorAll('.mobile-contents nav button')].find(node => node.textContent.includes('城市漫步')).click();
    await settle(() => label()?.includes('第 7 頁'));
    assert.equal(window.document.querySelector('.mobile-contents'), null);
    button('最後一頁').click(); await settle(() => label()?.includes('第 10 頁'));
    assert.ok(window.document.querySelector('.mobile-book-page').textContent.includes('最後一頁的心得'));
    window.document.querySelector('.mobile-book-page .kind-video').click();
    await settle(() => window.document.querySelector('.shared-media video'));
    const video = window.document.querySelector('.shared-media video');
    assert.ok(video.controls); assert.ok(video.playsInline); assert.equal(video.autoplay, false);
    button('關閉影片或聲音').click(); await settle(() => !window.document.querySelector('.shared-media'));
    assert.ok(label().includes('第 10 頁'));
    button('首頁').click(); await settle(() => label()?.includes('第 5 頁'));
    const currentStage = window.document.querySelector('.mobile-leaf-stage');
    pointer(currentStage, 'pointerdown', 150, 100); pointer(currentStage, 'pointerup', 155, 350);
    assert.ok(label().includes('第 5 頁'), 'vertical scrolling must not turn a page');
    assert.deepEqual(errors, []);
  } finally { window.close(); }
});
