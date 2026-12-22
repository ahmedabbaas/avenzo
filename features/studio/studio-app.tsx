"use client";

import { useRuntimePreferences } from "../settings/lib/runtime-preferences";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Archive, ArrowLeft, ArrowRight, Bell, Bookmark, CircleUserRound, Clapperboard, Compass, Eye, EyeOff, Grid3X3, Heart, Home, LayoutGrid, LogOut, Menu, X, MessageCircle, Plus, Search, Settings2, Sparkles, UsersRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import ThemeSwitch from "../../components/theme-switch";
import AvenzoLoading from "../../components/avenzo-loading";
import { isStudioView, studioUuid } from "./contract";
import type { Person, Post, PostKind, Snapshot, StudioView } from "./contract";
import { Avatar, Composer, Empty, FeedCard, studioGet, studioSend, useRefresh } from "./studio-parts";
import StudioInbox, { FindRecipient } from "./studio-inbox";
import StudioMomentTray from "./studio-moment-tray";
import StudioReels from "./studio-reels";
import "../../app/avenzo-surfaces.css";
import StudioProfileGrid from "./studio-profile-grid";
import StudioMediaGrid from "./studio-media-grid";

const nav = [
  {id:"home",label:"Home",icon:Home},{id:"discover",label:"Discover",icon:Compass},
  {id:"moments",label:"Moments",icon:Sparkles},{id:"clips",label:"Reels",icon:Clapperboard},
  {id:"messages",label:"Messages",icon:MessageCircle},{id:"activity",label:"Activity",icon:Bell},
  {id:"saved",label:"Saved",icon:Bookmark},{id:"profile",label:"Profile",icon:CircleUserRound},
] as const;
const mobileOrder = ["home","clips","messages","discover","profile"] as const;
const mobileNav = mobileOrder.map(id=>nav.find(item=>item.id===id)!);
const descriptions: Record<StudioView,string> = {
  home:"Catch up with your people.", discover:"Find photos, reels and people.",
  moments:"Little updates that disappear from the tray after 24 hours.",
  clips:"Short videos from across AVENZO.", messages:"Private conversations, one to one.",
  activity:"See who liked your posts or followed you.", saved:"Keep the good stuff close.",
  profile:"Your people, posts and presence.",
};
export const studioLink = (view: StudioView, person?: string) =>
  view==="home"?"/home":"/home?view="+view+(person?"&person="+encodeURIComponent(person):"");
type LoadState = {key:string; value?:Snapshot; error?:string};

export default function StudioApp() {
  const menu=useRef<HTMLDialogElement>(null);
  const params=useSearchParams(); const router=useRouter();const pathname=usePathname();
  const fromPath=pathname==="/reels"?"clips":pathname==="/messages"?"messages":"home";
  const v=params.get("view");const legacy=params.get("screen");
  const oldView=legacy==="explore"?"discover":legacy;
  const view=isStudioView(v)?v:isStudioView(oldView)?oldView:fromPath;
  const rawPerson=params.get("person"); const person=studioUuid(rawPerson)?rawPerson:undefined;
  const rawPost=params.get("post"); const post=studioUuid(rawPost)?rawPost:undefined;
  const search=params.get("q")??""; const feed=params.get("feed")==="following"?"following":"discover";
  const [compact,setCompact]=useState(false);
  const discoverView=view==="discover"&&!post;
  const discoverMedia=discoverView&&params.get("tab")!=="people"&&!search;
  const fromDiscover=Boolean(post&&params.get("from")==="discover");
  const inboxView=view==="messages"&&!post;
  const latest=!post && (view==="clips" || (view==="home" && feed!=="following")) && params.get("sort")==="latest";
  const homeFeed=view==="home"&&!post;
  const liked=view==="saved"&&!post&&params.get("tab")==="liked";
  const [share,setShare]=useState<string|null>(null);
  const profileReels=params.get("tab")==="reels";
  const fromProfile=Boolean(post&&params.get("from")==="profile"&&person);
  const {show_suggested_posts}=useRuntimePreferences();
  const [paused,setPaused]=useState(()=>{
    try{return localStorage.getItem("avenzo.pauseViewing")==="1";}catch{return false;}
  });
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{
      if(event.key==="avenzo.pauseViewing")setPaused(event.newValue==="1");
    };
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[]);
  const tracking=show_suggested_posts&&!paused;
  const req=new URLSearchParams({view});
  if(!tracking && (view==="home"||view==="clips"))req.set("watch","off");
  if(person&&!inboxView)req.set("person",person);
  if(post)req.set("post",post);
  if(!post&&view==="profile"&&profileReels)req.set("tab","reels");
  if(latest)req.set("sort","latest");
  if(liked)req.set("tab","liked");
  if(discoverMedia)req.set("tab","media");
  if(search)req.set("q",search);
  if(view==="home")req.set("feed",feed);
  const key=req.toString();
  const [loaded,setLoaded]=useState<LoadState>({key:""});
  const [revision,refresh]=useRefresh();
  const [composer,setComposer]=useState<PostKind|null>(null);
  const [notice,setNotice]=useState("");
  const [writing,setWriting]=useState(false);
  const [moreBusy,setMoreBusy]=useState(false);
  useEffect(()=>{
    const ac=new AbortController();
    studioGet(key,ac.signal).then(value=>setLoaded({key,value})).catch((error:Error)=>{
      if(!ac.signal.aborted)setLoaded({key,error:error.message});
    });
    return ()=>ac.abort();
  },[key,revision]);
  const data=loaded.key===key?loaded.value:undefined;
  const error=loaded.key===key?loaded.error:undefined;
  const viewer=data?.viewer??loaded.value?.viewer;
  const title=post?(data?.posts?.[0]?.kind==="moment"?"Moment":"Post"):nav.find(x=>x.id===view)?.label??"Home";
  const startKind = view==="clips"?"clip":view==="moments"?"moment":"post";
  const onChanged=useCallback(()=>{ refresh(); },[refresh]);

  // Keep the active reel and every loaded page in place after a confirmed
  // interaction. The server uses the new preference on the next request.
  function updateCard(updated?: Post) {
    if (!updated || post || (view!=="home" && view!=="clips")) return refresh();
    setLoaded(old=>old.key!==key||!old.value?old:{
      key,value:{...old.value,posts:old.value.posts?.map(p=>p.id===updated.id?updated:p)}
    });
  }

  const watchControl=show_suggested_posts && viewer && <button type="button" className="st-icon st-watch-pref"
    aria-label="Use viewing history on this device" aria-pressed={tracking}
    title={tracking?"Pause viewing history":"Resume viewing history"}
    onClick={()=>{
      try{localStorage.setItem("avenzo.pauseViewing",paused?"0":"1");}
      catch{setNotice("Could not save your viewing preference.");return;}
      setPaused(!paused);
      setNotice(paused?"Viewing history resumed on this device.":"Viewing history paused on this device. Likes and saves still shape For you.");
    }}>{tracking?<Eye size={18}/>:<EyeOff size={18}/>}</button>;

  async function act(action:string,target:string) {
    if(writing)return;
    setWriting(true);setNotice("");
    try{await studioSend({action,person:target});refresh();}
    catch(e){setNotice((e as Error).message);}
    finally{setWriting(false);}
  }
  async function next() {
    if(!data?.nextBefore||moreBusy)return;
    setMoreBusy(true);
    try{
      const q=new URLSearchParams(key);q.set("before",data.nextBefore);
      if(data.nextBeforeId)q.set("beforeId",data.nextBeforeId);
      const page=await studioGet(q.toString());
      setLoaded(old=>old.key!==key||!old.value||old.value.nextBeforeId!==data.nextBeforeId?old:{key,value:{...old.value,nextBefore:page.nextBefore,nextBeforeId:page.nextBeforeId,
        posts:[...(old.value.posts??[]),...(page.posts??[]).filter(p=>!old.value?.posts?.some(x=>x.id===p.id))]}});
    }catch(e){setNotice((e as Error).message);}finally{setMoreBusy(false);}
  }
  async function signOut(){
    setNotice("");
    try { const r=await fetch("/api/auth/logout",{method:"POST"}); if(!r.ok)throw Error("Couldn’t sign out. Try again.");router.replace("/login");router.refresh(); }
    catch(e){setNotice((e as Error).message);}
  }
  function searchPeople(form:FormData){
    const term=String(form.get("q")??"").trim().slice(0,64);
    router.push("/home?view=discover"+(term?"&q="+encodeURIComponent(term):""));
  }
  const own=Boolean(data?.person&&viewer?.id===data.person.id);
  const relation=data?.follows?.[0];
  const creators=Array.from(new Map((data?.posts??[]).flatMap(p=>
    p.author&&p.author.id!==viewer?.id?[[p.author.id,p.author] as const]:[]
  )).values()).slice(0,5);
  const participant=(id:string)=>data?.cards?.find(p=>p.id===id);
  const personLine=(p:Person)=>(
    <article className="st-person" key={p.id}>
      <Link href={studioLink("profile",p.id)}><Avatar person={p}/><span><strong>{p.display_name||p.username}</strong><small>@{p.username}</small>{p.bio&&<span className="az-bio" dir="auto">{p.bio}</span>}</span></Link>
      {p.id!==viewer?.id&&<Link className="st-icon" aria-label={"Message @"+p.username} href={studioLink("messages",p.id)}><MessageCircle size={18}/></Link>}
    </article>
  );
  return (
    <div className={"studio-web st-social"+(inboxView?" st-im-page":"")+(discoverView?" az-discover":"")+(view==="profile"&&!post?" az-profile":"")+(view==="clips"&&!post?" st-player-page":"")}>
      <header className="st-bar">
        <Link className="st-brand" href="/home" aria-label="AVENZO Home"><Image src="/avenzo-logo-premium.png" width={45} height={45} alt="" priority/><b>AVENZO<span>.</span></b></Link>
        <form className="st-search" action={searchPeople} role="search" key={search}>
          <Search size={17} aria-hidden="true"/><input name="q" aria-label="Find people" placeholder="Search people" defaultValue={search} maxLength={64}/>
        </form>
        <div className="st-top-actions">
          <Link className="st-icon st-board-action" aria-label="Activity" href={studioLink("activity")}><Bell size={19} aria-hidden="true"/></Link>
          <Link className="st-icon st-board-action" aria-label="Messages" href={studioLink("messages")}><MessageCircle size={19} aria-hidden="true"/></Link>
          <button type="button" className="st-button st-primary st-board-create" disabled={!viewer} onClick={()=>setComposer("post")}><Plus size={17} aria-hidden="true"/> Create post</button>
          <ThemeSwitch/><Link className="st-icon" aria-label="Settings" href="/settings"><Settings2 size={19}/></Link><Link href={studioLink("profile")} aria-label="Your profile"><Avatar person={viewer} compact/></Link></div>
        <div className="st-pocket">
          <button type="button" disabled={!viewer} aria-label={startKind==="clip"?"Create reel":startKind==="moment"?"Create moment":"Create post"} onClick={()=>setComposer(startKind)}><Plus size={23}/></button>
          <Link href={studioLink("activity")} aria-label="Activity"><Bell size={21}/></Link>
          <button type="button" aria-label="More options" aria-haspopup="dialog" onClick={()=>menu.current?.showModal()}><Menu size={23}/></button>
        </div>
      </header>
      <dialog className="st-more" ref={menu} aria-label="More options">
        <header><strong>More options</strong><button type="button" aria-label="Close menu" onClick={()=>menu.current?.close()}><X size={21}/></button></header>
        <form action={form=>{menu.current?.close();searchPeople(form);}} role="search">
          <input name="q" aria-label="Find people" placeholder="Search people" maxLength={64} required/>
          <button type="submit" aria-label="Search"><Search size={19}/></button>
        </form>
        <nav aria-label="More views" onClick={()=>menu.current?.close()}>
          <Link href={studioLink("moments")}><Sparkles size={19}/>Moments</Link>
          <Link href={studioLink("saved")}><Bookmark size={19}/>Saved</Link>
          <Link href={studioLink("saved")+"&tab=liked"}><Heart size={19}/>Liked</Link>
          <Link href="/settings"><Settings2 size={19}/>Settings</Link>
        </nav>
        <footer><ThemeSwitch/><button type="button" onClick={()=>{menu.current?.close();void signOut();}}><LogOut size={17}/> Sign out</button></footer>
      </dialog>
      <div className="st-layout">
        <aside className="st-left">
          <Link className="st-rail-brand" href="/home" aria-label="AVENZO Home">
            <Image src="/avenzo-logo-premium.png" width={33} height={33} alt="" priority/><b>AVENZO<span>.</span></b>
          </Link>
          {viewer&&<Link href={studioLink("profile")} className="st-board-member" aria-label="Open your profile">
            <Avatar person={viewer}/><strong>{viewer.display_name||viewer.username}</strong><small>@{viewer.username}</small>
          </Link>}
          <nav aria-label="Main navigation" className="st-nav">
            <small>AVENZO</small>
            {nav.map(({id,label,icon:Icon})=><Link aria-label={label} title={label} aria-current={view===id&&!post?"page":undefined} key={id} href={studioLink(id)}><Icon size={19} aria-hidden="true"/><span>{label}</span></Link>)}
          </nav>
          <button className="st-button st-primary st-compose" aria-label={startKind==="clip"?"New reel":startKind==="moment"?"New moment":"New post"} onClick={()=>setComposer(startKind)} disabled={!viewer}><Plus size={18} aria-hidden="true"/><span>{startKind==="clip"?"New reel":startKind==="moment"?"New moment":"New post"}</span></button>
          <div className="st-account"><Link href={studioLink("profile")}><Avatar person={viewer} compact/><span><b>{viewer?.display_name||viewer?.username||"Account"}</b>{viewer&&<small>@{viewer.username}</small>}</span></Link><button className="st-icon" aria-label="Sign out" onClick={signOut}><LogOut size={17}/></button></div>
          <footer className="st-legal"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/help">Help</Link></footer>
        </aside>
        <main className={"st-main"+(homeFeed?" st-main-feed":"")} aria-label={title}>
          {homeFeed||view==="clips"&&!post||view==="profile"&&!post?<h1 className="st-im-sr">{title}</h1>:discoverView?<header className="az-explore">
            <h1>Discover</h1>
            <form role="search" action={searchPeople} key={search}>
              <Search size={18}/><input name="q" aria-label="Search people on Avenzo" placeholder="Name or @username" defaultValue={search} maxLength={64}/>
              <button type="submit" aria-label="Search people"><ArrowRight size={18}/></button>
            </form>
          </header>:!inboxView&&<div className="st-heading">
            <div><h1>{title}</h1>{(view!=="home"||post)&&<p>{post?"A post shared on AVENZO.":descriptions[view]}</p>}</div>
            {post?<Link className="st-button st-subtle" href={fromProfile?studioLink("profile",person)+(profileReels?"&tab=reels":""):fromDiscover?studioLink("discover"):"/home"}><ArrowLeft size={15}/> {fromProfile?"Profile":fromDiscover?"Discover":"Feed"}</Link>:view==="home"||view==="clips"||view==="moments"?<button className="st-button st-primary st-mobile-compose" disabled={!viewer} onClick={()=>setComposer(startKind)}><Plus size={17}/><span>Create</span></button>:null}
          </div>}
          {notice&&<p className="st-notice" role="alert">{notice}</p>}
          {view==="home"&&!post&&<>
            {data&&viewer&&<StudioMomentTray viewer={viewer} moments={data.moments??[]} onCreate={()=>setComposer("moment")}/>}
            <nav className="st-feed-nav" aria-label="Feed type">
              <Link href="/home" scroll={false} aria-current={feed==="discover"&&!latest?"page":undefined}>
                <Compass size={16} aria-hidden="true"/> For you
              </Link>
              <Link href="/home?sort=latest" scroll={false} aria-current={latest?"page":undefined}>Latest</Link>
              <Link href="/home?feed=following" scroll={false} aria-current={feed==="following"?"page":undefined}>
                <UsersRound size={16} aria-hidden="true"/> Following
              </Link>
              {watchControl}
            </nav>
          </>}
          {view==="clips"&&!post&&<nav className="st-feed-nav" aria-label="Reel order">
            <Link href={studioLink("clips")} scroll={false} aria-current={!latest?"page":undefined}>For you</Link>
            <Link href={studioLink("clips")+"&sort=latest"} scroll={false} aria-current={latest?"page":undefined}>Latest</Link>
            {watchControl}
          </nav>}
          {view==="saved"&&!post&&<nav className="st-feed-nav st-profile-tabs" aria-label="Personal collection">
            <Link href={studioLink("saved")} aria-current={!liked?"page":undefined}><Bookmark size={16}/> Saved</Link>
            <Link href={studioLink("saved")+"&tab=liked"} aria-current={liked?"page":undefined}><Heart size={16}/> Liked</Link>
          </nav>}
          {discoverView&&<nav className="st-feed-nav st-profile-tabs az-tabs" aria-label="Discover type">
            <Link href={studioLink("discover")} aria-current={discoverMedia?"page":undefined}><Grid3X3 size={16} aria-hidden="true"/> Media</Link>
            <Link href={studioLink("discover")+"&tab=people"+(search?"&q="+encodeURIComponent(search):"")} aria-current={!discoverMedia?"page":undefined}><UsersRound size={16} aria-hidden="true"/> People</Link>
            {discoverMedia&&<button type="button" className="az-density" aria-pressed={compact} aria-label="Compact grid" title={compact?"Show mosaic":"Show compact grid"} onClick={()=>setCompact(!compact)}>{compact?<LayoutGrid size={19}/>:<Grid3X3 size={19}/>}</button>}
          </nav>}
          {inboxView?<StudioInbox data={data} error={error} person={person} onChanged={onChanged}/>
           :error?<Empty icon={Archive} title="This view couldn't load" text={error}><button className="st-button st-subtle" onClick={refresh}>Try again</button></Empty>
           :!data?<AvenzoLoading label={`Loading ${title.toLowerCase()}`}/>
           :discoverMedia ? <div className="st-stack st-discover-media">
             {data.posts?.length ? <StudioMediaGrid discover compact={compact} posts={data.posts} label="Discover photos and reels" hrefFor={p=>"/home?post="+p.id+"&from=discover"}/>
               : <Empty icon={Grid3X3} title="No media to discover yet" text="New photos and reels you can view will appear here."><Link className="st-button st-subtle" href={studioLink("discover")+"&tab=people"}>Find people</Link></Empty>}
             {data.nextBefore&&<button className="st-button st-subtle st-load-more" onClick={next} disabled={moreBusy}>{moreBusy?"Loading…":"Show more"}</button>}
           </div>
           :discoverView ? <div className="az-people">{data.people?.length ? data.people.map(personLine) : <Empty icon={Search} title="No people found" text="Try a different display name or username."/>}</div>
           :view==="clips"&&!post ? <StudioReels tracking={tracking} onShare={setShare} items={data.posts??[]} viewerId={data.viewer.id} onChanged={updateCard} hasMore={Boolean(data.nextBefore)} onLoadMore={next} loading={moreBusy}/>
           :view==="profile"&&!post&&data.person ? <div className="st-stack az-profile-body">
             <StudioProfileGrid key={data.person.id} person={data.person} own={own} reels={profileReels} posts={data.posts??[]} actions={own?<><button type="button" className="st-button st-primary" onClick={()=>setComposer(profileReels?"clip":"post")}><Plus size={17}/>{profileReels?"New reel":"New post"}</button><Link className="st-icon" aria-label="Profile settings" href="/settings"><Settings2 size={18}/></Link></>:<div className="st-inline"><button className="st-button st-primary" disabled={writing} onClick={()=>act(relation?"unfollow":"follow",data.person!.id)}>{relation?(relation.approved?"Unfollow":"Cancel request"):"Follow"}</button><Link className="st-button st-subtle" href={studioLink("messages",data.person.id)}>Message</Link><button className="st-button st-subtle" disabled={writing} onClick={()=>{if(window.confirm("Block this profile?"))void act("block",data.person!.id);}}>Block</button></div>}/>
             {data.nextBefore&&<button className="st-button st-subtle st-load-more" onClick={next} disabled={moreBusy}>{moreBusy?"Loading…":"Show more"}</button>}
           </div>
           :view==="activity"&&!post ? <div className="st-stack">
              {!(data.activity?.length||data.follows?.length)&&<Empty icon={Bell} title="You're all caught up" text="Likes and follow requests will appear here."/>}
              {data.follows?.filter(f=>participant(f.follower_id)).map(f=>{const p=participant(f.follower_id)!;return <article className="st-person" key={p.id}><Link href={studioLink("profile",p.id)}><Avatar person={p}/><span><strong>{p.display_name||p.username}</strong><small>{f.approved?"followed you":"requested to follow you"}</small></span></Link>{!f.approved&&<div className="st-inline"><button className="st-button st-primary" disabled={writing} onClick={()=>act("acceptFollow",p.id)}>Accept</button><button className="st-button st-subtle" disabled={writing} onClick={()=>act("declineFollow",p.id)}>Decline</button></div>}</article>;})}
              {data.activity?.filter(a=>participant(a.user_id)).map(a=>{const p=participant(a.user_id)!;return <article className="st-person" key={a.post_id+a.user_id}><Link href={"/home?post="+a.post_id}><Avatar person={p}/><span><strong>{p.display_name||p.username}</strong><small>liked your post</small></span></Link></article>;})}
             </div>
           : <div className={"st-stack"+(homeFeed&&data.posts?.length?" st-board-feed":"")}>
               {data.posts?.length? data.posts.map(p=><FeedCard trackingViewer={tracking&&view==="home"?data.viewer.id:undefined} onShare={setShare} key={p.id} post={p} own={p.author_id===data.viewer.id} onChanged={updateCard}/>) : <Empty icon={view==="saved"?Bookmark:view==="moments"?Sparkles:Home}
                 title={post?"Post unavailable":view==="profile"&&!data.person?"Profile unavailable":liked?"No likes yet":view==="saved"?"Nothing saved yet":view==="moments"?"No active moments":"Nothing in this feed yet"}
                 text={post||view==="profile"&&!data.person?"It may be private or no longer available.":liked?"Posts and reels you like will appear here.":view==="saved"?"Save something you want to see again.":view==="home"&&feed==="following"?"Follow people to see their posts here.":"New content will appear here as people share it."}>
                 {view==="home"&&!post&&<Link className="st-button st-subtle" href={studioLink("discover")}>Discover people <ArrowRight size={15}/></Link>}
               </Empty>}
               {data.nextBefore&&!post&&<button className="st-button st-subtle st-load-more" onClick={next} disabled={moreBusy}>{moreBusy?"Loading…":"Show more"}</button>}
             </div>}
        </main>
        {homeFeed&&<aside className="st-discovery-rail" aria-label="Explore AVENZO">
          <h2>From your feed</h2>
          {creators.map(person=><div className="st-creator" key={person.id}>
            <Link href={studioLink("profile",person.id)}><Avatar person={person} compact/><span>{person.display_name||person.username}<small>@{person.username}</small></span></Link>
            <Link href={studioLink("messages",person.id)} aria-label={"Message @"+person.username}><MessageCircle size={18}/></Link>
          </div>)}
          {!creators.length&&<p>Find people to follow and see their posts here.</p>}
          <Link className="st-more-people" href={studioLink("discover")+"&tab=people"}>Discover people <ArrowRight size={16}/></Link>
          <h2>Your collection</h2>
          <Link href={studioLink("saved")}><Bookmark size={18}/> Saved posts</Link>
          <Link href={studioLink("saved")+"&tab=liked"}><Heart size={18}/> Liked posts</Link>
        </aside>}
      </div>
      <nav className="st-mobile-nav" aria-label="Mobile navigation">{mobileNav.map(({id,label,icon:Icon})=><Link key={id} href={studioLink(id)} aria-current={view===id?"page":undefined}><Icon size={21} aria-hidden="true"/><span>{label}</span></Link>)}</nav>

      {share&&viewer&&<FindRecipient viewer={viewer.id} post={share} close={()=>setShare(null)}/>}
      {composer&&viewer&&<Composer viewer={viewer} startingKind={composer} onClose={()=>setComposer(null)} onSent={(kind)=>{setComposer(null);if(kind==="clip"&&view!=="clips")router.push(studioLink("clips"));else if(kind==="moment"&&view!=="moments")router.push(studioLink("moments"));else if(kind==="post"&&view!=="home")router.push("/home");else refresh();}}/>}
    </div>
  );
}
