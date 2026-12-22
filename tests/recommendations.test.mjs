import {test} from "node:test";
import assert from "node:assert/strict";
import {createClient} from "@supabase/supabase-js";
import {recommend,rankingSurface,historyFor} from "../features/studio/recommendations.ts";
import {socialPage} from "../features/studio/contract.ts";

const now=Date.UTC(2026,11,22);
const date=(hours=0)=>new Date(now-hours*3600000).toISOString();
const post=(id,author_id=id,body="")=>({id,author_id,kind:"clip",body,created_at:date(),likeCount:0,commentCount:0});
const history=(follows=[],events=[])=>({follows:new Set(follows),events});
const rank=(items,h=history(),surface="home")=>recommend(items,surface,h,"me",now);
const event={at:date(),item:post("history","past","#Cricket #کرکٹ"),weight:2};

test("ranking is opt-out and never applies to following, individual posts or collections",()=>{
  for(const [view,query] of [["home","feed=following"],["clips","post=123"],["home","sort=latest"],["clips","sort=latest"],["saved",""],["profile",""],["discover",""],["moments",""]])
    assert.equal(rankingSurface(view,new URLSearchParams(query)),null);
  for(const view of ["clips","home"])assert.equal(rankingSurface(view,new URLSearchParams()),view);
});
test("feed prioritizes follows and reels favor relevant topics across creators",()=>{
  const items=[post("friend"),post("new","new","#cricket")];
  const h=history(["friend"],[event]);
  assert.equal(rank(items,h)[0].id,"friend");
  assert.equal(rank(items,h,"clips")[0].id,"new");
  assert.equal(rank(items,history(["new"]))[0].id,"new");
});
test("interests decay and Unicode hashtags work without repeated tag boosts",()=>{
  const items=[{...post("other"),likeCount:12},post("b","b","#کرکٹ #کرکٹ")];
  assert.equal(rank(items,history([],[event]))[0].id,"b");
  assert.equal(rank(items,history([],[{...event,at:date(24*365)}]))[0].id,"other");
});
test("cold start limits popularity, favors fresh posts and handles empty pages",()=>{
  assert.deepEqual(rank([]),[]);
  const old={...post("old"),created_at:date(720),likeCount:1e9};
  assert.equal(rank([old,post("new")])[0].id,"new");
  assert.equal(rank([post("a"),{...post("b"),commentCount:4}])[0].id,"b");
});
test("discovery slots, creator spacing and repeat exposure penalties",()=>{
  const items=["a","b","c","d","e","f","g"].map(x=>post(x));
  const h=history(["a","b","c","d","e","f"]);
  assert.equal(rank(items,h,"clips")[3].id,"g");
  assert.equal(rank(items,h)[5].id,"g");
  assert.equal(rank([post("a"),post("a2","a"),post("b")],history(["a"]))[1].id,"b");
  assert.equal(rank([{...post("a"),liked:true},post("b")],history(),"clips")[0].id,"b");
});
test("ranking preserves every authorized ID and the chronological page boundary",()=>{
  const rows=Array.from({length:49},(_,i)=>post(String(49-i),String(i%4)));
  const raw=structuredClone(rows);
  const page=socialPage(rows,24);
  const ordered=rank(page.items,history(["3"]));
  assert.deepEqual(ordered,rank(page.items,history(["3"])));
  assert.equal(page.nextBeforeId,rows[23].id);
  assert.deepEqual(new Set(ordered.map(x=>x.id)),new Set(rows.slice(0,24).map(x=>x.id)));
  assert.deepEqual(rows,raw);
});
test("history is viewer-scoped, excludes duplicate comments and tolerates failed sources",async()=>{
  const calls=[];
  const db=createClient("https://example.invalid","test",{auth:{persistSession:false},global:{fetch:async url=>{
    const {pathname,searchParams:q}=new URL(url);
    calls.push(pathname);
    if(pathname.endsWith("follows"))return Response.json(q.get("follower_id")==="eq.me" && q.get("approved")==="eq.true"?[{followed_id:"friend"}]:[]);
    if(pathname.endsWith("likes"))return Response.json({code:"42501"},{status:403});
    if(q.get(pathname.endsWith("comments")?"author_id":"user_id")!=="eq.me" || !q.get("select").includes("!inner"))return Response.json([]);
    return Response.json([event.item,event.item,null,post("own","me"),{...post("m"),kind:"moment"}].map(item=>({item,created_at:date()})));
  }}});
  const h=await historyFor(db,"me");
  assert.equal(calls.length,4);
  assert.deepEqual([...h.follows],["friend"]);
  assert.deepEqual(h.events.map(e=>e.weight),[2,1.4]);
});

import { fitPlayback } from "../features/studio/recommendations.ts";
import { metrics,pack,unpack,recordWatch,watchHistory } from "../features/studio/playback.ts";
const video=(id,author=id,body="#sky")=>({...post(id,author,body),media_type:"video"});
const sample=(id,ms,exited=true)=>({
  item:video(id),post_id:id,watched_ms:ms,covered_ms:ms,duration_ms:10000,exited,updated_at:date()
});
test("viewer-specific logistic model learns positive and negative preferences on unseen videos",()=>{
  const candidate=video("unseen");
  const finish=fitPlayback([sample("1",9500)],now);
  const skip=fitPlayback([sample("1",900)],now);
  assert.ok(finish(candidate)>0 && skip(candidate)<0);
  assert.ok(finish(video("other","1","#other"))>0);
  assert.equal(fitPlayback([],now)(candidate),0);
  assert.equal(finish({...candidate,media_type:"image"}),0);
  assert.equal(fitPlayback([sample("1",900,false)],now)(candidate),0);
  assert.ok(finish(video("1"))<finish(candidate));
});
test("watch time changes predictions for the same coverage, old observations fade",()=>{
  const base=sample("1",6000);
  const value=row=>fitPlayback([row],now)(video("2"));
  assert.ok(value({...base,watched_ms:20000})>value(base));
  assert.ok(value({...sample("1",9500),updated_at:date(600)})<value(sample("1",9500)));
});
test("ranking uses learned affinity in both surfaces without changing the candidate set",()=>{
  for(const surface of ["home","clips"]){
    const items=[video("a","a","#sea"),video("b")];
    const result=recommend(items,surface,history(),"me",now,[sample("1",10000)]);
    assert.deepEqual(result.map(p=>p.id),["b","a"]);
    assert.equal(result[0].recommendation,"Based on your viewing");
  }
});
const uuid=i=>"aaaaaaaa-aaaa-aaaa-aaaa-"+String(i).padStart(12,"0");
test("metrics reject impossible playback, forged labels and malformed cookies",()=>{
  const s=sample("1",1000);
  for(const patch of [{watched_ms:NaN},{duration_ms:0},{covered_ms:12000},{covered_ms:5000},{exited:"true"}])
    assert.equal(metrics({...s,...patch}),null);
  assert.equal(metrics({...s,completed:true}).completed,undefined);
  assert.deepEqual(unpack("bad","me"),[]);
  let cookie="";
  for(let i=0;i<27;i++)cookie=pack(uuid(1),unpack(cookie,uuid(1)),uuid(i),metrics(s));
  assert.equal(unpack(cookie,uuid(1)).length,24);
  assert.deepEqual(unpack(cookie,uuid(2)),[]);
  assert.ok(cookie.length<3500);
});
test("fallback rechecks video visibility and does not bypass a policy failure",async()=>{
  let visible=true,code="PGRST205";
  const db=createClient("https://example.invalid","test",{auth:{persistSession:false},global:{fetch:async url=>{
    if(new URL(url).pathname.endsWith("studio_playback"))return Response.json({code},{status:404});
    return Response.json(visible?[video(uuid(3))]:[]);
  }}});
  const save=()=>recordWatch(db,uuid(1),uuid(3),metrics(sample("1",9000)),"");
  const cookie=await save();
  assert.equal((await watchHistory(db,uuid(1),cookie)).length,1);
  visible=false;
  assert.deepEqual(await watchHistory(db,uuid(1),cookie),[]);
  await assert.rejects(save(),{code:"42501"});
  code="42501";visible=true;
  await assert.rejects(save(),{code:"42501"});
});
