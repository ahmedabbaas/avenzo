"use client";

import { useRef } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Plus, Play } from "lucide-react";
import type { Card, Post } from "./contract";
import { Avatar, storageUrl } from "./studio-parts";

export default function StudioMomentTray({ viewer, moments, onCreate }: {
  viewer: Card;
  moments: Post[];
  onCreate: () => void;
}) {
  const tray=useRef<HTMLUListElement>(null);
  function slide(direction:number){
    const list=tray.current;
    if(list)list.scrollBy({left:direction*list.clientWidth*.8,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  }
  return <section className="st-moment-tray" aria-label="Recent moments">
    <header><h2>Moments</h2>
      {moments.length>=5&&<div className="st-tray-scroll">
        <button type="button" aria-label="Previous moments" onClick={()=>slide(-1)}><ChevronLeft size={17}/></button>
        <button type="button" aria-label="Next moments" onClick={()=>slide(1)}><ChevronRight size={17}/></button>
      </div>}
      <Link href="/home?view=moments">View all <ArrowRight size={14} aria-hidden="true"/></Link></header>
    {!moments.length ? <button className="st-start-moment" type="button" onClick={onCreate}>
      <Plus size={19}/> Add a moment <span>Visible for 24 hours</span>
    </button> : <ul ref={tray} aria-label="Moment tray">
      <li>
        <button type="button" className="st-frame st-add-frame" onClick={onCreate} aria-label="Add your moment">
          <Avatar person={viewer}/><span className="st-add-mark"><Plus size={15}/></span>
          <strong>Add moment</strong>
        </button>
      </li>
      {moments.map(moment=>{
        const name=moment.author?.display_name||moment.author?.username||"AVENZO member";
        const cover=moment.media_type==="image"?storageUrl(moment.media_url):null;
        return <li key={moment.id}>
          <Link className="st-frame" href={"/home?post="+moment.id} aria-label={"Open moment by "+name}>
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element -- signed media stays outside the image cache.
              <img className="st-frame-cover" src={cover} alt="" loading="lazy" decoding="async"/>
            ) : moment.media_type==="video"?<Play size={22} aria-hidden="true"/>:<span className="st-frame-text">{moment.body}</span>}
            <Avatar person={moment.author} compact/>
            <strong>{name}</strong>
          </Link>
        </li>;
      })}
    </ul>}
  </section>;
}
