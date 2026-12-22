"use client";

import Link from "next/link";
import { Clapperboard, Heart, Image as ImageIcon, MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRuntimePreferences } from "../settings/lib/runtime-preferences";
import type { Post } from "./contract";
import { storageUrl } from "./studio-parts";

function Preview({src}:{src:string}) {
  const ref=useRef<HTMLSpanElement>(null);
  const [loaded,setLoaded]=useState(false);
  useEffect(()=>{
    if(!ref.current||!window.IntersectionObserver)return;
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting){setLoaded(true);observer.disconnect();}
    });
    observer.observe(ref.current);
    return ()=>observer.disconnect();
  },[]);
  return <span className="az-preview" ref={ref}>
    {loaded&&<video src={src+"#t=0.1"} muted playsInline preload="metadata" aria-hidden="true"/>}
  </span>;
}

export default function StudioMediaGrid({posts,label,hrefFor,discover=false,compact=false}:{
  posts: Post[]; label: string; hrefFor: (post: Post) => string; discover?:boolean; compact?:boolean;
}) {
  const prefs=useRuntimePreferences();
  return <div className={"st-profile-grid az-grid"+(discover&&!compact?" az-mosaic":"")} role="group" aria-label={label}>
    {posts.map(post=>{
      const video=post.media_type==="video";
      const url=storageUrl(post.media_url);
      const image=post.media_type==="image"?url:null;
      const kind=post.kind==="clip"?"Reel":video?"Video":image?"Photo":"Post";
      const title=post.body.trim()||kind;
      const author=post.author?.display_name||post.author?.username;
      return <Link key={post.id} href={hrefFor(post)} prefetch={false}
        aria-label={kind+(author?" by "+author:"")+": "+title.slice(0,90)+", "+post.likeCount+" likes, "+post.commentCount+" comments"}>
        {image?
          // eslint-disable-next-line @next/next/no-img-element -- Signed user media stays outside the Next image cache.
          <img src={image} alt="" loading="lazy" decoding="async"/>:
          <span className="st-profile-tile-fallback">{!video&&!post.body&&<ImageIcon size={23}/>}<span dir="auto">{title}</span></span>}
        {video&&url&&!prefs.data_saving_mode&&!prefs.use_less_mobile_data&&<Preview src={url}/>}
        {video&&<span className="az-kind"><Clapperboard size={15} aria-hidden="true"/></span>}
        {discover&&post.author&&<span className="az-by">@{post.author.username}</span>}
        <span className="az-metrics" aria-hidden="true"><Heart size={16}/>{post.likeCount}<MessageCircle size={16}/>{post.commentCount}</span>
      </Link>;
    })}
  </div>;
}
