"use client";

import { observePlayback } from "./watch-player";
import Link from "next/link";
import { ArrowLeft, Bookmark, Camera, Heart, ImagePlus, Link2, MessageCircle, Send, Trash2, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { createClient } from "../../lib/supabase/client";
import { SUPABASE_URL } from "../../lib/supabase/config";
import { useRuntimePreferences } from "../settings/lib/runtime-preferences";
import { MAX_MEDIA_BYTES, MEDIA, STUDIO_BUCKET } from "./contract";
import type { Card, Comment, Post, PostKind, Snapshot } from "./contract";

const display=(p?:Card|null)=>p?.display_name||p?.username||"AVENZO member";
function relativeTime(value:string){
  const age=Math.max(0,Date.now()-Date.parse(value)); const mins=Math.floor(age/60000);
  return mins<1?"Just now":mins<60?mins+"m ago":mins<1440?Math.floor(mins/60)+"h ago":new Date(value).toLocaleDateString();
}
export async function studioGet(query:string,signal?:AbortSignal):Promise<Snapshot>{
  const res=await fetch("/api/studio?"+query,{signal,cache:"no-store"});
  if(!res.ok){const json=await res.json().catch(()=>null);throw Error(json?.error||"The app is temporarily unavailable.");}
  return res.json();
}
export async function studioSend(input:object){
  const res=await fetch("/api/studio",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
  if(!res.ok){const j=await res.json().catch(()=>null);throw Error(j?.error||"The action could not be completed.");}
  return res.json();
}
export function useRefresh(){
  const [counter,setCounter]=useState(0);
  const tick=useCallback(()=>setCounter(v=>v+1),[]);
  return [counter,tick] as const;
}
export function storageUrl(value?:string|null) {
  if(!value)return null;
  try{
    const u=new URL(value);
    return u.origin===new URL(SUPABASE_URL).origin && u.pathname.startsWith("/storage/v1/object/")?u.href:null;
  }catch{return null;}
}
export function Avatar({person,compact=false}:{person?:Card|null;compact?:boolean}){
  const src=storageUrl(person?.avatar_url);
  return <span className={"st-avatar"+(compact?" st-avatar-small":"")} aria-hidden="true">{src?
    // eslint-disable-next-line @next/next/no-img-element -- Storage avatars are already resized and may use private URLs.
    <img src={src} alt="" decoding="async" loading="lazy"/>: display(person).trim().at(0)?.toUpperCase()||"A"}</span>;
}
export function Empty({icon:Icon,title,text,children}:{icon:LucideIcon;title:string;text:string;children?:ReactNode}){
  return <section className="st-empty"><span><Icon size={24} aria-hidden="true"/></span><h2>{title}</h2><p>{text}</p>{children}</section>;
}
function StudioVideo({src,active,post,viewer}:{src:string;active:boolean;post:string;viewer?:string}){
  const video=useRef<HTMLVideoElement>(null);
  useEffect(()=>{
    const element=video.current;
    if(element && viewer)return observePlayback(element,post,viewer);
  },[post,viewer,src]);
  const {media_autoplay_videos,data_saving_mode,use_less_mobile_data}=useRuntimePreferences();
  useEffect(()=>{
    const element=video.current;
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
    if(!element||!active||!media_autoplay_videos||data_saving_mode||use_less_mobile_data||reduced.matches||!window.IntersectionObserver)return;
    let inView=false;
    const playback=()=>{
      if(inView&&!document.hidden&&!reduced.matches){element.muted=true;void element.play().catch(()=>undefined);}
      else element.pause();
    };
    const observer=new IntersectionObserver(([entry])=>{inView=entry.isIntersecting&&entry.intersectionRatio>=.64;playback();},{threshold:0.64});
    observer.observe(element);
    document.addEventListener("visibilitychange",playback);
    return()=>{observer.disconnect();document.removeEventListener("visibilitychange",playback);element.pause();};
  },[src,active,media_autoplay_videos,data_saving_mode,use_less_mobile_data]);
  return <video ref={video} className="st-post-media" src={src} controls preload={data_saving_mode?"none":"metadata"} playsInline aria-label="AVENZO post video"/>;
}
export function FeedCard({post,own,trackingViewer,onShare,clipView=false,activeClip=clipView,onChanged}:{post:Post;own:boolean;trackingViewer?:string;onShare?:(id:string)=>void;clipView?:boolean;activeClip?:boolean;onChanged:(updated?:Post)=>void}){
  const [comments,setComments]=useState<Comment[]|null>(null);
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [comment,setComment]=useState("");
  const [warning,setWarning]=useState("");
  const [copied,setCopied]=useState(false);
  async function copyLink(){
    try{
      const url=new URL("/home?post="+post.id,window.location.origin);
      await navigator.clipboard.writeText(url.href);
      setCopied(true);
    }catch{setWarning("Could not copy the link. Open the post to copy its address.");}
  }
  async function run(action:string,extra:object={}){
    if(busy)return false;
    setBusy(true);setWarning("");
    try{
      await studioSend({action,post:post.id,...extra});
      if(action==="like")onChanged({...post,liked:!post.liked,likeCount:Math.max(0,post.likeCount+(post.liked?-1:1))});
      else if(action==="save")onChanged({...post,saved:!post.saved});
      else if(action==="comment")onChanged({...post,commentCount:post.commentCount+1});
      else onChanged();
      return true;
    }
    catch(e){setWarning((e as Error).message);return false;}
    finally{setBusy(false);}
  }
  async function commentsNow(){
    try{setComments((await studioGet("view=comments&post="+post.id)).comments??[]);}
    catch(e){setWarning((e as Error).message);}
  }
  const media=storageUrl(post.media_url);
  return <article className={"st-post"+(clipView?" st-clip-card":"")}>
    <header className="st-post-head">
      <Link href={"/home?view=profile&person="+post.author_id}><Avatar person={post.author}/><span><strong>{display(post.author)}</strong><small suppressHydrationWarning>{post.author?"@"+post.author.username+" · ":""}{relativeTime(post.created_at)}{post.recommendation&&<span className="st-reason"> · {post.recommendation}</span>}</small></span></Link>
      {post.kind!=="post"&&<span className="st-chip">{post.kind==="clip"?"Reel":"Moment"}</span>}
      {own&&<button type="button" className="st-icon st-remove" disabled={busy} aria-label="Delete post" onClick={()=>{if(window.confirm("Delete this post?"))void run("deletePost");}}><Trash2 size={16}/></button>}
    </header>
    {!media&&post.body&&<p className="st-post-copy">{post.body}</p>}
    {media&&(post.media_type==="video"?
      <StudioVideo src={media} active={activeClip} post={post.id} viewer={own||post.kind==="moment"?undefined:trackingViewer}/>:
      // eslint-disable-next-line @next/next/no-img-element -- signed private URLs must not be cached by the Next image service.
      <img className="st-post-media" onDoubleClick={()=>{if(!post.liked)void run("like",{enabled:true});}} src={media} alt="Image attached to this post" loading="lazy" decoding="async"/>)}
    <footer className="st-post-actions">
      <button aria-label={post.liked?"Unlike":"Like"} aria-pressed={post.liked} className="st-icon st-likes" disabled={busy} onClick={()=>run("like",{enabled:!post.liked})}><Heart size={19}/><span>{post.likeCount}</span></button>
      <button className="st-icon" aria-expanded={open} aria-label="Comments" onClick={()=>{setOpen(!open); if(!open)void commentsNow();}}><MessageCircle size={18}/><span>{post.commentCount}</span></button>
      {onShare&&post.kind!=="moment"&&<button type="button" className="st-icon" aria-label="Send in chat" aria-haspopup="dialog" onClick={()=>onShare(post.id)}><Send size={18}/></button>}
      <button type="button" className="st-icon" aria-label="Copy post link" title={copied?"Copied":"Copy link"} onClick={copyLink}><Link2 size={18}/><span className="st-action-label" role="status">{copied?"Copied":""}</span></button>
      <button className="st-icon st-save" aria-label={post.saved?"Remove from saved":"Save post"} aria-pressed={post.saved} disabled={busy} onClick={()=>run("save",{enabled:!post.saved})}><Bookmark size={18}/></button>
    </footer>
    {media&&post.body&&<p className="st-post-copy">{post.body}</p>}
    {warning&&<p className="st-notice" role="alert">{warning}</p>}
    {open&&<section className="st-comments" aria-label="Comments">
      {comments===null?<p role="status">Loading comments…</p>:comments.length===0?<p>No comments yet.</p>:comments.map(c=><div key={c.id}><Avatar person={c.author} compact/><span><strong>{display(c.author)}</strong><p>{c.body}</p></span></div>)}
      <form onSubmit={async e=>{e.preventDefault();if(await run("comment",{body:comment})){setComment("");await commentsNow();}}}>
        <input value={comment} onChange={e=>setComment(e.target.value)} placeholder="Add a comment" aria-label="Add a comment" maxLength={400} required/>
        <button className="st-button st-subtle" disabled={busy||!comment.trim()}>Send</button>
      </form>
    </section>}
  </article>;
}
export function Composer({viewer,startingKind,onClose,onSent}:{viewer:Card;startingKind:PostKind;onClose:()=>void;onSent:(kind:PostKind)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [kind,setKind]=useState(startingKind);
  const [caption,setCaption]=useState("");
  const [file,setFile]=useState<File|null>(null);
  const [preview,setPreview]=useState<string|null>(null);
  const fileInput=useRef<HTMLInputElement>(null);
  const uploaded=useRef<{file:File; path:string}|null>(null);
  const [phase,setPhase]=useState<"upload"|"publish"|null>(null);
  const [problem,setProblem]=useState("");
  const busy=phase!==null;
  useEffect(()=>{const d=dialog.current;d?.showModal();return()=>d?.close();},[]);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  function selectFile(next:File|null){
    setProblem("");
    if(next&&(!(next.type in MEDIA)||next.size>MAX_MEDIA_BYTES||next.size<1)){
      setProblem("Choose a JPG, PNG, WebP, MP4 or WebM file up to 24 MB.");
      if(fileInput.current)fileInput.current.value="";
      setFile(null);setPreview(null);uploaded.current=null;
      return;
    }
    if(uploaded.current?.file!==next)uploaded.current=null;
    setFile(next);
    setPreview(next?URL.createObjectURL(next):null);
    if(!next&&fileInput.current)fileInput.current.value="";
  }
  async function publish(e:FormEvent){
    e.preventDefault(); if(busy)return;
    setProblem(""); const body=caption.trim();
    const ext=file?MEDIA[file.type as keyof typeof MEDIA]:undefined;
    if(file&&(!ext||file.size>MAX_MEDIA_BYTES||file.size<1)){setProblem("Choose a JPG, PNG, WebP, MP4 or WebM up to 24 MB.");return;}
    const type=file?(file.type.startsWith("video/")?"video":"image"):null;
    if(kind==="clip"&&type!=="video"){setProblem("A reel needs an MP4 or WebM video.");return;}
    if(!body&&!file){setProblem("Write something or attach media first.");return;}
    setPhase(file?"upload":"publish");let mediaPath:string|null=null;
    try{
      if(file&&ext){
        if(uploaded.current?.file===file) mediaPath=uploaded.current.path;
        else {
          mediaPath=viewer.id+"/"+crypto.randomUUID()+"."+ext;
          const {error}=await createClient().storage.from(STUDIO_BUCKET).upload(mediaPath,file,{contentType:file.type,upsert:false});
          if(error)throw Error("Media could not be uploaded. Check your connection and try again.");
          uploaded.current={file,path:mediaPath};
        }
      }
      setPhase("publish");
      await studioSend({action:"publish",kind,body,mediaPath,mediaType:type});
      onSent(kind);
    }catch(e){setProblem((e as Error).message);}
    finally{setPhase(null);}
  }
  return <dialog className="st-dialog" ref={dialog} aria-labelledby="st-compose-title" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
    <div className="st-dialog-head"><div><div className="st-eyebrow"><span/> CREATE</div><h2 id="st-compose-title">Share something.</h2></div><button type="button" className="st-icon" onClick={onClose} disabled={busy} aria-label="Close composer"><X size={21}/></button></div>
    <form onSubmit={publish} className="st-create-form">
      <div className="st-inline" aria-label="Post format">{(["post","moment","clip"] as const).map(x=><button className={"st-button "+(kind===x?"st-primary":"st-subtle")} type="button" aria-pressed={kind===x} disabled={busy} onClick={()=>setKind(x)} key={x}>{x==="clip"?"Reel":x[0].toUpperCase()+x.slice(1)}</button>)}</div>
      <label>Caption<textarea value={caption} onChange={e=>setCaption(e.target.value)} placeholder="What would you like to share?" maxLength={1200} rows={4} disabled={busy}/></label>
      {preview&&file&&<div className="st-attachment-preview">
        {file.type.startsWith("video/")?<video src={preview} controls playsInline preload="metadata" aria-label="Selected video preview"/>:
        // eslint-disable-next-line @next/next/no-img-element -- blob previews are local, not server-optimized images.
        <img src={preview} alt="Selected attachment preview"/>}
        <button type="button" className="st-icon" aria-label="Remove attachment" disabled={busy} onClick={()=>selectFile(null)}><X size={17}/></button>
      </div>}
      <label className="st-file-input"><ImagePlus size={17}/><span>{file?.name||(kind==="clip"?"Choose a video":"Attach image or video")}</span><input type="file" ref={fileInput} disabled={busy} accept={kind==="clip"?"video/mp4,video/webm":Object.keys(MEDIA).join(",")} onChange={e=>{const next=e.target.files?.[0];if(next)selectFile(next);}}/></label>
      <small className="st-attachment-hint">{kind==="clip"?"MP4 or WebM · up to 24 MB · vertical video recommended":"Photos and videos · up to 24 MB"}</small>
      {problem&&<p className="st-notice" role="alert">{problem}</p>}
      {busy&&<p className="st-attachment-hint" role="status">{phase==="upload"?"Uploading your media…":"Publishing to AVENZO…"}</p>}
      <button className="st-button st-primary" disabled={busy}>{busy?(phase==="upload"?"Uploading…":"Publishing…"):"Publish"}</button>
    </form>
  </dialog>;
}
export function StudioMessages({data,person,onChanged}:{data:Snapshot;person?:string;onChanged:()=>void}){
  const [draft,setDraft]=useState("");
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState("");
  const messages=data.messages??[];
  const displayCard=(id:string)=>data.cards?.find(x=>x.id===id);
  const other=person?displayCard(person):undefined;
  const items=Array.from(new Map(messages.map(m=>{
    const contact=m.sender_id===data.viewer.id?m.recipient_id:m.sender_id;
    return [contact,m] as const;
  }).reverse()).values()).reverse();
  const list=items.filter(m=>displayCard(m.sender_id===data.viewer.id?m.recipient_id:m.sender_id));
  async function send(e:FormEvent){
    e.preventDefault();if(!person||busy||!draft.trim())return;
    setBusy(true);setProblem("");
    try{await studioSend({action:"message",person,body:draft});setDraft("");onChanged();}
    catch(e){setProblem((e as Error).message);}
    finally{setBusy(false);}
  }
  if(person&&!other)return <Empty icon={MessageCircle} title="Conversation unavailable" text="This profile may be inaccessible."><Link className="st-button st-subtle" href="/home?view=messages">Back to messages</Link></Empty>;
  if(person&&other)return <section className="st-inbox">
    <header><Link href="/home?view=messages" aria-label="Back to messages" className="st-icon"><ArrowLeft size={19}/></Link><Avatar person={other}/><div><strong>{display(other)}</strong><small>@{other.username}</small></div><button className="st-button st-subtle" onClick={onChanged}>Refresh</button></header>
    <div className="st-timeline">{messages.length?messages.map(m=><div className={m.sender_id===data.viewer.id?"st-bubble st-self":"st-bubble"} key={m.id}><p>{m.body}</p><small suppressHydrationWarning>{relativeTime(m.created_at)}</small></div>):<p>Say hello to start the conversation.</p>}</div>
    {problem&&<p role="alert" className="st-notice">{problem}</p>}
    <form onSubmit={send} className="st-message-form"><input value={draft} onChange={e=>setDraft(e.target.value)} aria-label="Write a message" placeholder="Write a message" maxLength={2000} required/><button className="st-button st-primary" aria-label="Send message" disabled={busy||!draft.trim()}><Send size={17}/></button></form>
  </section>;
  return list.length?<div className="st-stack">{list.map(m=>{const id=m.sender_id===data.viewer.id?m.recipient_id:m.sender_id;const p=displayCard(id);return <article className="st-person" key={id}><Link href={"/home?view=messages&person="+id}><Avatar person={p}/><span><strong>{display(p)}</strong><small className="st-short-message">{m.body}</small></span></Link><small suppressHydrationWarning>{relativeTime(m.created_at)}</small></article>;})}</div>:
    <Empty icon={Camera} title="Start a conversation" text="Find someone on Discover and send them a message."><Link className="st-button st-subtle" href="/home?view=discover">Find people</Link></Empty>;
}
