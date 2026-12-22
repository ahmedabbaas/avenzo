export const STUDIO_BUCKET = "avenzo-studio-media";
export const MAX_MEDIA_BYTES = 24 * 1024 * 1024;
export const MEDIA = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
} as const;
export const STUDIO_VIEWS = ["home", "discover", "clips", "messages", "saved", "activity", "profile", "moments"] as const;
export type StudioView = typeof STUDIO_VIEWS[number];
export type PostKind = "post" | "moment" | "clip";
export type Card = { id: string; username: string; display_name: string | null; avatar_url: string | null };
export type Person = Card & { bio: string | null; is_private: boolean };
export type Post = {
  recommendation?: string;
  id: string; author_id: string; kind: PostKind; body: string; media_type: "image" | "video" | null;
  media_url: string | null; created_at: string; author: Card | null;
  liked: boolean; saved: boolean; likeCount: number; commentCount: number;
};
export type Message = { id: string; sender_id: string; recipient_id: string; body: string; created_at: string };
export type Comment = { id: string; author_id: string; body: string; created_at: string; author: Card | null };
export type Snapshot = {
  viewer: Card; posts?: Post[]; moments?: Post[]; people?: Person[]; person?: Person | null;
  follows?: { follower_id: string; followed_id: string; approved: boolean; created_at: string }[];
  messages?: Message[]; comments?: Comment[]; cards?: Card[]; nextBefore?: string | null; nextBeforeId?: string | null;
  activity?: { post_id: string; user_id: string; created_at: string }[];
};

export function isStudioView(value: unknown): value is StudioView {
  return typeof value === "string" && STUDIO_VIEWS.includes(value as StudioView);
}
export function studioUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
export function ownStudioMedia(path: unknown, viewer: string, mediaType: unknown): path is string {
  if (typeof path !== "string") return false;
  const parts = path.split("/");
  if (parts.length !== 2 || parts[0] !== viewer) return false;
  const [id, ext, ...tail] = parts[1].split(".");
  if (tail.length || !studioUuid(id)) return false;
  return mediaType === "image" ? ["jpg","png","webp"].includes(ext) :
    mediaType === "video" ? ["mp4","webm"].includes(ext) : false;
}
export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const body = value.trim();
  return [...body].length <= max ? body : null;
}

// A chat share stores only a relative reference. The receiving account must
// fetch the post with its own session, even after a block or privacy change.
export function sharedPostPath(body: string) {
  const prefix = "/home?post=";
  return body.startsWith(prefix) && studioUuid(body.slice(prefix.length)) ? body : null;
}

export function socialPage<T extends { id: string; created_at: string }>(rows: T[], size: number) {
  const items = rows.slice(0, size);
  const last = rows.length > size ? items.at(-1) : null;
  return { items, nextBefore: last?.created_at ?? null, nextBeforeId: last?.id ?? null };
}
