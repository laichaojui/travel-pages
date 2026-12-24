import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {JSDOM,VirtualConsole} from 'jsdom';
test('map editor previews without saving, cancels, then applies confirmed map and shifted contents',async()=>{
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'https://example.test',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc}),w=dom.window,d=w.document;
 const book={id:'book',title:'地圖旅行',revision:1,photos:[{id:'a',name:'a.jpg',kind:'image',width:320,height:240}],coverId:'a',pages:[{id:'page',title:'雅典',photoIds:['a'],layout:'duo'}]};
 let saved=0;
 w.structuredClone=structuredClone;w.ResizeObserver=class{constructor(fn){this.fn=fn;}observe(){this.fn([{contentRect:{width:1200,height:800}}]);}disconnect(){}};
 w.HTMLElement.prototype.getBoundingClientRect=()=>({x:0,y:0,left:0,top:0,right:1200,bottom:800,width:1200,height:800});w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 w.travel={desktop:true,media:id=>'media/'+id+'.jpg',list:async()=>[structuredClone(book)],get:async()=>structuredClone(book),settings:async()=>({shelfDecorations:{frames:[]}}),onCloseRequest:()=>()=>{},save:async b=>{saved++;Object.assign(book,structuredClone(b));return b;},scanMap:async()=>({travelMap:{enabled:true,points:[{id:'stop-0',label:'雅典',latitude:37.98,longitude:23.72,photoIds:['a'],pageId:'page',source:'gps'}]},located:1,missing:0,failed:0}),mapStatus:async()=>null,cancelMap:async()=>({ok:true})};
 const wait=async fn=>{for(let i=0;i<400;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}assert.fail('UI timeout '+d.body.textContent.slice(-1000));};
 const button=text=>[...d.querySelectorAll('button')].find(n=>n.textContent.trim()===text),menu=()=>d.querySelector('[aria-label="更多選項"]').click();
 try{
  const html=await fs.readFile('dist/client/index.html','utf8'),script=html.match(/src="\.\/([^\"]+\.js)"/)[1];w.eval(await fs.readFile('dist/client/'+script,'utf8'));
  await wait(()=>d.querySelector('[aria-label="打開旅行書：地圖旅行"]'));d.querySelector('[aria-label="打開旅行書：地圖旅行"]').click();await wait(()=>button('翻開旅行書'));
  menu();await wait(()=>button('城市總覽地圖'));button('城市總覽地圖').click();await wait(()=>button('從照片整理城市'));button('從照片整理城市').click();await wait(()=>d.querySelector('.map-editor-preview circle'));assert.equal(saved,0);assert.equal(d.querySelectorAll('.city-map-editor input[type=number]').length,0);assert.ok(!d.querySelector('.city-map-editor').textContent.includes('37.98'));button('取消，不變更書本').click();assert.equal(book.travelMap,undefined);
  menu();await wait(()=>button('城市總覽地圖'));button('城市總覽地圖').click();await wait(()=>button('從照片整理城市'));button('從照片整理城市').click();await wait(()=>d.querySelector('.map-editor-preview circle'));button('套用到這本書').click();await wait(()=>saved===1);assert.equal(book.travelMap.points.length,1);assert.equal(d.querySelectorAll('.journey-map-face').length,2);
  const protectedContent=JSON.stringify({title:book.title,photos:book.photos,pages:book.pages});
  menu();await wait(()=>button('城市總覽地圖'));button('城市總覽地圖').click();await wait(()=>d.querySelector('.city-search input'));
  const search=async query=>{const input=d.querySelector('.city-search input');Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(input,query);input.dispatchEvent(new w.Event('input',{bubbles:true}));await wait(()=>d.querySelector('.city-search-results button'));};
  await search('洛杉磯');d.querySelector('.city-search-results button').click();await wait(()=>!d.querySelector('.city-search-results'));
  await search('Los Angeles');d.querySelector('.city-search-results button').click();await wait(()=>!d.querySelector('.city-search-results'));
  assert.equal(d.querySelectorAll('.map-stop-editor').length,2);assert.ok(d.querySelector('.city-map-editor').textContent.includes('美國 › 加州 › 洛杉磯'));
  button('套用到這本書').click();await wait(()=>saved===2);assert.equal(book.travelMap.points.length,2);assert.equal(book.travelMap.mode,'cities');assert.equal(JSON.stringify({title:book.title,photos:book.photos,pages:book.pages}),protectedContent);
  assert.equal(errors.length,0,errors.join('\n'));
 }finally{w.close();}
});
