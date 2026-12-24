import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moviePlan} from '../desktop/movie-export.mjs';
const book={pages:Array.from({length:350},(_,i)=>({id:String(i),date:'2026-11-30'}))};
test('preview and full movie ranges retain printed leaves and exact duration',()=>{
  const preview=moviePlan(book);assert.deepEqual(preview.scenes,[[0],[1,2],[3,4],[5,6],[7,8],[9,10],[705]]);
  const range=moviePlan(book,{start:10,end:11,front:false,height:1080,seconds:2});assert.deepEqual(range.scenes,[[23,24],[25,26]]);assert.equal(range.width,1920);assert.equal(range.frames,112);
  const full=moviePlan(book,{end:350});assert.equal(full.scenes.length,354);assert.deepEqual(full.scenes.at(-2),[703,704]);
  for(const opts of [{start:0},{end:351},{start:3,end:2},{seconds:0},{height:999}])assert.throws(()=>moviePlan(book,opts));
});
