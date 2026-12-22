import { metrics, recordWatch, watchCookie, watchHistory, ttl } from "../../../features/studio/playback";
import { NextResponse } from "next/server";
import { createClient } from "../../../lib/supabase/server";
import { historyFor, rankingSurface, recommend } from "../../../features/studio/recommendations";
import { interact } from "../../../features/studio/social-service";
import { socialPage, cleanText, isStudioView, ownStudioMedia, STUDIO_BUCKET, studioUuid } from "../../../features/studio/contract";
import type { Card, Post, Snapshot } from "../../../features/studio/contract";
import { verifyStudioMediaHeader } from "../../../features/studio/media-verification";

export const dynamic = "force-dynamic";
const options = { "Cache-Control": "private, no-store" };
const pageSize = 24;
function playbackCookie(request: Request) {
  return request.headers.get("cookie")?.split(/; */).find(pair=>pair.startsWith(watchCookie+"="))?.slice(watchCookie.length+1)??"";
}
const cursorTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
type DB = Awaited<ReturnType<typeof createClient>>;
type Row = Omit<Post, "media_url" | "author" | "liked" | "saved" | "likeCount" | "commentCount"> & {
  media_path: string | null;
  studio_likes: Array<{ count: number }>;
  studio_comments: Array<{ count: number }>;
};
const selectPost = "id,author_id,kind,body,media_type,media_path,created_at,studio_likes(count),studio_comments(count)";
const response = (body: object, status = 200) => NextResponse.json(body, { status, headers: options });
function unavailable(error: unknown) {
  const code = (error as { code?: string } | null)?.code ?? "";
  if (["PGRST205", "PGRST202", "42P01", "42883"].includes(code))
    return response({ code: "STUDIO_NOT_READY", error: "The new social database is not enabled in this environment." }, 503);
  if (["42501","23514","23503"].includes(code))
    return response({ code: "NOT_ALLOWED", error: "This action is not allowed for this account or item." }, 403);
  return response({ code: "RETRY", error: "AVENZO could not complete that request. Try again." }, 503);
}
function dataOf<T>(result: { data: T | null; error: unknown }): T | null {
  if (result.error) throw result.error;
  return result.data;
}
async function account() {
  const db = await createClient();
  const { data, error } = await db.auth.getUser();
  if (error && error.name !== "AuthSessionMissingError" && error.status !== 401 && error.status !== 403) throw error;
  const user = data.user;
  if (!user?.email_confirmed_at) return { denied: response({error:"Sign in to AVENZO."},401) } as const;
  const assurance = dataOf(await db.auth.mfa.getAuthenticatorAssuranceLevel());
  if (assurance?.nextLevel === "aal2" && assurance.currentLevel !== "aal2")
    return { denied: response({error:"Complete two-factor verification."},403) } as const;
  // studio_cards checks active membership and avoids requesting protected profile columns.
  const [viewer] = await cards(db, [user.id]);
  if (!viewer) return { denied: response({error:"Your active profile could not be found."},403) } as const;
  return {db, viewer} as const;
}
async function cards(db: DB, ids: string[]) {
  const unique = [...new Set(ids)].slice(0,160);
  if (!unique.length) return [] as Card[];
  return (dataOf(await db.rpc("studio_cards",{people:unique})) ?? []) as Card[];
}
async function decorate(db: DB, rows: Row[], viewer: string) {
  if (!rows.length) return [] as Post[];
  const ids = rows.map(r=>r.id);
  const paths = rows.flatMap(r=>r.media_path?[r.media_path]:[]);
  const [authors, likes, saves, signed] = await Promise.all([
    cards(db,rows.map(p=>p.author_id)),
    db.from("studio_likes").select("post_id").eq("user_id",viewer).in("post_id",ids).then(dataOf),
    db.from("studio_saves").select("post_id").eq("user_id",viewer).in("post_id",ids).then(dataOf),
    paths.length ? db.storage.from(STUDIO_BUCKET).createSignedUrls(paths,300).then(r=>r.data??[]) : [],
  ]);
  return rows.map(({media_path, studio_likes, studio_comments, ...p})=>({
    ...p,
    author: authors.find(x=>x.id===p.author_id)??null,
    media_url: signed.find(x=>x.path===media_path)?.signedUrl??null,
    liked: Boolean(likes?.some(x=>x.post_id===p.id)),
    saved: Boolean(saves?.some(x=>x.post_id===p.id)),
    likeCount: studio_likes?.[0]?.count??0,
    commentCount: studio_comments?.[0]?.count??0,
  }));
}

export async function GET(request: Request) {
  try {
    const session=await account();
    if (session.denied) return session.denied;
    const {db,viewer}=session; const q=new URL(request.url).searchParams;
    const view=q.get("view")??"home"; const other=q.get("person"); const post=q.get("post");
    const before=q.get("before"); const beforeDate=before?new Date(before):null;
    const beforeId=q.get("beforeId");
    if ((!isStudioView(view)&&view!=="comments")||(other&&!studioUuid(other))||(post&&!studioUuid(post))||(beforeDate&&Number.isNaN(+beforeDate))
      ||(beforeId!==null&&(!studioUuid(beforeId)||!before||!cursorTime.test(before))))
      return response({error:"Invalid view or item."},400);
    const result: Snapshot={viewer};
    const discoverMedia=view==="discover"&&!post&&q.get("tab")==="media";
    if (view==="comments") {
      if (!post) return response({error:"Choose a post."},400);
      const rows=dataOf(await db.from("studio_comments").select("id,author_id,body,created_at").eq("post_id",post).order("created_at",{ascending:false}).limit(64))??[];
      const people=await cards(db,rows.map(c=>c.author_id));
      result.comments=rows.toReversed().map(c=>({...c,author:people.find(p=>p.id===c.author_id)??null}));
      return response(result);
    }
    if (view==="discover"&&!discoverMedia&&!post) {
      result.people=dataOf(await db.rpc("studio_people",{term:(q.get("q")??"").trim().replace(/^@/,"").slice(0,64),person:null}))??[];
      return response(result);
    }
    if (view==="messages") {
      let messages=db.from("studio_messages").select("id,sender_id,recipient_id,body,created_at");
      if (other) {
        // Messages cannot address their own sender (database constraint), so these
        // two participant filters match only this thread in either direction.
        const participants=[viewer.id,other];
        messages=messages.in("sender_id",participants).in("recipient_id",participants);
      }
      if (before&&beforeId) {
        // Retain Postgres timestamp precision and use the same ID tiebreaker as the sort.
        messages=messages.or(`created_at.lt.${before},and(created_at.eq.${before},id.lt.${beforeId})`);
      } else if (beforeDate) messages=messages.lt("created_at",beforeDate.toISOString());
      const data=dataOf(await messages.order("created_at",{ascending:false}).order("id",{ascending:false}).limit(61))??[];
      const {items:page,nextBefore,nextBeforeId}=socialPage(data,60);
      result.messages=other?page.toReversed():page;
      result.nextBefore=nextBefore;
      result.nextBeforeId=nextBeforeId;
      result.cards=await cards(db,[...page.flatMap(m=>[m.sender_id,m.recipient_id]),...(other?[other]:[])]);
      return response(result);
    }
    if (view==="activity") {
      const own=dataOf(await db.from("studio_posts").select("id").eq("author_id",viewer.id).order("created_at",{ascending:false}).limit(60))??[];
      const follows=dataOf(await db.from("studio_follows").select("follower_id,followed_id,approved,created_at").eq("followed_id",viewer.id).order("created_at",{ascending:false}).limit(40))??[];
      const likes=own.length?dataOf(await db.from("studio_likes").select("post_id,user_id,created_at").in("post_id",own.map(x=>x.id)).neq("user_id",viewer.id).order("created_at",{ascending:false}).limit(40))??[]:[];
      result.activity=likes;result.follows=follows;
      result.cards=await cards(db,[...follows.map(f=>f.follower_id),...likes.map(l=>l.user_id)]);
      return response(result);
    }
    // Empty inner embeds filter membership without limiting the collection
    // to a preloaded list of IDs or changing the independent like count.
    const collection=!post && view==="saved";
    const liked=collection && q.get("tab")==="liked";
    const source=db.from("studio_posts");
    let posts=liked ? source.select(`${selectPost},mine:studio_likes!inner()`)
      : collection ? source.select(`${selectPost},mine:studio_saves!inner()`) : source.select(selectPost);
    if (collection) posts=posts.eq("mine.user_id",viewer.id);
    if (post) posts=posts.eq("id",post);
    else if (discoverMedia) {
      // Keep the existing authenticated post and signed-media RLS boundaries.
      posts=posts.in("kind",["post","clip"]).not("media_path","is",null);
    }
    else if (view==="clips") posts=posts.eq("kind","clip");
    else if (view==="profile") posts=posts.eq("kind",q.get("tab")==="reels"?"clip":"post");
    else if (view==="moments") posts=posts.eq("kind","moment").gt("created_at",new Date(Date.now()-86400000).toISOString());
    else posts=posts.neq("kind","moment");
    if (!post && view==="profile") {
      const person=other??viewer.id;
      const records=dataOf(await db.rpc("studio_people",{term:"",person}))??[];
      result.person=records[0]??null;
      result.follows=dataOf(await db.from("studio_follows").select("follower_id,followed_id,approved,created_at").eq("follower_id",viewer.id).eq("followed_id",person))??[];
      posts=posts.eq("author_id",person);
    }
    if (!post && view==="home" && q.get("feed")==="following") {
      const follows=dataOf(await db.from("studio_follows").select("followed_id").eq("follower_id",viewer.id).eq("approved",true).limit(300))??[];
      posts=posts.in("author_id",[viewer.id,...follows.map(f=>f.followed_id)]);
    }
    if (before && beforeId) {
      posts=posts.or(`created_at.lt.${before},and(created_at.eq.${before},id.lt.${beforeId})`);
    } else if (beforeDate) posts=posts.lt("created_at",beforeDate.toISOString());
    const surface=rankingSurface(view,q);
    const [rows,moments,history,observations]=await Promise.all([
      posts.order("created_at",{ascending:false}).order("id",{ascending:false}).limit(post?1:pageSize+1).then(r=>dataOf<Row[]>(r)),
      view==="home"&&!post&&!before ? db.from("studio_posts").select(selectPost).eq("kind","moment")
        .gt("created_at",new Date(Date.now()-86400000).toISOString()).order("created_at",{ascending:false}).limit(12).then(dataOf) : [],
      surface ? historyFor(db,viewer.id) : null,
      surface && q.get("watch")!=="off" ? watchHistory(db,viewer.id,playbackCookie(request)) : [],
    ]);
    const {items:feed,nextBefore,nextBeforeId}=socialPage(rows??[],pageSize);
    const decorated=await decorate(db,[...feed,...(moments??[])],viewer.id);
    const page=decorated.slice(0,feed.length);
    result.posts=surface && history ? recommend(page,surface,history,viewer.id,Date.now(),observations) : page;
    result.moments=decorated.slice(feed.length);
    result.nextBefore=nextBefore;
    result.nextBeforeId=nextBeforeId;
    return response(result);
  } catch(error) { return unavailable(error); }
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host")?.toLowerCase();
    const fetchSite = request.headers.get("sec-fetch-site");
    let sameOrigin = false;
    try {
      const url = new URL(origin ?? "");
      // Next may normalize Request.url to an internal listener. Match the
      // actual Host header instead of depending on the internal origin.
      sameOrigin = (url.protocol === "http:" || url.protocol === "https:") &&
        (url.host.toLowerCase() === host || url.origin === new URL(request.url).origin);
    } catch { /* Missing and invalid origins are denied. */ }
    if (!sameOrigin || fetchSite === "cross-site" || fetchSite === "same-site")
      return response({error:"Open AVENZO to send this request."},403);
    if (Number(request.headers.get("content-length")??0)>16384) return response({error:"Request is too large."},413);
    const raw=await request.text();
    if(raw.length>16384) return response({error:"Request is too large."},413);
    let input: Record<string,unknown>;
    try { const value=JSON.parse(raw); if(!value||typeof value!=="object"||Array.isArray(value)) throw Error(); input=value; }
    catch { return response({error:"Invalid request."},400); }
    const session=await account();
    if (session.denied) return session.denied;
    const {db,viewer}=session;const user=viewer.id; const {action,post,person}=input;
    if (action==="watch") {
      const sample=metrics(input);
      if(!studioUuid(post)||!sample||input.viewer!==user)return response({error:"Invalid viewing session."},400);
      const cookie=await recordWatch(db,user,post,sample,playbackCookie(request));
      const result=response({ok:true});
      if(cookie || playbackCookie(request))result.cookies.set(watchCookie,cookie??"",{
        path:"/api/studio",httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",maxAge:cookie?ttl:0
      });
      return result;
    }
    if (action==="publish") {
      const {kind,mediaPath,mediaType}=input; const body=cleanText(input.body,1200);
      if ((kind!=="post"&&kind!=="clip"&&kind!=="moment")||body===null||(!body&&!mediaPath)||
       (kind==="clip"&&mediaType!=="video")||(mediaPath?!ownStudioMedia(mediaPath,user,mediaType):mediaType!=null))
        return response({error:"Add a valid caption or supported media."},400);
      if(mediaPath&&typeof mediaPath==="string") {
        const signed = await db.storage.from(STUDIO_BUCKET).createSignedUrl(mediaPath, 30);
        if (!signed.data?.signedUrl) return response({error:"The media upload could not be found. Try again."},400);
        const verified = await verifyStudioMediaHeader(signed.data.signedUrl, mediaPath);
        if (verified === "missing") return response({error:"The media upload could not be found. Try again."},400);
        if (verified === "invalid") return response({error:"This file does not match a supported media format. Select another file."},422);
        if (verified === "unavailable") return response({error:"Media could not be checked right now. Try publishing again."},503);
      }
      const inserted = await db.from("studio_posts")
        .insert({author_id:user,kind,body,media_path:mediaPath??null,media_type:mediaType??null})
        .select("id").single();
      if (inserted.error?.code === "23505" && typeof mediaPath === "string" && mediaPath) {
        // The composer reuses a successfully uploaded file when it retries.
        // If the first publish committed but its response was lost, recover
        // that exact post without changing or duplicating it.
        const existing = dataOf<Pick<Post, "id" | "kind" | "body" | "media_type">>(await db.from("studio_posts")
          .select("id,kind,body,media_type").eq("author_id",user).eq("media_path",mediaPath).maybeSingle());
        if (existing) {
          if (existing.kind === kind && existing.body === body && existing.media_type === mediaType) {
            return response({ok:true,id:existing.id});
          }
          return response({code:"MEDIA_ALREADY_PUBLISHED",error:"This upload is already published. Choose another file to start a new post."},409);
        }
      }
      const row = dataOf<{id:string}>(inserted);
      return response({ok:true,id:row?.id},201);
    }
    if (action==="like"||action==="save"||action==="comment"||action==="message"||action==="share") {
      const result=await interact(db,user,input);
      return "error" in result ? response({error:result.error},result.status) : response(result);
    }
    if(action==="deletePost"){
      if(!studioUuid(post)) return response({error:"Invalid post."},400);
      const row=dataOf<{media_path:string|null}>(await db.from("studio_posts").delete().eq("id",post).eq("author_id",user).select("media_path").maybeSingle());
      if(!row) return response({error:"Post not found."},404);
      if(row.media_path) await db.storage.from(STUDIO_BUCKET).remove([row.media_path]);
    } else if(action==="follow"||action==="unfollow"||action==="acceptFollow"||action==="declineFollow"||action==="block"||action==="unblock"){
      if(!studioUuid(person)||person===user) return response({error:"Choose another account."},400);
      if(action==="follow"){
        const result=await db.from("studio_follows").insert({follower_id:user,followed_id:person});
        if(result.error?.code!=="23505") dataOf(result);
      } else if(action==="unfollow") dataOf(await db.from("studio_follows").delete().eq("follower_id",user).eq("followed_id",person));
      else if(action==="acceptFollow") dataOf(await db.from("studio_follows").update({approved:true}).eq("followed_id",user).eq("follower_id",person));
      else if(action==="declineFollow") dataOf(await db.from("studio_follows").delete().eq("followed_id",user).eq("follower_id",person));
      else if(action==="block") {
        const result=await db.from("studio_blocks").insert({blocker_id:user,blocked_id:person});
        if(result.error?.code!=="23505") dataOf(result);
      } else dataOf(await db.from("studio_blocks").delete().eq("blocker_id",user).eq("blocked_id",person));
    } else return response({error:"Unknown action."},400);
    return response({ok:true});
  } catch(error) { return unavailable(error); }
}
