-- Keep one recent observation per account/video. No creator-facing analytics.
begin;
create table public.studio_playback (
  viewer_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  post_id uuid not null references public.studio_posts(id) on delete cascade,
  watched_ms integer not null check (watched_ms between 300 and 14400000),
  duration_ms integer not null check (duration_ms between 300 and 14400000),
  covered_ms integer not null check (covered_ms between 1 and duration_ms and covered_ms <= 4 * watched_ms),
  exited boolean not null,
  completed boolean generated always as (covered_ms * 10 >= duration_ms * 9) stored,
  skipped boolean generated always as (exited and watched_ms < 3000 and covered_ms * 4 < duration_ms) stored,
  updated_at timestamptz not null default now(),
  primary key(viewer_id,post_id)
);
create index studio_playback_recent on public.studio_playback(viewer_id,updated_at desc,post_id);
alter table public.studio_playback enable row level security;
revoke all on public.studio_playback from public,anon,authenticated;
grant select,delete on public.studio_playback to authenticated;
grant insert(viewer_id,post_id,watched_ms,duration_ms,covered_ms,exited),
      update(viewer_id,post_id,watched_ms,duration_ms,covered_ms,exited)
      on public.studio_playback to authenticated;
create policy playback_owner on public.studio_playback for all to authenticated
using (viewer_id=(select auth.uid()))
with check (viewer_id=(select auth.uid()) and exists (
  select 1 from public.studio_posts p where p.id=post_id and p.media_type='video'
  and p.kind in ('post','clip') and p.author_id <> (select auth.uid())
));
create function public.studio_playback_touch() returns trigger language plpgsql
security invoker set search_path='' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger playback_touch before insert or update on public.studio_playback
for each row execute function public.studio_playback_touch();
create function public.studio_playback_trim() returns trigger language plpgsql
security invoker set search_path='' as $$
begin
  delete from public.studio_playback
   where viewer_id=new.viewer_id and post_id in (
     select post_id from public.studio_playback where viewer_id=new.viewer_id
     order by updated_at desc,post_id offset 100
   );
  return null;
end $$;
create trigger playback_trim after insert on public.studio_playback
for each row execute function public.studio_playback_trim();
commit;
-- Rollback: drop table public.studio_playback;
-- drop function public.studio_playback_trim(), public.studio_playback_touch();
