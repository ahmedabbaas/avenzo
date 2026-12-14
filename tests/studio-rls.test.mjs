import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import test from "node:test";

const migration=readFileSync(new URL("../supabase/migrations/20261214160000_avenzo_studio_foundation.sql",import.meta.url),"utf8");
const users=["00000000-0000-4000-8000-000000000001","00000000-0000-4000-8000-000000000002","00000000-0000-4000-8000-000000000003"];
const [alice,bob,carol]=users;
const pglite=process.env.DB_TEST_PGLITE_PATH;
test("studio migration: account preservation, private posts, likes, saves, DMs, MFA and media", {skip: !pglite},async()=>{
  const {PGlite}=await import(pathToFileURL(pglite).href);
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth; create schema storage;
      create table auth.users (id uuid primary key, email_confirmed_at timestamptz);
      create table auth.mfa_factors(user_id uuid, status text);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal', current_setting('request.jwt.claim.aal', true)) $$;
      grant usage on schema auth,storage to authenticated,anon;
      create table public.profiles(id uuid primary key references auth.users, username text not null, display_name text, bio text, avatar_url text, is_private boolean, deactivated_at timestamptz);
      create table public.privacy_settings(user_id uuid primary key, account_private boolean, who_can_message text,who_can_comment text,who_can_follow text,story_visibility text);
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid default gen_random_uuid(), name text not null, bucket_id text not null);
      alter table storage.objects enable row level security;
      grant select,insert,delete on storage.objects to authenticated;
      create function storage.foldername(text) returns text[] language sql immutable as $$ select (string_to_array($1,'/'))[1:1] $$;
    `);
    for (const [i,id] of users.entries()){
      await db.query("insert into auth.users values($1,now())",[id]);
      await db.query("insert into public.profiles(id,username,display_name,bio,is_private) values($1,$2,$2,'bio',$3)",[id,["alice","bob","carol"][i],i===1]);
    }
    await db.query("insert into privacy_settings values ($1,true,'people_i_follow','everyone','everyone','followers')",[bob]);
    await db.exec(migration);
    assert.equal((await db.query("select count(*)::int as n from profiles")).rows[0].n,3);
    async function as(id,aal="aal1"){
      await db.exec("reset role; set role authenticated");
      await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.aal',$2,false)",[id,aal]);
    }
    await as(bob);
    const post=(await db.query("insert into studio_posts(author_id,body) values($1,'private') returning id",[bob])).rows[0].id;
    const filename=bob+"/00000000-0000-4000-8000-000000000031.jpg";
    await db.query("insert into storage.objects(name,bucket_id) values($1,'avenzo-studio-media')",[filename]);
    await db.query("insert into studio_posts(author_id,body,media_path,media_type) values($1,'photo',$2,'image')",[bob,filename]);
    await as(alice);
    const n=async(table)=> (await db.query(`select count(*)::int as n from ${table}`)).rows[0].n;
    assert.equal(await n("studio_posts"),0);assert.equal(await n("storage.objects"),0);
    await assert.rejects(db.query("insert into studio_posts(author_id,body) values($1,'wrong owner')",[bob]),/row-level security/);
    await assert.rejects(db.query("insert into studio_likes(user_id,post_id) values($1,$2)",[alice,post]),/row-level security/);
    await db.query("insert into studio_follows(follower_id,followed_id) values($1,$2)",[alice,bob]);
    assert.equal((await db.query("select approved from studio_follows")).rows[0].approved,false);
    await db.query("update studio_follows set approved=true");assert.equal(await n("studio_posts"),0);
    await assert.rejects(db.query("insert into studio_messages(sender_id,recipient_id,body) values($1,$2,'not allowed')",[alice,bob]),/row-level security/);
    await as(bob);await db.query("update studio_follows set approved=true");
    await db.query("insert into studio_follows(follower_id,followed_id) values($1,$2)",[bob,alice]);
    await as(alice);assert.equal(await n("studio_posts"),2);assert.equal(await n("storage.objects"),1);
    await db.query("insert into studio_saves(user_id,post_id) values($1,$2)",[alice,post]);
    await db.query("insert into studio_likes(user_id,post_id) values($1,$2)",[alice,post]);
    await db.query("insert into studio_comments(author_id,post_id,body) values($1,$2,'hello')",[alice,post]);
    await db.query("insert into studio_messages(sender_id,recipient_id,body) values($1,$2,'private dm')",[alice,bob]);
    await as(carol);assert.equal(await n("studio_messages"),0);assert.equal(await n("studio_saves"),0);
    await as(bob);assert.equal(await n("studio_messages"),1);
    await db.query("insert into studio_blocks(blocker_id,blocked_id) values($1,$2)",[bob,alice]);
    await as(alice);assert.equal(await n("studio_messages"),0);assert.equal(await n("studio_posts"),0);assert.equal(await n("storage.objects"),0);
    await db.exec("reset role");await db.query("insert into auth.mfa_factors values($1,'verified')",[bob]);
    await as(bob);assert.equal(await n("studio_posts"),0);
    await as(bob,"aal2");assert.equal(await n("studio_posts"),2);
    const people=await db.query("select * from studio_people('bo',null)");
    assert.equal(people.rows[0].username,"bob");assert.ok(!("phone" in people.rows[0]));
    await db.exec("reset role; set role anon");
    await assert.rejects(db.query("select * from studio_posts"),/permission denied/);
  } finally {await db.close();}
});
