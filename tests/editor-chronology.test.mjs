import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';

test('desktop editor exposes video deletion, PDF/EPUB export and visible progress cancellation',async()=>{
  const errors=[],console=new VirtualConsole();console.on('jsdomError',e=>{if(!e.message.includes('HTMLMediaElement.prototype'))errors.push(e.message);});
  const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'https://app.example.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:console});
  const w=dom.window,doc=w.document;
  const book={id:'book',title:'測試旅行',revision:1,updatedAt:new Date().toISOString(),preface:'序',coverId:'image',photos:[{id:'image',kind:'image',name:'照片.jpg',width:1200,height:800,caption:''},{id:'video',kind:'video',ext:'.mp4',name:'影片.mp4',posterReady:true,caption:''}],pages:[{id:'page',photoIds:['image','video'],layout:'duo',note:'',title:'景點'}]};
  let ebookResolve,movieResolve,exportedFormat,deleted=false,cancelled=false,movieCancelled=false,saved=null,shortcutCreated=false,reorderReject=null,reorderCancelled=false,reorderCalls=0,createdCopy=null;
  w.structuredClone=structuredClone;
  w.ResizeObserver=class{constructor(fn){this.fn=fn;}observe(){this.fn([{contentRect:{width:1200,height:800}}]);}disconnect(){}};
  w.HTMLElement.prototype.getBoundingClientRect=()=>({x:0,y:0,left:0,top:0,right:1200,bottom:800,width:1200,height:800});
  w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  w.HTMLMediaElement.prototype.load=function(){};w.HTMLMediaElement.prototype.pause=function(){};
  w.travel={desktop:true,
    reorderPreview:async(id,group)=>({count:2,spreads:group===2?2:1,notes:0,stats:{captured:1,filename:0,unknown:1},first:'照片.jpg',last:'影片.mp4'}),
    reorderBook:async input=>{assert.equal(input.perSpread,2);if(reorderCalls++===0)return new Promise((resolve,reject)=>reorderReject=reject);createdCopy={...structuredClone(book),id:'time-copy',title:'測試旅行（時間重編副本）'};return createdCopy;},reorderStatus:async()=>({status:'running',stage:'核對原始檔並建立時間重編副本',done:1,total:2,name:'照片.jpg'}),cancelReorder:async()=>{reorderCancelled=true;reorderReject(Error('已取消重新編排，原書保留。'));return{ok:true};},appInfo:async()=>({version:'0.4.11'}),createShortcut:async()=>{shortcutCreated=true;return{};},media:id=>'media/'+id+'.jpg',list:async()=>[structuredClone(book),...(createdCopy?[createdCopy]:[])],settings:async()=>({shelfDecorations:{frames:[]}}),get:async()=>structuredClone(book),onCloseRequest:()=>()=>{},
    movie:async(id,options)=>{assert.equal(options.start,1);assert.equal(options.end,1);assert.equal(options.height,720);return new Promise(resolve=>movieResolve=resolve);},movieStatus:async()=>({status:'running',stage:'拍攝與編碼翻書影片',done:1,total:5,seconds:2}),cancelMovie:async()=>{movieCancelled=true;movieResolve(null);return{ok:true};},
    save:async b=>{saved=structuredClone(b);return b;},trashMedia:async input=>{assert.deepEqual(Array.from(input.photoIds),['video']);deleted=true;return structuredClone(book);},
    ebook:async(id,format)=>{assert.equal(id,'book');exportedFormat=format;return new Promise(resolve=>ebookResolve=resolve);},
    ebookStatus:async()=>({status:'running',stage:'準備電子書圖片',done:1,total:2,name:'照片.jpg'}),cancelEbook:async()=>{cancelled=true;ebookResolve(null);return{ok:true};}};
  const settle=async fn=>{for(let i=0;i<300;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}assert.fail('UI state not reached: '+doc.body.textContent.slice(-1000));};
  const button=text=>[...doc.querySelectorAll('button')].find(n=>n.textContent.trim()===text);
  const more=()=>doc.querySelector('[aria-label="更多選項"]').click();
  try{
    const html=await fs.readFile('dist/client/index.html','utf8'),script=html.match(/src="\.\/([^\"]+\.js)"/)[1];w.eval(await fs.readFile('dist/client/'+script,'utf8'));
    await settle(()=>doc.querySelector('[aria-label="打開旅行書：測試旅行"]'));
    doc.querySelector('[aria-label="打開旅行書：測試旅行"]').click();await settle(()=>doc.querySelector('.hard-cover-face'));
    doc.querySelector('[aria-label="翻開旅行書"]').click();await settle(()=>doc.querySelector('.physical-pagination'));
    button('首頁').click();await settle(()=>doc.querySelector('.story-photo.kind-video'));
    const pageLabel=doc.querySelector('.physical-pagination span').textContent;
    doc.querySelector('[aria-label="放大完整照片：照片.jpg"]').click();await settle(()=>button('返回旅行書'));assert.equal(doc.querySelector('[aria-label="照片與備註"]'),null);button('返回旅行書').click();await settle(()=>!doc.querySelector('.original-photo-viewer'));assert.equal(doc.querySelector('.physical-pagination span').textContent,pageLabel);
    doc.querySelector('[aria-label="適配比例：照片.jpg"]').click();await settle(()=>doc.querySelector('.kind-image.fit-adaptive'));assert.equal(doc.querySelector('.physical-pagination span').textContent,pageLabel);await settle(()=>saved?.photos[0].fit==='adaptive');assert.deepEqual(saved.pages.map(p=>p.photoIds),book.pages.map(p=>p.photoIds));
    doc.querySelector('.story-photo.kind-video').click();await settle(()=>button('將這段影音移到回收區'));
    button('將這段影音移到回收區').click();await settle(()=>button('移到回收區'));button('移到回收區').click();await settle(()=>deleted);
    await settle(()=>doc.querySelector('[aria-label="管理照片與影音"]'));doc.querySelector('.modal [aria-label="關閉視窗"]').click();
    more();await settle(()=>button('匯出 PDF／EPUB 電子書'));button('匯出 PDF／EPUB 電子書').click();await settle(()=>button('匯出 PDF'));
    const select=doc.querySelector('.modal select');select.value='epub';select.dispatchEvent(new w.Event('change',{bubbles:true}));await settle(()=>button('匯出 EPUB'));
    button('匯出 EPUB').click();await settle(()=>doc.querySelector('.busy-overlay')?.textContent.includes('準備電子書圖片'));
    assert.equal(exportedFormat,'epub');button('取消匯出，保留原書').click();await settle(()=>cancelled&&!doc.querySelector('.busy-overlay'));
    doc.querySelector('.modal [aria-label="關閉視窗"]').click();more();await settle(()=>button('匯出翻書 MP4 影片'));button('匯出翻書 MP4 影片').click();await settle(()=>button('製作 MP4 影片'));button('製作 MP4 影片').click();await settle(()=>doc.querySelector('.busy-overlay')?.textContent.includes('拍攝與編碼翻書影片'));button('取消影片，保留原書').click();await settle(()=>movieCancelled&&!doc.querySelector('.busy-overlay'));
    doc.querySelector('.modal [aria-label="關閉視窗"]').click();more();await settle(()=>button('建立／更新桌面捷徑'));assert.ok(doc.querySelector('.app-version-label').textContent.includes('0.4.11'));button('建立／更新桌面捷徑').click();await settle(()=>shortcutCreated);
    more();await settle(()=>button('依時間重新自動編排'));button('依時間重新自動編排').click();await settle(()=>doc.querySelector('.modal')?.textContent.includes('拍攝時間：1'));
    const grouping=doc.querySelector('.modal select');grouping.value='2';grouping.dispatchEvent(new w.Event('change',{bubbles:true}));await settle(()=>doc.querySelector('.modal')?.textContent.includes('約 2 個內頁跨頁'));button('保留原書，建立時間重編副本').click();await settle(()=>button('取消重編，保留原書'));button('取消重編，保留原書').click();await settle(()=>reorderCancelled&&!doc.querySelector('.busy-overlay'));assert.equal(createdCopy,null);button('保留原書，建立時間重編副本').click();await settle(()=>doc.querySelector('.reader-book-name')?.textContent.includes('時間重編副本'));assert.equal(book.title,'測試旅行');
    assert.equal(errors.length,0,errors.join('\n'));
  }finally{dom.window.close();}
});
