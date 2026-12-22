import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanText, studioUuid } from "./contract";

type Result = { error: string; status: number } | { ok: true };
const invalid = (error: string, status = 400) => ({ error, status });

// The route provides a cookie-bound client and the verified account ID.
// Keep all writes under the existing Studio policies, including DM permissions.
export async function interact(db: SupabaseClient, user: string, input: Record<string, unknown>): Promise<Result> {
  const { action, post, person, enabled } = input;
  if (action === "like" || action === "save") {
    if (!studioUuid(post) || typeof enabled !== "boolean") return invalid("Invalid post.");
    const table = action === "like" ? "studio_likes" : "studio_saves";
    const result = enabled
      ? await db.from(table).insert({ post_id: post, user_id: user })
      : await db.from(table).delete().eq("post_id", post).eq("user_id", user);
    if (result.error && !(enabled && result.error.code === "23505")) throw result.error;
  } else if (action === "comment") {
    const body = cleanText(input.body, 400);
    if (!studioUuid(post) || !body) return invalid("Write a comment first.");
    const { error } = await db.from("studio_comments").insert({ post_id: post, author_id: user, body });
    if (error) throw error;
  } else if (action === "message" || action === "share") {
    if (!studioUuid(person) || person.toLowerCase() === user.toLowerCase()) return invalid("Choose another account.");
    let body = cleanText(input.body, 2000);
    if (action === "share") {
      if (!studioUuid(post)) return invalid("Invalid post.");
      const { data, error } = await db.from("studio_posts").select("id").eq("id", post)
        .in("kind", ["post", "clip"]).maybeSingle();
      if (error) throw error;
      if (!data) return invalid("This post is no longer available.", 404);
      body = "/home?post=" + data.id;
    }
    if (!body) return invalid("Enter your message.");
    const { error } = await db.from("studio_messages").insert({ sender_id: user, recipient_id: person, body });
    if (error) throw error;
  } else return invalid("Unknown action.");
  return { ok: true };
}
