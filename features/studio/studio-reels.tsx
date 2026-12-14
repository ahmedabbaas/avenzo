"use client";

import { ChevronDown, ChevronUp, Clapperboard } from "lucide-react";
import { useRef, useState } from "react";
import type { Post } from "./contract";
import { Empty, FeedCard } from "./studio-parts";

export default function StudioReels({items,viewerId,onChanged,onLoadMore,hasMore,loading}:{
  items:Post[]; viewerId:string; onChanged:()=>void; onLoadMore:()=>void; hasMore:boolean; loading:boolean;
}) {
  const list=useRef<HTMLDivElement>(null);
  const [current,setCurrent]=useState(0);
  function move(index:number){
    const wrapper=list.current;
    const item=wrapper?.querySelectorAll<HTMLElement>("[data-reel]")[index];
    if(!item||!wrapper)return;
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    wrapper.scrollTo({top:wrapper.scrollTop+item.getBoundingClientRect().top-wrapper.getBoundingClientRect().top,behavior:reduced?"instant":"smooth"});
    setCurrent(index);
  }
  if(!items.length)return <Empty icon={Clapperboard} title="No reels yet" text="Vertical videos will appear here when people share them." />;
  return <section aria-label="Reels player" className="st-reels">
    <div className="st-reels-tools">
      <div><Clapperboard size={16} aria-hidden="true"/> <span>Reels</span></div>
      <div aria-label="Reel navigation">
        <span className="st-reel-index" aria-live="polite">{Math.min(current+1,items.length)} / {items.length}</span>
        <button type="button" className="st-icon" aria-label="Previous reel" onClick={()=>move(current-1)} disabled={current<=0}><ChevronUp size={18}/></button>
        <button type="button" className="st-icon" aria-label="Next reel" onClick={()=>move(current+1)} disabled={current>=items.length-1}><ChevronDown size={18}/></button>
      </div>
    </div>
    <div className="st-reel-track" ref={list} tabIndex={0} aria-label="Scroll to browse reels" onScroll={()=>{
      const area=list.current;
      if (!area) return;
      const top=area.getBoundingClientRect().top;
      const closest=Array.from(area.querySelectorAll<HTMLElement>("[data-reel]")).map(x=>Math.abs(x.getBoundingClientRect().top-top));
      if(closest.length)setCurrent(closest.indexOf(Math.min(...closest)));
    }} onKeyDown={e=>{
      if(e.target!==e.currentTarget)return;
      if(e.key==="ArrowDown"){e.preventDefault();move(current+1);}
      if(e.key==="ArrowUp"){e.preventDefault();move(current-1);}
    }}>
      {items.map((p,index)=><div className="st-reel-item" data-reel key={p.id}><FeedCard post={p} own={p.author_id===viewerId} clipView activeClip={index===current} onChanged={onChanged}/></div>)}
    </div>
    {hasMore&&<button type="button" className="st-button st-subtle st-load-more" disabled={loading} onClick={onLoadMore}>{loading?"Loading…":"Load more reels"}</button>}
  </section>;
}
