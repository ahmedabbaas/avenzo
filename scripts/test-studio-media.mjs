import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const author = id(1);
const viewer = id(2);
const path = (n, ext = "mp4", owner = author) => owner + "/" + id(n) + "." + ext;
const read = (p) => readFile(new URL("../" + p, import.meta.url), "utf8");
const mp4Prefix = Buffer.from("000000186674797069736f6d0000020069736f6d6d703431", "hex");
const webmPrefix = Buffer.from("1a45dfa3874282847765626d", "hex");

async function loadTs(file, imports, runtime = {}) {
  const code = ts.transpileModule(await read(file), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  const get = (name) => name in imports ? imports[name] : require(name);
  new Function("exports", "require", ...Object.keys(runtime), code)(exports, get, ...Object.values(runtime));
  return exports;
}

test("publish probes the uploaded bytes before inserting a Reel", async () => {
  const contract = await loadTs("features/studio/contract.ts", {});
  let bytes = process.env.AVENZO_REAL_MP4 ? await readFile(process.env.AVENZO_REAL_MP4) : mp4Prefix;
  let fetchStatus = 206;
  let sign = true;
  let inserted = [];
  let signedPaths = [];
  const media = await loadTs("features/studio/media-verification.ts", {"./contract": contract}, {
    fetch: async (url, options) => {
      assert.equal(url, "https://storage.test/signed-media");
      assert.equal(options.headers.Range, "bytes=0-4095");
      assert.equal(options.redirect, "error");
      return new Response(bytes, {status: fetchStatus});
    },
  });
  const db = {
    auth: {
      getUser: async () => ({data: {user: {id: author, email_confirmed_at: "now"}}, error: null}),
      mfa: {getAuthenticatorAssuranceLevel: async () => ({data: {}, error: null})},
    },
    storage: {from: (bucket) => {
      assert.equal(bucket, contract.STUDIO_BUCKET);
      return {createSignedUrl: async (object) => {
        signedPaths.push(object);
        return {data: sign ? {signedUrl: "https://storage.test/signed-media"} : null};
      }};
    }},
    from: (table) => {
      if (table === "profiles") {
        const profile = {select: () => profile, eq: () => profile, is: () => profile,
          maybeSingle: async () => ({data: {id: author}, error: null})};
        return profile;
      }
      assert.equal(table, "studio_posts");
      return {
        insert: (row) => {
          if (row.media_path && inserted.some(existing => existing.media_path === row.media_path)) {
            return {select: () => ({single: async () => ({data: null, error: {code: "23505"}})})};
          }
          const saved = {...row, id: id(199 + inserted.length)};
          inserted.push(saved);
          return {select: () => ({single: async () => ({data: {id: saved.id}, error: null})})};
        },
        select: () => {
          const filters = {};
          const lookup = {
            eq: (key, value) => {
              filters[key] = value;
              return lookup;
            },
            maybeSingle: async () => {
              assert.deepEqual(Object.keys(filters).sort(), ["author_id", "media_path"]);
              const match = inserted.find(row =>
                row.author_id === filters.author_id && row.media_path === filters.media_path);
              return {data: match ?? null, error: null};
            },
          };
          return lookup;
        },
      };
    },
  };
  const route = await loadTs("app/api/studio/route.ts", {
    "next/server": {NextResponse: Response},
    "../../../lib/supabase/server": {createClient: async () => db},
    "../../../features/studio/contract": contract,
    "../../../features/studio/media-verification": media,
  });
  const send = (overrides = {}) => route.POST(new Request("https://avenzo.test/api/studio", {
    method: "POST",
    headers: {origin: "https://avenzo.test"},
    body: JSON.stringify({
      action: "publish", kind: "clip", body: "", mediaPath: path(10), mediaType: "video", ...overrides,
    }),
  }));
  assert.equal((await send()).status, 201);
  bytes = process.env.AVENZO_REAL_WEBM ? await readFile(process.env.AVENZO_REAL_WEBM) : webmPrefix;
  assert.equal((await send({mediaPath: path(11, "webm")})).status, 201);
  assert.equal(inserted.length, 2);
  assert.equal(inserted[1].author_id, author);
  assert.equal(inserted[1].kind, "clip");

  bytes = Buffer.from("not media");
  assert.equal((await send()).status, 422);
  assert.equal((await send({mediaPath: path(10, "mp4", viewer)})).status, 400);
  assert.equal(signedPaths.length, 3, "foreign paths never reach Storage");
  fetchStatus = 503;
  assert.equal((await send()).status, 503);
  sign = false;
  assert.equal((await send()).status, 400);
  assert.equal(inserted.length, 2, "invalid or unavailable uploads make no posts");
  assert.equal((await send({kind: "post", body: "Text only", mediaPath: null, mediaType: null})).status, 201);

  fetchStatus = 206;
  sign = true;
  bytes = mp4Prefix;
  const replay = await send();
  assert.equal(replay.status, 200);
  assert.deepEqual(await replay.json(), {ok: true, id: inserted[0].id});
  assert.equal(inserted.length, 3, "acknowledging a committed retry must not create another post");
  const changed = await send({body: "A different caption on the same upload"});
  assert.equal(changed.status, 409);
  assert.equal((await changed.json()).code, "MEDIA_ALREADY_PUBLISHED");
  assert.equal(inserted[0].body, "", "a retry must not silently overwrite the original post");
});

test("actual policies require matching owned media and keep draft/private storage scoped", async () => {
  const modulePath = process.env.AVENZO_PGLITE_MODULE;
  const { PGlite } = await import(modulePath ? pathToFileURL(modulePath).href : "@electric-sql/pglite");
  const db = new PGlite();
  const storage = "avenzo-studio-media";
  const createObject = (object, owner = author, data = {mimetype: "video/mp4", size: 1234}) =>
    db.query("insert into storage.objects(bucket_id,name,owner_id,metadata) values ($1,$2,$3,$4)", [storage, object, owner, data]);
  const createPost = (object, kind = "clip", type = "video") =>
    db.query("insert into public.studio_posts(author_id,kind,body,media_path,media_type) values ($1,$2,'fixture',$3,$4) returning id",
      [author, kind, object, type]);
  const visible = (object) => db.query("select name from storage.objects where name=$1", [object]).then((result) => result.rows.length);
  const as = async (actor, fn) => {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor]);
    await db.exec("set role authenticated");
    try { return await fn(); }
    finally { await db.exec("reset role; reset request.jwt.claim.sub"); }
  };
  try {
    await db.exec(`
      create role authenticated;
      create role anon;
      create schema auth;
      create schema storage;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as
        $$ select '{"aal":"aal1"}'::jsonb $$;
      create table auth.users(id uuid primary key, email_confirmed_at timestamptz);
      create table auth.mfa_factors(user_id uuid,status text);
      create table public.profiles(id uuid primary key, username text, display_name text, avatar_url text, bio text, is_private boolean, deactivated_at timestamptz);
      create table public.privacy_settings(user_id uuid, account_private boolean, who_can_follow text, who_can_message text, who_can_comment text, story_visibility text);
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner_id text, metadata jsonb, unique (bucket_id,name));
      create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1,'/') $$;
      alter table storage.objects enable row level security;
      grant usage on schema auth, storage to authenticated, anon;
      grant select, insert, delete on storage.objects to authenticated;
      grant select on storage.objects to anon;
    `);
    await db.exec(await read("supabase/migrations/20261214160000_avenzo_studio_foundation.sql"));
    await db.exec(await read("supabase/migrations/20261214170508_studio_media_publish_integrity.sql"));
    await db.query("insert into auth.users values ($1,now()),($2,now())", [author, viewer]);
    await db.query("insert into public.profiles(id,username,is_private) values ($1,'author',true),($2,'viewer',false)", [author, viewer]);
    assert.deepEqual((await db.query("select public,file_size_limit from storage.buckets where id=$1", [storage])).rows, [
      {public: false, file_size_limit: 25165824},
    ]);

    await as(author, async () => {
      await createObject(path(20));
      assert.equal(await visible(path(20)), 1);
      await assert.rejects(createObject(path(21, "txt")), {code: "42501"});
      await assert.rejects(createObject(path(22, "mp4", viewer)), {code: "42501"});
      await assert.rejects(createPost(path(23)), {code: "42501"});
      await createObject(path(24), author, {mimetype: "image/png", size: 120});
      await assert.rejects(createPost(path(24)), {code: "42501"});
      await createObject(path(25), author, {mimetype: "video/mp4", size: 0});
      await assert.rejects(createPost(path(25)), {code: "42501"});
      await createObject(path(26), author, {mimetype: "video/mp4", size: 25165825});
      await assert.rejects(createPost(path(26)), {code: "42501"});
      await createObject(path(27, "png"), author, {mimetype: "image/png", size: 999});
      assert.equal((await createPost(path(27, "png"), "post", "image")).rows.length, 1);
    });
    await as(viewer, async () => assert.equal(await visible(path(20)), 0));

    await createObject(path(28), viewer);
    await as(author, async () => await assert.rejects(createPost(path(28)), {code: "42501"}));
    const post = await as(author, async () => (await createPost(path(20))).rows[0].id);
    await as(viewer, async () => assert.equal(await visible(path(20)), 0));
    await as(viewer, async () => {
      await db.query("insert into public.studio_follows(follower_id,followed_id) values($1,$2)", [viewer, author]);
      assert.equal(await visible(path(20)), 0);
    });
    await as(author, async () => {
      await db.query("update public.studio_follows set approved=true where follower_id=$1 and followed_id=$2", [viewer, author]);
    });
    await as(viewer, async () => assert.equal(await visible(path(20)), 1));

    await as(author, async () => {
      const attempt = await db.query("delete from storage.objects where name=$1 returning name", [path(20)]);
      assert.equal(attempt.rows.length, 0);
    });
    await db.query("insert into public.studio_blocks(blocker_id,blocked_id) values($1,$2)", [viewer, author]);
    await as(viewer, async () => assert.equal(await visible(path(20)), 0));
    await db.exec("set role anon");
    assert.equal(await visible(path(20)), 0);
    await db.exec("reset role");
    await as(author, async () => {
      await db.query("delete from public.studio_posts where id=$1", [post]);
      assert.equal((await db.query("delete from storage.objects where name=$1 returning name", [path(20)])).rows.length, 1);
    });
  } finally {
    await db.close();
  }
});
