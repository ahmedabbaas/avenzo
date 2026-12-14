"use client";

import Link from "next/link";
import { Bookmark, Clapperboard, Grid3X3, Image as ImageIcon, LockKeyhole } from "lucide-react";
import type { Person, Post } from "./contract";
import { Avatar, Empty, storageUrl } from "./studio-parts";
import type { ReactNode } from "react";

export default function StudioProfileGrid({person,own,reels,posts,actions}:{
  person:Person; own:boolean; reels:boolean; posts:Post[]; actions:ReactNode;
}) {
  const profile="/home?view=profile"+(own?"":"&person="+encodeURIComponent(person.id));
  return <>
    <section className="st-profile st-profile-social" aria-label="Profile information">
      <Avatar person={person}/>
      <div><h2>{person.display_name||person.username}</h2><small>@{person.username}</small>
        {person.is_private&&<span className="st-private-badge"><LockKeyhole size={13} aria-hidden="true"/> Private</span>}
        {person.bio&&<p>{person.bio}</p>}
      </div>
      {actions}
    </section>
    <nav className="st-feed-nav st-profile-tabs" aria-label="Profile content">
      <Link href={profile} aria-current={!reels?"page":undefined}><Grid3X3 size={16} aria-hidden="true"/> Posts</Link>
      <Link href={profile+"&tab=reels"} aria-current={reels?"page":undefined}><Clapperboard size={16} aria-hidden="true"/> Reels</Link>
      {own&&<Link href="/home?view=saved"><Bookmark size={16} aria-hidden="true"/> Saved</Link>}
    </nav>
    {posts.length?<div className="st-profile-grid" aria-label={reels?"Profile reels":"Profile posts"}>
      {posts.map(post=>{
        const image=post.media_type==="image"?storageUrl(post.media_url):null;
        const label=post.body.trim()||(post.media_type==="video"?"Video":"Photo");
        return <Link key={post.id} href={"/home?post="+post.id+"&from=profile&person="+person.id+(reels?"&tab=reels":"")} aria-label={"Open "+(reels?"reel: ":"post: ")+label.slice(0,90)}>
          {image?
          // eslint-disable-next-line @next/next/no-img-element -- Signed user media is not cached by Next.
          <img src={image} alt="" loading="lazy" decoding="async"/>:
          <span className="st-profile-tile-fallback">{post.media_type==="video"?<Clapperboard size={23} aria-hidden="true"/>:!post.body&&<ImageIcon size={23} aria-hidden="true"/>}<span>{label}</span></span>}
        </Link>;
      })}
    </div>:<Empty icon={reels?Clapperboard:Grid3X3} title={reels?"No visible reels":"No visible posts"} text="Public content and posts shared with you will appear here."/>}
  </>;
}
