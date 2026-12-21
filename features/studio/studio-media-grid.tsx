import Link from "next/link";
import { Clapperboard, Image as ImageIcon } from "lucide-react";
import type { Post } from "./contract";
import { storageUrl } from "./studio-parts";

export default function StudioMediaGrid({posts,label,hrefFor}:{
  posts: Post[];
  label: string;
  hrefFor: (post: Post) => string;
}) {
  return <div className="st-profile-grid" role="group" aria-label={label}>
    {posts.map(post=>{
      const video=post.media_type==="video";
      const image=post.media_type==="image"?storageUrl(post.media_url):null;
      const kind=post.kind==="clip"?"Reel":video?"Video":image?"Photo":"Post";
      const title=post.body.trim()||kind;
      const author=post.author?.display_name||post.author?.username;
      return <Link key={post.id} href={hrefFor(post)}
        aria-label={kind+(author?" by "+author:"")+": "+title.slice(0,90)}>
        {image?
          // eslint-disable-next-line @next/next/no-img-element -- Signed user media is not cached by Next.
          <img src={image} alt="" loading="lazy" decoding="async"/>:
          <span className="st-profile-tile-fallback">{video?<Clapperboard size={23} aria-hidden="true"/>:!post.body&&<ImageIcon size={23} aria-hidden="true"/>}<span>{title}</span></span>}
      </Link>;
    })}
  </div>;
}
