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
