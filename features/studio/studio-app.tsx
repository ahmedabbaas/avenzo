"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Archive, ArrowLeft, ArrowRight, Bell, Bookmark, CircleUserRound, Clapperboard, Compass, Home, ImagePlus, LogOut, MessageCircle, Plus, Search, Settings2, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import ThemeSwitch from "../../components/theme-switch";
import { isStudioView, studioUuid } from "./contract";
import type { Person, PostKind, Snapshot, StudioView } from "./contract";
import { Avatar, Composer, Empty, FeedCard, StudioMessages, studioGet, studioSend, useRefresh } from "./studio-parts";

const nav = [
  {id:"home",label:"Home",icon:Home},{id:"discover",label:"Discover",icon:Compass},
  {id:"moments",label:"Moments",icon:Sparkles},{id:"clips",label:"Clips",icon:Clapperboard},
  {id:"messages",label:"Messages",icon:MessageCircle},{id:"activity",label:"Activity",icon:Bell},
  {id:"saved",label:"Saved",icon:Bookmark},{id:"profile",label:"Profile",icon:CircleUserRound},
] as const;
const descriptions: Record<StudioView,string> = {
  home:"Catch up with your people.", discover:"Find people and make this space yours.",
  moments:"Little updates that disappear from the tray after 24 hours.",
  clips:"Short videos from across AVENZO.", messages:"Private conversations, one to one.",
  activity:"See who liked your posts or followed you.", saved:"Keep the good stuff close.",
  profile:"Your people, posts and presence.",
};
export const studioLink = (view: StudioView, person?: string) =>
  view==="home"?"/home":"/home?view="+view+(person?"&person="+encodeURIComponent(person):"");
type LoadState = {key:string; value?:Snapshot; error?:string};

export default function StudioApp() {
  const params=useSearchParams(); const router=useRouter();const pathname=usePathname();
  const fromPath=pathname==="/reels"?"clips":pathname==="/messages"?"messages":"home";
  const v=params.get("view");const legacy=params.get("screen");
  const oldView=legacy==="explore"?"discover":legacy;
  const view=isStudioView(v)?v:isStudioView(oldView)?oldView:fromPath;
  const rawPerson=params.get("person"); const person=studioUuid(rawPerson)?rawPerson:undefined;
  const rawPost=params.get("post"); const post=studioUuid(rawPost)?rawPost:undefined;
  const search=params.get("q")??""; const feed=params.get("feed")==="following"?"following":"discover";
  const req=new URLSearchParams({view});
  if(person)req.set("person",person);
  if(post)req.set("post",post);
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
  const title=post?"Post":nav.find(x=>x.id===view)?.label??"Home";
  const startKind = view==="clips"?"clip":view==="moments"?"moment":"post";
  const onChanged=useCallback(()=>{ refresh(); },[refresh]);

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
      const page=await studioGet(q.toString());
      setLoaded(old=>old.key!==key||!old.value?old:{key,value:{...old.value,nextBefore:page.nextBefore,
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
  const participant=(id:string)=>data?.cards?.find(p=>p.id===id);
  const personLine=(p:Person)=>(
    <article className="st-person" key={p.id}>
      <Link href={studioLink("profile",p.id)}><Avatar person={p}/><span><strong>{p.display_name||p.username}</strong><small>@{p.username}</small></span></Link>
      {p.id!==viewer?.id&&<Link className="st-button st-subtle" href={studioLink("messages",p.id)}>Message</Link>}
    </article>
  );
  return (
    <div className="studio-web">
      <header className="st-bar">
        <Link className="st-brand" href="/home" aria-label="AVENZO Home"><Image src="/avenzo-logo-premium.png" width={45} height={45} alt="" priority/><b>AVENZO<span>.</span></b></Link>
        <form className="st-search" action={searchPeople} role="search" key={search}>
          <Search size={17} aria-hidden="true"/><input name="q" aria-label="Find people" placeholder="Search people" defaultValue={search} maxLength={64}/>
        </form>
        <div className="st-top-actions"><ThemeSwitch/><Link className="st-icon" aria-label="Settings" href="/settings"><Settings2 size={19}/></Link><Link href={studioLink("profile")} aria-label="Your profile"><Avatar person={viewer} compact/></Link></div>
      </header>
      <nav className="st-mobile-quick" aria-label="More views">{nav.filter(n=>["moments","activity","saved"].includes(n.id)).map(({id,label,icon:Icon})=><Link key={id} href={studioLink(id)} aria-current={view===id?"page":undefined}><Icon size={15}/><span>{label}</span></Link>)}</nav>
      <div className="st-layout">
        <aside className="st-left">
          <nav aria-label="Main navigation" className="st-nav">
            <small>AVENZO</small>
            {nav.map(({id,label,icon:Icon})=><Link aria-current={view===id&&!post?"page":undefined} key={id} href={studioLink(id)}><Icon size={19} aria-hidden="true"/><span>{label}</span></Link>)}
          </nav>
          <button className="st-button st-primary st-compose" onClick={()=>setComposer(startKind)} disabled={!viewer}><Plus size={18}/> {startKind==="clip"?"New clip":startKind==="moment"?"New moment":"New post"}</button>
          <div className="st-account"><Link href={studioLink("profile")}><Avatar person={viewer} compact/><span><b>{viewer?.display_name||viewer?.username||"Account"}</b>{viewer&&<small>@{viewer.username}</small>}</span></Link><button className="st-icon" aria-label="Sign out" onClick={signOut}><LogOut size={17}/></button></div>
        </aside>
        <main className="st-main" aria-label={title}>
          <div className={"st-heading"+(view==="home"&&!post?" st-heading-home":"")}>
            <div><div className="st-eyebrow"><span/> {post?"CONVERSATION":view==="home"?"YOUR FEED":"AVENZO SOCIAL"}</div><h1>{title}</h1><p>{post?"A post shared on AVENZO.":descriptions[view]}</p></div>
            {post?<Link className="st-button st-subtle" href="/home"><ArrowLeft size={15}/> Feed</Link>:view==="home"||view==="clips"||view==="moments"?<button className="st-button st-primary st-mobile-compose" disabled={!viewer} onClick={()=>setComposer(startKind)}><Plus size={17}/><span>New</span></button>:null}
          </div>
          {notice&&<p className="st-notice" role="alert">{notice}</p>}
          {view==="home"&&!post&&<>
            {data&&viewer&&<section className="st-create-rail" aria-label="Quick create">
              <Avatar person={viewer}/>
              <button type="button" className="st-create-trigger" onClick={()=>setComposer("post")}>Share something…</button>
              <button type="button" className="st-icon st-create-type" onClick={()=>setComposer("moment")} title="New moment" aria-label="New moment"><ImagePlus size={18}/></button>
              <button type="button" className="st-icon st-create-type" onClick={()=>setComposer("clip")} title="New clip" aria-label="New clip"><Clapperboard size={18}/></button>
            </section>}
            {data?.moments?.length ? <section className="st-moment-shelf" aria-label="Recent moments"><header><h2>Moments</h2><Link href={studioLink("moments")}>View all <ArrowRight size={14}/></Link></header><div className="st-moments">{data.moments.map(m=><Link className="st-moment" key={m.id} href={"/home?post="+m.id}><Avatar person={m.author}/><span>{m.author?.display_name||m.author?.username||"Moment"}</span></Link>)}</div></section>:null}
            <nav className="st-feed-nav" aria-label="Feed type">
              <Link href="/home" aria-current={feed==="discover"?"page":undefined}>For you</Link>
              <Link href="/home?feed=following" aria-current={feed==="following"?"page":undefined}>Following</Link>
            </nav>
          </>}
          {error?<Empty icon={Archive} title="This view couldn't load" text={error}><button className="st-button st-subtle" onClick={refresh}>Try again</button></Empty>
           :!data?<div className="st-loading" role="status"><span/>Loading {title.toLowerCase()}…</div>
           :view==="discover"&&!post ? <div className="st-stack">{data.people?.length ? data.people.map(personLine) : <Empty icon={Search} title="No people found" text="Try a different display name or username."/>}</div>
           :view==="messages"&&!post ? <StudioMessages key={person??"list"} data={data} person={person} onChanged={onChanged}/>
           :view==="activity"&&!post ? <div className="st-stack">
              {!(data.activity?.length||data.follows?.length)&&<Empty icon={Bell} title="You're all caught up" text="Likes and follow requests will appear here."/>}
              {data.follows?.filter(f=>participant(f.follower_id)).map(f=>{const p=participant(f.follower_id)!;return <article className="st-person" key={p.id}><Link href={studioLink("profile",p.id)}><Avatar person={p}/><span><strong>{p.display_name||p.username}</strong><small>{f.approved?"followed you":"requested to follow you"}</small></span></Link>{!f.approved&&<div className="st-inline"><button className="st-button st-primary" disabled={writing} onClick={()=>act("acceptFollow",p.id)}>Accept</button><button className="st-button st-subtle" disabled={writing} onClick={()=>act("declineFollow",p.id)}>Decline</button></div>}</article>;})}
              {data.activity?.filter(a=>participant(a.user_id)).map(a=>{const p=participant(a.user_id)!;return <article className="st-person" key={a.post_id+a.user_id}><Link href={"/home?post="+a.post_id}><Avatar person={p}/><span><strong>{p.display_name||p.username}</strong><small>liked your post</small></span></Link></article>;})}
             </div>
           : <div className={view==="clips"&&!post?"st-stack st-clip-stream":"st-stack"}>
               {view==="profile"&&!post&&data.person&&<section className="st-profile"><Avatar person={data.person}/><div><h2>{data.person.display_name||data.person.username}{data.person.is_private?" · Private":""}</h2><small>@{data.person.username}</small>{data.person.bio&&<p>{data.person.bio}</p>}</div>
                 {own?<Link className="st-button st-subtle" href="/settings">Settings</Link>:<div className="st-inline"><button className="st-button st-primary" disabled={writing} onClick={()=>act(relation?"unfollow":"follow",data.person!.id)}>{relation?(relation.approved?"Unfollow":"Cancel request"):"Follow"}</button><Link className="st-button st-subtle" href={studioLink("messages",data.person.id)}>Message</Link><button className="st-button st-subtle" disabled={writing} onClick={()=>{if(window.confirm("Block this profile?"))void act("block",data.person!.id);}}>Block</button></div>}
               </section>}
               {data.posts?.length? data.posts.map(p=><FeedCard key={p.id} post={p} clipView={view==="clips"&&!post} own={p.author_id===data.viewer.id} onChanged={onChanged}/>) : <Empty icon={view==="saved"?Bookmark:view==="clips"?Clapperboard:view==="moments"?Sparkles:Home}
                 title={post?"Post unavailable":view==="profile"&&!data.person?"Profile unavailable":view==="saved"?"Nothing saved yet":view==="clips"?"No clips yet":view==="moments"?"No active moments":"Nothing in this feed yet"}
                 text={post||view==="profile"&&!data.person?"It may be private or no longer available.":view==="saved"?"Save something you want to see again.":view==="home"&&feed==="following"?"Follow people to see their posts here.":"New content will appear here as people share it."}>
                 {view==="home"&&!post&&<Link className="st-button st-subtle" href={studioLink("discover")}>Discover people <ArrowRight size={15}/></Link>}
               </Empty>}
               {data.nextBefore&&!post&&<button className="st-button st-subtle st-load-more" onClick={next} disabled={moreBusy}>{moreBusy?"Loading…":"Show more"}</button>}
             </div>}
        </main>
        <aside className="st-right" aria-label="Quick access">
          {viewer&&<section className="st-sidecard st-identity"><div className="st-identity-cover" aria-hidden="true"/><div className="st-identity-body"><Avatar person={viewer}/><h2>{viewer.display_name||viewer.username}</h2><p>@{viewer.username}</p><Link href={studioLink("profile")}>View profile <ArrowRight size={15}/></Link></div></section>}
          <section className="st-shortcuts"><span>QUICK ACCESS</span><Link href={studioLink("moments")}><Sparkles size={16}/> Moments</Link><Link href={studioLink("saved")}><Bookmark size={16}/> Saved posts</Link><Link href="/settings"><Settings2 size={16}/> Settings</Link></section>
          <div className="st-legal"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/help">Help</Link></div>
        </aside>
      </div>
      <nav className="st-mobile-nav" aria-label="Mobile navigation">{nav.filter(n=>["home","discover","clips","messages","profile"].includes(n.id)).map(({id,label,icon:Icon})=><Link key={id} href={studioLink(id)} aria-current={view===id?"page":undefined}><Icon size={20}/><span>{label}</span></Link>)}</nav>

      {composer&&viewer&&<Composer viewer={viewer} startingKind={composer} onClose={()=>setComposer(null)} onSent={()=>{if(view==="home"&&composer==="clip")router.push(studioLink("clips"));else if(view==="home"&&composer==="moment")router.push(studioLink("moments"));else refresh();setComposer(null);}}/>}
    </div>
  );
}
