import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const override = process.env.AVENZO_PGLITE_MODULE;
const { PGlite } = await import(override ? pathToFileURL(override).href : "@electric-sql/pglite");
const migration = (name) => readFile(new URL("../supabase/migrations/" + name, import.meta.url), "utf8");
const studio = await migration("20261214160000_avenzo_studio_foundation.sql");
const accessSql = await migration("20261214180000_restore_own_settings_profile.sql");
const extract = (from, until) => studio.slice(studio.indexOf(from), studio.indexOf(until, studio.indexOf(from) + from.length));
const id = (last) => "00000000-0000-4000-8000-" + String(last).padStart(12,"0");

test("real Studio membership and own settings with restricted profile columns", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create schema studio_private;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as
        $$ select jsonb_build_object('aal',current_setting('test.aal',true)) $$;
      create table auth.users(id uuid primary key,email_confirmed_at timestamptz);
      create table auth.mfa_factors(user_id uuid,status text);
      create table public.profiles(
        id uuid primary key,username text,display_name text,bio text,avatar_url text,website text,
        gender text,date_of_birth date,verified boolean,created_at timestamptz,theme_colors jsonb,
        deactivated_at timestamptz);
      create table public.studio_blocks(blocker_id uuid,blocked_id uuid);
      alter table public.profiles enable row level security;
      create policy profile_visible on public.profiles for select to authenticated using (deactivated_at is null);
      grant select(id,username,display_name,avatar_url) on public.profiles to authenticated;
      ${extract("create function studio_private.member()", "create function studio_private.follows(")}
      ${extract("create function public.studio_cards(people", "insert into storage.buckets")}
      insert into auth.users values ('${id(1)}',now()),('${id(2)}',now()),('${id(3)}',null),('${id(4)}',now());
      insert into auth.mfa_factors values ('${id(2)}','verified');
      insert into public.profiles (id,username,date_of_birth,deactivated_at) values
        ('${id(1)}','first','1988-01-06',null),('${id(2)}','second','2000-01-01',null),
        ('${id(3)}','unconfirmed',null,null),('${id(4)}','inactive',null,now());
    `);
    await db.exec(accessSql);
    await db.exec("set role anon");
    assert.equal((await db.query("select has_function_privilege(current_user,'public.avenzo_own_settings_profile()','execute') as allowed")).rows[0].allowed, false);
    await db.exec("reset role; set role authenticated");
    for (const [account, aal, expected] of [[1,"aal1","first"],[2,"aal1",null],[2,"aal2","second"],[3,"aal1",null],[4,"aal1",null],[0,"aal1",null]]) {
      await db.query("select set_config('test.uid',$1,false),set_config('test.aal',$2,false)",[account?id(account):"",aal]);
      const {rows:[settings]}=await db.query("select public.avenzo_own_settings_profile() as profile");
      assert.equal(settings.profile?.username??null,expected);
      const {rows: cards}=await db.query("select * from public.studio_cards(array[$1]::uuid[])",[id(account)]);
      assert.equal(cards[0]?.username??null,expected);
      if (account===1) assert.equal(settings.profile.date_of_birth,"1988-01-06");
    }
    const {rows:[acl]}=await db.query("select has_column_privilege(current_user,'public.profiles','date_of_birth','select') as can_list_birthdays");
    assert.equal(acl.can_list_birthdays,false);
  } finally { await db.close(); }
});
