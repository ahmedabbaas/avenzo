"use client";

import Link from "next/link";
import { Bookmark, Check, Clapperboard, Grid3X3, Link2, LockKeyhole } from "lucide-react";
import type { Person, Post } from "./contract";
import { Avatar, Empty } from "./studio-parts";
import StudioMediaGrid from "./studio-media-grid";
import AvenzoRibbon from "./avenzo-ribbon";
import { useState, type ReactNode } from "react";

export default function StudioProfileGrid({person,own,reels,posts,actions}:{
  person:Person; own:boolean; reels:boolean; posts:Post[]; actions:ReactNode;
}) {
  const [status,setStatus]=useState("");
  const identity="/home?view=profile&person="+encodeURIComponent(person.id);
  const profile=own?"/home?view=profile":identity;
  async function copy(){
    const url=new URL(identity,window.location.origin).href;
    try {await navigator.clipboard.writeText(url);setStatus("Link copied");}
    catch {setStatus(url);}
  }
  return <>
    <section className="az-identity" aria-label="Profile information">
      <div className="az-cover">
        <AvenzoRibbon seed={person.id}/>
        <span aria-hidden="true">AVENZO</span>
        <button type="button" aria-label="Copy profile link" title="Copy profile link" onClick={copy}>
          {status==="Link copied"?<Check size={18}/>:<Link2 size={18}/>}
        </button>
      </div>
      <div className="az-details">
        <Avatar person={person}/>
        <div className="az-name">
          <h1 dir="auto">{person.display_name||person.username}</h1>
          <span>@{person.username}</span>
          {person.is_private&&<span className="st-private-badge"><LockKeyhole size={13}/> Private</span>}
        </div>
        <div className="az-actions">{actions}</div>
        {person.bio&&<p dir="auto">{person.bio}</p>}
        {status&&<small role="status">{status}</small>}
      </div>
    </section>
    <nav className="st-feed-nav st-profile-tabs az-tabs" aria-label="Profile content">
      <Link href={profile} aria-current={!reels?"page":undefined}><Grid3X3 size={16}/> Posts</Link>
      <Link href={profile+"&tab=reels"} aria-current={reels?"page":undefined}><Clapperboard size={16}/> Reels</Link>
      {own&&<Link href="/home?view=saved"><Bookmark size={16}/> Saved</Link>}
    </nav>
    {posts.length?<StudioMediaGrid posts={posts} label={reels?"Profile reels":"Profile posts"}
      hrefFor={post=>"/home?post="+post.id+"&from=profile&person="+person.id+(reels?"&tab=reels":"")}/>
    :<Empty icon={reels?Clapperboard:Grid3X3} title={reels?"No visible reels":"No visible posts"} text="Public content and posts shared with you will appear here."/>}
  </>;
}
