import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createClient } from "@supabase/supabase-js";
import { sharedPostPath, socialPage } from "../features/studio/contract.ts";

// Resolve Next's extensionless local import in Node's native TypeScript runner.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === "./contract" && context.parentURL?.endsWith("/studio/social-service.ts")
      ? "./contract.ts" : specifier, context);
  },
});
const { interact } = await import("../features/studio/social-service.ts");
hooks.deregister();
const user = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const person = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const post = "cccccccc-cccc-cccc-cccc-cccccccccccc";
function fixture(status = 201, visible = true) {
  const calls = [];
  const db = createClient("https://example.invalid", "test", {
    auth: { persistSession:false, autoRefreshToken:false },
    global: { fetch: async (url, init) => {
      calls.push({url:new URL(url),body:init.body && JSON.parse(init.body)});
      if (init.method === "GET") return Response.json(visible ? [{id:post}] : []);
      return status === 201 ? new Response(null,{status}) : Response.json({code:status===409?"23505":"42501"},{status});
    } },
  });
  return { calls, db };
}
test("ties retain the microsecond timestamp and last displayed UUID", () => {
  const rows = [post,person,user].map(id=>({id,created_at:"2026-12-22T01:02:03.123456+00:00"}));
  const page = socialPage(rows,2);
  assert.deepEqual(page.items,rows.slice(0,2));
  assert.equal(page.nextBeforeId,person);
  assert.equal(page.nextBefore,rows[1].created_at);
  assert.equal(socialPage(rows,3).nextBefore,null);
});
test("a share uses the verified sender and a local reference only", async () => {
  const {db,calls}=fixture();
  assert.deepEqual(await interact(db,user,{action:"share",person,post,sender_id:person,body:"secret"}),{ok:true});
  assert.equal(calls[0].url.searchParams.get("kind"),"in.(post,clip)");
  assert.equal(calls[0].url.searchParams.get("id"),"eq."+post);
  assert.deepEqual(calls[1].body,{sender_id:user,recipient_id:person,body:"/home?post="+post});
  assert.equal(sharedPostPath(calls[1].body.body),calls[1].body.body);
  for (const value of ["https://example.org","/home?post="+post+"&next=evil","/home?post=x"]) assert.equal(sharedPostPath(value),null);
});
test("hidden posts and expired moments cannot be shared", async () => {
  const {db,calls}=fixture(201,false);
  assert.equal((await interact(db,user,{action:"share",person,post})).status,404);
  assert.equal(calls.length,1);
});
test("invalid writes never reach storage", async () => {
  const {db,calls}=fixture();
  for(const input of [{action:"share",person:user.toUpperCase(),post},{action:"like",post,enabled:1},
    {action:"message",person,body:" "},{action:"comment",post,body:"a".repeat(401)}])
    assert.equal((await interact(db,user,input)).status,400);
  assert.equal(calls.length,0);
});
test("like and save retries succeed, removals are scoped to this user",async()=>{
  for (const action of ["like","save"]) {
    const {db,calls}=fixture(409);
    assert.deepEqual(await interact(db,user,{action,post,enabled:true,user_id:person}),{ok:true});
    assert.deepEqual(calls[0].body,{user_id:user,post_id:post});
    const removal=fixture();
    await interact(removal.db,user,{action,post,enabled:false});
    assert.equal(removal.calls[0].url.searchParams.get("user_id"),"eq."+user);
    assert.equal(removal.calls[0].url.searchParams.get("post_id"),"eq."+post);
  }
});
test("permission failures propagate for chat and comments",async()=>{
  for (const action of ["message","comment","share"]) {
    await assert.rejects(interact(fixture(403).db,user,{action,person,post,body:"hey"}),{code:"42501"});
  }
});
