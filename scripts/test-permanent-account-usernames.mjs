import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

// Optional isolated PostgreSQL runtime. Override with an absolute path to an
// existing PGlite dist/index.js when it is installed outside this checkout.
const modulePath = process.env.AVENZO_PGLITE_MODULE;
const { PGlite } = await import(
  modulePath ? pathToFileURL(modulePath).href : "@electric-sql/pglite"
);

const migration = (file) =>
  readFile(new URL("../supabase/migrations/" + file, import.meta.url), "utf8");

const base = await migration("001_avenzo.sql");
const settings = await migration("009_separate_app_and_account_settings.sql");
const permanent = await migration("20261214165301_permanent_account_usernames.sql");
const extract = (sql, start, end) => {
  const from = sql.indexOf(start);
  const to = sql.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, "legacy fixture must use exact migration SQL");
  return sql.slice(from, to);
};

const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");

async function database() {
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role supabase_auth_admin;
    create schema auth;
    grant usage on schema auth to authenticated, supabase_auth_admin;
    create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    grant insert on auth.users to supabase_auth_admin;
    ${extract(base, "create table if not exists public.username_claims", "create table if not exists public.blocks")}
    ${extract(base, "-- Public username availability check.", "-- updated_at helper.")}
    create function public.touch_updated_at() returns trigger language plpgsql
    as $$ begin new.updated_at := now(); return new; end; $$;
    create table public.blocks (blocker_id uuid, blocked_id uuid);
    ${extract(settings, "alter table public.profiles", "drop trigger if exists prevent_profile_username_change")}
    ${settings.slice(settings.indexOf("drop trigger if exists prevent_profile_username_change"))}
    alter table public.profiles enable row level security;
    alter table public.username_claims enable row level security;
    grant select, update on public.profiles to authenticated;
    create policy profiles_read_self on public.profiles for select to authenticated
      using (id = auth.uid());
    create policy profiles_update_self on public.profiles for update to authenticated
      using (id = auth.uid()) with check (id = auth.uid());
    create table public.test_history (
      author_id uuid references public.profiles(id) on delete cascade,
      value text not null
    );
  `);
  return db;
}

async function signup(db, n, username) {
  await db.exec("set role supabase_auth_admin");
  try {
    await db.query(
      "insert into auth.users(id, raw_user_meta_data) values ($1, $2)",
      [id(n), { username, display_name: "Fixture " + n }]
    );
  } finally {
    await db.exec("reset role");
  }
}

async function role(db, name, n, callback) {
  if (n) await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id(n)]);
  await db.exec("set role " + name);
  try {
    return await callback();
  } finally {
    await db.exec("reset role; reset request.jwt.claim.sub");
  }
}

async function rows(db, sql, params) {
  return (await db.query(sql, params)).rows;
}

test("current handles remain locked and historical reservations are preserved", async () => {
  const db = await database();
  try {
    await signup(db, 1, "initial");
    await signup(db, 2, "existing");
    await signup(db, 3, "deleted_a");
    await role(db, "authenticated", 1, () => db.query("select public.change_username('current')"));
    await role(db, "authenticated", 3, () => db.query("select public.change_username('deleted_b')"));
    await db.query("update public.username_claims set claimed_at = '2020-01-01' where username = 'deleted_a'");
    await db.query("delete from auth.users where id = $1", [id(3)]);
    await db.query("insert into public.test_history values ($1, 'retained')", [id(1)]);
    const profileBefore = await rows(db, "select * from public.profiles order by id");
    const authBefore = await rows(db, "select * from auth.users order by id");
    const appSettingsBefore = await rows(db, "select * from public.app_settings order by user_id");
    const privacySettingsBefore = await rows(db, "select * from public.privacy_settings order by user_id");

    await db.exec(permanent);

    assert.deepEqual(await rows(db, "select * from public.profiles order by id"), profileBefore);
    assert.deepEqual(await rows(db, "select * from auth.users order by id"), authBefore);
    assert.deepEqual(await rows(db, "select * from public.app_settings order by user_id"), appSettingsBefore);
    assert.deepEqual(await rows(db, "select * from public.privacy_settings order by user_id"), privacySettingsBefore);
    assert.deepEqual(await rows(db, "select value from public.test_history"), [{ value: "retained" }]);
    assert.deepEqual(await rows(db, "select username, is_account_username as chosen from public.username_claims order by username"), [
      { username: "current", chosen: true },
      { username: "deleted_a", chosen: false },
      { username: "deleted_b", chosen: true },
      { username: "existing", chosen: true },
      { username: "initial", chosen: false },
    ]);

    await role(db, "authenticated", 1, async () => {
      await assert.rejects(db.query("select public.change_username('new_handle')"), { code: "42501", message: "USERNAME_IMMUTABLE" });
      await assert.rejects(db.query("update public.profiles set username = 'initial'"), { code: "42501", message: "USERNAME_IMMUTABLE" });
      assert.deepEqual(
        await rows(db, "select public.change_username('  CuRrEnT  ') as handle"),
        [{ handle: "current" }]
      );
      await db.query("update public.profiles set bio = 'Profile edits still work'");
    });
    assert.deepEqual(await rows(db, "select bio from public.profiles where id = $1", [id(1)]), [{ bio: "Profile edits still work" }]);
    await role(db, "anon", null, async () => {
      await assert.rejects(db.query("select public.change_username('current')"), { code: "42501" });
      assert.deepEqual(await rows(db, "select public.is_username_available('  InItIaL  ') as old, public.is_username_available('CuRrEnT') as active, public.is_username_available('unclaimed') as new"), [{ old: false, active: false, new: true }]);
    });
    await assert.rejects(
      db.query("insert into public.username_claims(username, claimed_by) values ('another_handle', $1)", [id(1)]),
      { code: "23505", constraint: "username_claims_one_account_username" }
    );
    await assert.rejects(
      db.query("insert into public.username_claims values ('fake_legacy', $1, now(), false)", [id(1)]),
      { code: "23514", message: "USERNAME_CLAIM_MUST_BE_ACCOUNT_USERNAME" }
    );
    await assert.rejects(db.query("delete from public.username_claims where username = 'initial'"), { code: "42501", message: "USERNAME_CLAIM_IMMUTABLE" });

    await signup(db, 4, "  NeW.HANDLE  ");
    await assert.rejects(signup(db, 5, "new.handle"), { code: "23505", message: "USERNAME_TAKEN" });
    await assert.rejects(signup(db, 6, "INITIAL"), { code: "23505", message: "USERNAME_TAKEN" });
    await assert.rejects(signup(db, 7, "bad-handle"), { code: "22023", message: "INVALID_USERNAME" });
    assert.deepEqual(await rows(db, `
      select p.username, c.is_account_username as chosen,
             a.user_id is not null as app_settings, s.user_id is not null as privacy_settings
      from public.profiles p
      join public.username_claims c on c.username = p.username and c.claimed_by = p.id
      left join public.app_settings a on a.user_id = p.id
      left join public.privacy_settings s on s.user_id = p.id
      where p.id = $1
    `, [id(4)]), [{ username: "new.handle", chosen: true, app_settings: true, privacy_settings: true }]);
    assert.deepEqual(await rows(db, "select id from auth.users where id in ($1, $2, $3)", [id(5), id(6), id(7)]), []);
    await db.query("delete from public.profiles where id = $1", [id(1)]);
    await assert.rejects(
      db.query("insert into public.profiles(id, username, display_name) values ($1, 'initial', 'Fixture')", [id(1)]),
      { code: "23503", message: "ACCOUNT_USERNAME_CLAIM_REQUIRED" }
    );
    await db.query("delete from auth.users where id = $1", [id(4)]);
    await assert.rejects(signup(db, 8, "new.handle"), { code: "23505", message: "USERNAME_TAKEN" });
  } finally {
    await db.close();
  }
});

test("preflight refuses inconsistent ownership without changing legacy data", async () => {
  const db = await database();
  try {
    await signup(db, 1, "first_user");
    await signup(db, 2, "second_user");
    await db.query("update public.username_claims set claimed_by = $1 where username = 'first_user'", [id(2)]);
    await assert.rejects(
      db.exec(permanent),
      { message: "USERNAME_IDENTITY_PREFLIGHT_FAILED: profile claim mismatch" }
    );
    await db.exec("rollback");
    assert.deepEqual(await rows(db, `
      select column_name from information_schema.columns where table_schema = 'public'
      and table_name = 'username_claims' and column_name = 'is_account_username'
    `), []);
    assert.deepEqual(await rows(db, "select username from public.profiles order by username"),
      [{ username: "first_user" }, { username: "second_user" }]);
  } finally {
    await db.close();
  }
});
