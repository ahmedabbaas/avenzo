import type { Observation } from "./playback";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Post } from "./contract";

type Surface = "home" | "clips";
type Source = Pick<Post,"id" | "author_id" | "body" | "kind">;
type Event = { item: Source; at: string; weight: number };
type History = { follows: Set<string>; events: Event[] };

export function rankingSurface(view: string, params: URLSearchParams): Surface | null {
  if (params.has("post") || params.get("sort") === "latest") return null;
  if (view === "home" && params.get("feed") !== "following") return "home";
  return view === "clips" ? "clips" : null;
}

// Read through the same RLS client as the timeline. Inner joins drop sources
// that became private, were blocked, or were deleted since the interaction.
export async function historyFor(db: SupabaseClient, viewer: string): Promise<History> {
  const deadline = AbortSignal.timeout(1800);
  const history: History = { follows: new Set(), events: [] };
  const actions = [
    ["studio_likes", "user_id", 1],
    ["studio_saves", "user_id", 2],
    ["studio_comments", "author_id", 1.4],
  ] as const;
  const [following, ...signals] = await Promise.allSettled([
    db.from("studio_follows").select("followed_id").eq("follower_id",viewer)
      .eq("approved",true).order("created_at",{ascending:false}).limit(500).abortSignal(deadline),
    ...actions.map(async ([table, column, weight]) => {
      const result = await db.from(table)
        .select("created_at,item:studio_posts!inner(id,author_id,kind,body)")
        .eq(column,viewer).order("created_at",{ascending:false}).order("post_id").limit(40).abortSignal(deadline)
        .overrideTypes<{created_at:string;item:Source}[],{merge:false}>();
      if (result.error) return [];
      const seen = new Set<string>();
      const events: Event[] = [];
      for (const {item,created_at} of result.data ?? []) {
        if (!item?.id || item.author_id === viewer || item.kind === "moment" || seen.has(item.id)) continue;
        seen.add(item.id);
        events.push({item,at:created_at,weight});
      }
      return events;
    }),
  ]);
  if (following.status === "fulfilled") {
    for (const row of following.value.data ?? []) history.follows.add(row.followed_id);
  }
  for (const result of signals) if (result.status === "fulfilled") history.events.push(...result.value);
  return history;
}

function topics(body: string) {
  const tags = (body ?? "").normalize("NFKC").toLowerCase().match(/#[\p{L}\p{M}\p{N}_]{1,48}/gu);
  return [...new Set(tags)].slice(0,6);
}
function decay(at: string, now: number, halfLifeHours: number) {
  const age = now - Date.parse(at);
  return Number.isFinite(age) ? 2 ** (-Math.max(age,0)/(3600000*halfLifeHours)) : 0;
}

// Fit a small per-viewer logistic regression on demand. Sparse creator,
// hashtag and format features let an unseen video inherit relevant signals.
// The weights stay in this request and never enter another viewer's ranking.
export function fitPlayback(samples: Observation[], now: number) {
  const weights = new Map<string,number>();
  const seen = new Set<string>();
  const features = (item: Pick<Post,"author_id"|"body"|"kind">) => {
    const tags = topics(item.body);
    return [
      ["creator:"+item.author_id,1],["format:"+item.kind,.18],
      ...tags.map(tag=>[tag,1/Math.sqrt(tags.length)] as const),
    ] as const;
  };
  const predict = (x:ReturnType<typeof features>) => 1/(1+Math.exp(-x.reduce(
    (sum,[key,value])=>sum+value*(weights.get(key)??0),0)));
  for(const row of samples.slice(0,100).reverse()){
    const ratio=row.covered_ms/row.duration_ms;
    const complete=ratio>=.9;
    const skip=row.exited && row.watched_ms<3000 && ratio<.25;
    // A pause, background transition or progress checkpoint is not a skip.
    if(!complete && !row.exited && ratio<.5)continue;
    if(complete || skip)seen.add(row.post_id);
    const target=complete ? 1 : skip ? 0 : .65*ratio+.35*Math.min(1,row.watched_ms/30000);
    const x=features(row.item);
    const scale=decay(row.updated_at,now,24*10)*(complete||skip?1:.55);
    const residual=target-predict(x);
    for (const [key,value] of x) {
      const prior=weights.get(key)??0;
      weights.set(key,prior+.8*scale*(residual*value-.04*prior));
    }
  }
  return (post:Post)=>{
    if(post.media_type!=="video")return 0;
    return 2*predict(features(post))-1-(seen.has(post.id) ? .8 : 0);
  };
}

// Rank only this complete chronological page. Never use a ranked position
// as a database cursor: changing preferences cannot skip or repeat a page.
export function recommend(posts: Post[], surface: Surface, history: History, viewer: string, now: number, samples: Observation[] = []) {
  const affinity=fitPlayback(samples,now);
  const reels = surface === "clips";
  const authors = new Map<string,number>();
  const tags = new Map<string,number>();
  for (const {item,at,weight} of history.events) {
    const value = weight * decay(at,now,24*21) * (reels && item.kind !== "clip" ? .4 : 1);
    authors.set(item.author_id,(authors.get(item.author_id) ?? 0)+value);
    for (const tag of topics(item.body)) tags.set(tag,(tags.get(tag) ?? 0)+value);
  }
  const pool = posts.map(post => {
    const follow = history.follows.has(post.author_id);
    const creator = Math.tanh((authors.get(post.author_id) ?? 0)/3);
    const interest = Math.tanh(Math.max(0,...topics(post.body).map(t=>tags.get(t) ?? 0))/2);
    const age = decay(post.created_at,now,reels ? 72 : 24);
    const popularity = Math.min(1,Math.log1p(post.likeCount + 2*post.commentCount)/6);
    const engaged = Boolean(post.liked || post.saved);
    const learned=affinity(post);
    const baseline = reels
      ? 2*age + 1.6*popularity + 3.5*interest + 1.5*creator + Number(follow) - 3*Number(engaged)
      : 3*age + popularity + 1.6*interest + 2*creator + 2.5*Number(follow) - 1.5*Number(engaged);
    const score=baseline+learned*(reels?3.2:1.8);
    const reason = learned>.12 ? "Based on your viewing" : follow && !reels ? "Following" : interest > .2 ? "Similar topics"
      : creator > .15 ? "Creator you enjoy" : follow ? "Following"
      : popularity > .55 ? "Popular" : age >= .5 ? "Recent" : "Explore";
    return {post,score,reason,unfamiliar:!follow && creator < .1 && post.author_id !== viewer && !engaged};
  });
  const output: Post[] = [];
  const counts = new Map<string,number>();
  while (pool.length) {
    // Give unfamiliar creators a discovery slot. Keep chronological ties stable.
    const discover = output.length % (reels ? 4 : 6) === (reels ? 3 : 5);
    let best = 0, high = -Infinity;
    for (const [i,candidate] of pool.entries()) {
      const author = candidate.post.author_id;
      const score = candidate.score - (counts.get(author) ?? 0)*1.25
        - (output.at(-1)?.author_id === author ? 12 : 0)
        + (discover && candidate.unfamiliar ? 4 : 0);
      if (score > high) { best = i; high = score; }
    }
    const [{post,reason}] = pool.splice(best,1);
    counts.set(post.author_id,(counts.get(post.author_id) ?? 0)+1);
    output.push({...post,recommendation:reason});
  }
  return output;
}
