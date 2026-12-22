import type { SupabaseClient } from "@supabase/supabase-js";
import type { Post } from "./contract";

export const watchCookie = "avenzo_watch_v1";
export const ttl = 30*86400;
type Metrics = { watched_ms:number; duration_ms:number; covered_ms:number; exited:boolean };
type Row = Metrics & { post_id:string; updated_at:string };
type Video = Pick<Post,"id"|"author_id"|"kind"|"body">;
export type Observation = Row & { item:Video };

export function metrics(input: Record<string,unknown>): Metrics | null {
  const {watched_ms:w,duration_ms:d,covered_ms:c,exited}=input;
  function valid(n:unknown,min:number): n is number {
    return typeof n==="number" && Number.isInteger(n) && n>=min && n<=14400000;
  }
  if(!valid(w,300)||!valid(d,300)||!valid(c,1)||c>d||c>4*w||typeof exited!=="boolean")return null;
  return {watched_ms:w,duration_ms:d,covered_ms:c,exited};
}

// Treat the browser fallback as untrusted preference input. Store no captions,
// creator IDs or media URLs. Hydrate every ID again under the viewer's RLS.
export function unpack(cookie:string,viewer:string):Row[] {
  if(!cookie || cookie.length>3500)return [];
  try {
    const [owner,...items]=JSON.parse(Buffer.from(cookie,"base64url").toString());
    if(owner!==viewer||items.length>24)return [];
    const now=Date.now();
    const rows:Row[]=[];
    for(const [post_id,watched_ms,duration_ms,covered_ms,exited,time] of items){
      const data=metrics({watched_ms,duration_ms,covered_ms,exited});
      if(data && typeof post_id==="string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(post_id)
        && Number.isSafeInteger(time) && time<=now && time>=now-ttl*1000)
        rows.push({post_id,...data,updated_at:new Date(time).toISOString()});
    }
    return rows;
  } catch {return [];}
}
export function pack(viewer:string,previous:Row[],post:string,data:Metrics){
  const rows=[{post_id:post,...data,updated_at:new Date().toISOString()},...previous.filter(x=>x.post_id!==post)];
  return Buffer.from(JSON.stringify([viewer,...rows.slice(0,24).map(r=>
    [r.post_id,r.watched_ms,r.duration_ms,r.covered_ms,r.exited,Date.parse(r.updated_at)])])).toString("base64url");
}
function missing(error:{code:string}|null) {
  return error?.code==="PGRST205" || error?.code==="42P01";
}
export async function recordWatch(db:SupabaseClient,viewer:string,post:string,data:Metrics,cookie:string){
  const {error}=await db.from("studio_playback").upsert({viewer_id:viewer,post_id:post,...data},
    {onConflict:"viewer_id,post_id"});
  if(!error)return null;
  if(!missing(error))throw error;
  const visible=await db.from("studio_posts").select("id").eq("id",post).eq("media_type","video")
    .in("kind",["post","clip"]).neq("author_id",viewer).maybeSingle();
  if(visible.error)throw visible.error;
  if(!visible.data)throw {code:"42501"};
  return pack(viewer,unpack(cookie,viewer),post,data);
}

export async function watchHistory(db:SupabaseClient,viewer:string,cookie:string):Promise<Observation[]> {
  try {
    const signal=AbortSignal.timeout(1800);
    const {data,error}=await db.from("studio_playback")
      .select("post_id,updated_at,watched_ms,duration_ms,covered_ms,exited,item:studio_posts!inner(id,author_id,kind,body)")
      .eq("viewer_id",viewer).gte("updated_at",new Date(Date.now()-ttl*1000).toISOString())
      .order("updated_at",{ascending:false}).limit(100).abortSignal(signal)
      .overrideTypes<Observation[],{merge:false}>();
    if(!error)return (data??[]).filter(r=>r.item?.id && r.item.author_id!==viewer);
    if(!missing(error))return [];
    const rows=unpack(cookie,viewer);
    if(!rows.length)return [];
    const visible=await db.from("studio_posts").select("id,author_id,kind,body")
      .eq("media_type","video").in("kind",["post","clip"]).neq("author_id",viewer)
      .in("id",rows.map(r=>r.post_id)).abortSignal(signal);
    const videos=new Map((visible.data??[]).map(v=>[v.id,v]));
    return rows.flatMap(row=>{
      const item=videos.get(row.post_id);
      return item?[{...row,item}]:[];
    });
  } catch {return [];}
}
