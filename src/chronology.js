const pad=n=>String(n).padStart(2,'0');
export function mediaTime(photo){
  const captured=photo.captured&&Date.parse(photo.captured);
  if(Number.isFinite(captured))return {time:captured,source:'captured'};
  const m=String(photo.name||'').match(/(?:^|\D)((?:19|20)\d{2})[-_.]?([01]\d)[-_.]?([0-3]\d)[T _-]?([0-2]\d)[.:_-]?([0-5]\d)[.:_-]?([0-5]\d)(?=\D|$)/);
  if(m){const values=m.slice(1).map(Number),[y,month,d,h,min,s]=values,date=new Date(y,month-1,d,h,min,s);if(date.getFullYear()===y&&date.getMonth()===month-1&&date.getDate()===d&&date.getHours()===h&&date.getMinutes()===min&&date.getSeconds()===s)return {time:date.getTime(),source:'filename'};}
  return {time:null,source:'unknown'};
}
const dayOf=ms=>{if(ms===null)return '';const d=new Date(ms);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;};
export function chronologicalPlan(book,perSpread=4,idFactory=()=>crypto.randomUUID()){
  if(![2,4,6].includes(Number(perSpread)))throw Error('請選擇每個跨頁 2、4 或 6 個項目。');
  const stats={captured:0,filename:0,unknown:0},ordered=book.photos.filter(p=>!p.deletedAt).map((photo,index)=>{const stamp=mediaTime(photo);stats[stamp.source]++;return {photo,index,...stamp};});
  ordered.sort((a,b)=>(a.time===null?Infinity:a.time)-(b.time===null?Infinity:b.time)||a.photo.name.localeCompare(b.photo.name,'zh-Hant',{numeric:true})||a.index-b.index);
  const groups=[];let group=[];
  const finish=()=>{if(!group.length)return;groups.push({date:dayOf(group[0].time),ids:group.map(x=>x.photo.id)});group=[];};
  for(const entry of ordered){if(group.length&&(group.length===Number(perSpread)||dayOf(group[0].time)!==dayOf(entry.time)))finish();group.push(entry);}finish();
  const groupFor=new Map(groups.flatMap((g,i)=>g.ids.map(id=>[id,i]))),notes=new Map();
  for(const old of book.pages){
    const title=old.title&&!['旅行的片刻','新的旅行片刻'].includes(old.title)?old.title:'',chapter=old.chapterTitle||title;
    if(!old.note?.trim()&&!chapter)continue;
    const anchor=Math.max(-1,...old.photoIds.filter(id=>groupFor.has(id)).map(id=>groupFor.get(id)));
    if(!notes.has(anchor))notes.set(anchor,[]);
    const retained={layout:'journal',designMode:'manual',photoIds:[],date:old.date||'',chapterStart:false,chapterTitle:''};
    if(old.chapterTitle&&title&&old.chapterTitle!==title)notes.get(anchor).push({...retained,id:idFactory(),title:old.chapterTitle,noteTitle:'原書章節',note:'',noteMode:'auto'});
    notes.get(anchor).push({...retained,id:idFactory(),title:title||chapter||old.title||'原書手記',noteTitle:old.noteTitle||'原書手記',note:old.note||'',noteMode:old.note?.trim()?'show':'auto'});
  }
  const pages=[];let previous=null;
  for(let i=0;i<groups.length;i++){const g=groups[i],start=g.date!==previous;pages.push({id:idFactory(),layout:'auto',designMode:'auto',photoIds:g.ids,title:g.date?g.date+' · 旅行片刻':'未標註時間',date:g.date,note:'',noteMode:'auto',chapterStart:start,chapterTitle:start?(g.date||'未標註時間'):''});previous=g.date;pages.push(...notes.get(i)||[]);}
  pages.push(...notes.get(-1)||[]);
  if(!ordered.length)throw Error('書中沒有可重新編排的照片或影音。');
  if(pages.length>2000)throw Error('重編後超過 2,000 個跨頁，請增加每頁項目數或拆成多本。');
  return {photos:ordered.map(x=>x.photo),pages,stats,notes:[...notes.values()].reduce((n,items)=>n+items.length,0),first:ordered[0].photo.name,last:ordered.at(-1).photo.name};
}
