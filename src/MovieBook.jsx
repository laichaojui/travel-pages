import React,{useEffect,useState} from 'react';
import {flushSync} from 'react-dom';
import {BookLeaf} from './PrintBook';
import './movie-book.css';

export function MovieBook(){
  const book=window.travelMovie.book;
  const [frame,setFrame]=useState({current:[0],next:null,progress:0});
  useEffect(()=>{
    window.travelMovieSet=async(current,next=null,progress=0)=>{
      flushSync(()=>setFrame({current,next,progress}));
      const images=[...document.images];images.forEach(i=>i.loading='eager');
      await Promise.all(images.map(i=>i.decode()));await document.fonts.ready;
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
    };
    window.travelMovieReady=true;
    return()=>{delete window.travelMovieSet;};
  },[]);
  const page=leaf=>leaf==null?null:<div className="print-book movie-page"><section className="print-leaf"><BookLeaf book={book} leaf={leaf}/></section></div>;
  const spread=leaves=><div className={'movie-volume '+(leaves.length===1?'single':'')}><div className="movie-left">{page(leaves[0])}</div>{leaves.length>1&&<div className="movie-right">{page(leaves[1])}</div>}</div>;
  const {current,next,progress:p}=frame,turn=next&&current.length===2&&next.length===2;
  return <main className="movie-stage"><div className="movie-title">{book.title}</div>{turn?<div className="movie-volume"><div className="movie-left">{page(p<.5?current[0]:next[0])}</div><div className="movie-right">{page(next[1])}</div><div className="movie-turn" style={{transform:`rotateY(${-180*p}deg)`}}><div className="movie-turn-front">{page(current[1])}<i style={{opacity:Math.sin(Math.PI*p)*.3}}/></div><div className="movie-turn-back">{page(next[0])}<i style={{opacity:Math.sin(Math.PI*p)*.25}}/></div></div></div>:next?<><div className="movie-scene">{spread(next)}</div><div className="movie-scene" style={{opacity:1-p,transform:`perspective(1800px) rotateY(${-18*p}deg)`}}>{spread(current)}</div></>:spread(current)}<p className="movie-footer">TRAVEL PAGES · 旅頁旅行珍藏</p></main>;
}
