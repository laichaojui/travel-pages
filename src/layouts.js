import {mapEnabled} from './travel-map.js';
export const PAGE_LAYOUTS = ['auto', 'journal', 'hero', 'duo', 'grid', 'editorial', 'postcard', 'portrait', 'cinema', 'minimal', 'reportage', 'showcase', 'chapter'];
export function bookStructure(book) {
  const chapters = [];
  book.pages.forEach((p, index) => {
    const key = p.date || 'undated-' + Math.floor(index / 6), previous = chapters[chapters.length - 1];
    if (!previous || (book.chapterMode === 'manual' ? p.chapterStart : previous.key !== key)) {
      const custom = p.title && !['旅行的片刻','新的旅行片刻'].includes(p.title);
      chapters.push({ key, id:p.id, index, title:p.chapterTitle || (custom ? p.title : p.date ? p.date.replaceAll('-','.') + ' · 旅行片刻' : '旅途拾光 ' + String(chapters.length + 1).padStart(2,'0')), date:p.date || '' });
    }
  });
  const tocLeaves = Math.max(2, Math.ceil(chapters.length / 24 / 2) * 2), mapLeaves=mapEnabled(book)?2:0, tocStart=3+mapLeaves, bodyStart = tocStart + tocLeaves, totalPages = book.pages.length * 2 + tocLeaves + 2 + mapLeaves;
  return { chapters:chapters.map(c=>({...c,page:bodyStart + c.index * 2})), mapLeaves, tocStart, tocLeaves, bodyStart, totalPages, totalSheets:totalPages + 2, backIndex:totalPages + 1 };
}
export const layoutOptions = [
  { id: 'minimal', name:'極簡攝影誌', detail:'主圖、留白與少量精選細節' },
  { id: 'reportage', name:'旅遊報導', detail:'清楚的標題層級、主次照片與短文' },
  { id: 'showcase', name:'3D 精選頁', detail:'精選主圖與出框效果，搭配旅行細節' },
  { id: 'chapter', name:'章節開場', detail:'一張代表照片，展開一段新的故事' },
  { id: 'auto', name: '自動設計', detail: '依橫直比例與頁序變化，全書不再一成不變' },
  { id: 'hero', name: '風景大圖', detail: '留一整頁，給最想記住的風景' },
  { id: 'portrait', name: '直式特寫', detail: '直式主角，搭配留白與旅行隨筆' },
  { id: 'editorial', name: '攝影誌', detail: '大照片、細節與文字交錯編排' },
  { id: 'postcard', name: '旅行明信片', detail: '帶相框的錯落照片與短箋' },
  { id: 'duo', name: '雙圖對話', detail: '兩頁各有一個旅行片刻' },
  { id: 'grid', name: '四格收藏', detail: '整齊收藏幾張喜歡的畫面' },
  { id: 'journal', name: '照片與手記', detail: '一張主圖、兩張細節與旅行心得' },
  { id: 'cinema', name: '影音故事', detail: '影片、聲音與照片一起留在書裡' }
];
export function chooseLayout(page, photos, index) {
  if (page.layout !== 'auto' && !(page.layout === 'journal' && page.designMode !== 'manual')) return page.layout;
  const items = page.photoIds.map(id => photos.find(p => p.id === id)).filter(Boolean);
  if (items.some(p => p.kind === 'video' || p.kind === 'audio')) return 'cinema';
  if (!items.length) return 'journal';
  const portrait = items.filter(p => (p.displayHeight || p.height) > (p.displayWidth || p.width) * 1.15).length;
  if (portrait >= 2 && index % 3 !== 1) return 'portrait';
  if (items.length === 1) return portrait ? 'portrait' : 'hero';
  const candidates = items.length === 2 ? ['duo', 'postcard', 'hero', 'editorial'] : items.length === 3 ? ['editorial', 'postcard', 'journal', 'portrait'] : ['journal', 'editorial', 'postcard', 'grid', 'portrait', 'duo'];
  return candidates[index % candidates.length];
}

export const designStyles=[{id:'minimal',name:'極簡攝影誌',image:'./assets/editorial-minimal-reference.png'},{id:'reportage',name:'旅遊報導',image:'./assets/editorial-reportage-reference.png'},{id:'showcase',name:'3D 精選頁',image:'./assets/demo-popout.png'}];
export function editorialPlan(book,style,idFactory=()=>crypto.randomUUID()){
 if(!designStyles.some(s=>s.id===style))throw Error('不支援的設計風格');
 const starts=new Map(bookStructure(book).chapters.map(c=>[c.index,c.title])),pages=[];
 book.pages.forEach((old,index)=>{
  const p=structuredClone(old),active=p.photoIds.filter(id=>book.photos.some(f=>f.id===id&&!f.deletedAt));p.photoIds=active;p.chapterStart=starts.has(index);p.chapterTitle=starts.get(index)||p.chapterTitle||'';p.designMode='manual';
  if(p.chapterStart&&active.length>1){const preferred=active.find(id=>book.photos.find(f=>f.id===id)?.role==='hero')||active.find(id=>book.photos.find(f=>f.id===id)?.highlight)||active[0];pages.push({...p,id:idFactory(),layout:'chapter',photoIds:[preferred],note:'',noteMode:'auto'});p.id=idFactory();p.photoIds=active.filter(id=>id!==preferred);p.chapterStart=false;}
  else p.id=idFactory();
  p.layout=p.chapterStart?'chapter':p.photoIds.some(id=>book.photos.find(f=>f.id===id)?.kind&&book.photos.find(f=>f.id===id).kind!=='image')?'cinema':style;
  pages.push(p);
 });
 return {...book,pages,designStyle:style,chapterMode:'manual'};
}
