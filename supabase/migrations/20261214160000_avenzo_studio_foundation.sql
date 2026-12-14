-- Additive rebuild. Existing auth.users, profiles and account settings are preserved.
begin;
create schema if not exists studio_private;
revoke all on schema studio_private from public;
grant usage on schema studio_private to authenticated;

create table public.studio_follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  followed_id uuid not null references public.profiles(id) on delete cascade,
  approved boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index studio_followed_idx on public.studio_follows(followed_id, created_at desc);
create table public.studio_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index studio_blocked_idx on public.studio_blocks(blocked_id, blocker_id);

create table public.studio_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'post' check (kind in ('post','moment','clip')),
  body text not null default '' check (char_length(body) <= 1200),
  media_path text unique,
  media_type text check (media_type in ('image','video')),
  created_at timestamptz not null default now(),
  check (nullif(btrim(body),'') is not null or media_path is not null),
  check ((media_path is null) = (media_type is null)),
  check (kind <> 'clip' or (media_path is not null and media_type = 'video')),
  check (media_path is null or split_part(media_path,'/',1)=author_id::text)
);
create index studio_posts_kind_feed_idx on public.studio_posts(kind, created_at desc, id desc);
create index studio_posts_author_idx on public.studio_posts(author_id, created_at desc, id desc);
create table public.studio_likes (
  post_id uuid not null references public.studio_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(post_id, user_id)
);
create index studio_likes_user_idx on public.studio_likes(user_id, created_at desc);
create table public.studio_saves (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.studio_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id, post_id)
);
create index studio_saves_post_idx on public.studio_saves(post_id);
create index studio_saved_feed_idx on public.studio_saves(user_id, created_at desc);
create table public.studio_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.studio_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 400),
  created_at timestamptz not null default now()
);
create index studio_comments_post_idx on public.studio_comments(post_id, created_at);
create index studio_comments_author_idx on public.studio_comments(author_id);
create table public.studio_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index studio_messages_sender_idx on public.studio_messages(sender_id, created_at desc);
create index studio_messages_recipient_idx on public.studio_messages(recipient_id, created_at desc);

-- Helpers run in a schema that is not exposed by PostgREST. Identity is always
-- derived from the JWT; policy lookups bypass recursion, not user authorization.
create function studio_private.member() returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from auth.users u
    join public.profiles p on p.id=u.id
    where u.id=auth.uid() and u.email_confirmed_at is not null and p.deactivated_at is null
    and (coalesce(auth.jwt()->>'aal','')='aal2' or not exists (
      select 1 from auth.mfa_factors m where m.user_id=u.id and m.status='verified')));
$$;
create function studio_private.can_see(target uuid) returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists (select 1 from public.profiles where id=target and deactivated_at is null)
  and not exists (select 1 from public.studio_blocks b where
    (b.blocker_id=auth.uid() and b.blocked_id=target) or
    (b.blocked_id=auth.uid() and b.blocker_id=target));
$$;
create function studio_private.follows(target uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.studio_follows where follower_id=auth.uid() and followed_id=target and approved);
$$;
create function studio_private.is_private(target uuid) returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((select coalesce(s.account_private,false) or coalesce(p.is_private,false)
    from public.profiles p left join public.privacy_settings s on s.user_id=p.id where p.id=target),true);
$$;
create function studio_private.audience(target uuid, preference text) returns boolean language sql stable security definer set search_path='' as $$
  select target=auth.uid() or case coalesce((select case preference when 'message' then who_can_message
    when 'comment' then who_can_comment when 'follow' then who_can_follow else 'no_one' end from public.privacy_settings where user_id=target),'everyone')
    when 'everyone' then true
    when 'people_i_follow' then exists (select 1 from public.studio_follows where follower_id=target and followed_id=auth.uid() and approved)
    else false end;
$$;
create function studio_private.can_read_post(target uuid, post_kind text, posted_at timestamptz) returns boolean language sql stable security definer set search_path='' as $$
  select studio_private.can_see(target) and (target=auth.uid() or (
    (not studio_private.is_private(target) or studio_private.follows(target))
    and (post_kind <> 'moment' or (
      posted_at > now()-interval '24 hours' and case coalesce(
       (select story_visibility from public.privacy_settings where user_id=target),'followers')
       when 'everyone' then true when 'followers' then studio_private.follows(target) else false end
    ))
  ));
$$;
revoke execute on all functions in schema studio_private from public, anon;
grant execute on all functions in schema studio_private to authenticated;

alter table public.studio_follows enable row level security;
alter table public.studio_blocks enable row level security;
alter table public.studio_posts enable row level security;
alter table public.studio_likes enable row level security;
alter table public.studio_saves enable row level security;
alter table public.studio_comments enable row level security;
alter table public.studio_messages enable row level security;
revoke all on public.studio_follows,public.studio_blocks,public.studio_posts,public.studio_likes,
  public.studio_saves,public.studio_comments,public.studio_messages from public,anon,authenticated;
grant select, delete on public.studio_follows,public.studio_blocks,public.studio_posts,public.studio_likes,
  public.studio_saves,public.studio_comments,public.studio_messages to authenticated;
grant insert(follower_id,followed_id) on public.studio_follows to authenticated;
grant update(approved) on public.studio_follows to authenticated;
grant insert(blocker_id,blocked_id) on public.studio_blocks to authenticated;
grant insert(author_id,kind,body,media_path,media_type) on public.studio_posts to authenticated;
grant update(body) on public.studio_posts to authenticated;
grant insert(post_id,user_id) on public.studio_likes,public.studio_saves to authenticated;
grant insert(post_id,author_id,body) on public.studio_comments to authenticated;
grant insert(sender_id,recipient_id,body) on public.studio_messages to authenticated;

create function studio_private.set_follow_approval() returns trigger language plpgsql security definer set search_path='' as $$
begin
  new.approved := not studio_private.is_private(new.followed_id);
  return new;
end $$;
revoke all on function studio_private.set_follow_approval() from public,anon,authenticated;
create trigger studio_follow_defaults before insert on public.studio_follows
  for each row execute function studio_private.set_follow_approval();

create policy studio_follow_read on public.studio_follows for select to authenticated
  using ((select studio_private.member()) and ((select auth.uid()) in (follower_id, followed_id)));
create policy studio_follow_write on public.studio_follows for insert to authenticated
  with check ((select studio_private.member()) and follower_id=(select auth.uid()) and studio_private.can_see(followed_id) and studio_private.audience(followed_id,'follow'));
create policy studio_follow_approve on public.studio_follows for update to authenticated
  using ((select studio_private.member()) and followed_id=(select auth.uid()))
  with check (followed_id=(select auth.uid()) and studio_private.can_see(follower_id));
create policy studio_follow_remove on public.studio_follows for delete to authenticated
  using ((select studio_private.member()) and ((select auth.uid()) in (follower_id, followed_id)));
create policy studio_block_read on public.studio_blocks for select to authenticated using ((select studio_private.member()) and blocker_id=(select auth.uid()));
create policy studio_block_add on public.studio_blocks for insert to authenticated with check ((select studio_private.member()) and blocker_id=(select auth.uid()));
create policy studio_block_remove on public.studio_blocks for delete to authenticated using ((select studio_private.member()) and blocker_id=(select auth.uid()));
create policy studio_post_read on public.studio_posts for select to authenticated
  using ((select studio_private.member()) and studio_private.can_read_post(author_id,kind,created_at));
create policy studio_post_add on public.studio_posts for insert to authenticated
  with check ((select studio_private.member()) and author_id=(select auth.uid()));
create policy studio_post_edit on public.studio_posts for update to authenticated
  using ((select studio_private.member()) and author_id=(select auth.uid())) with check (author_id=(select auth.uid()));
create policy studio_post_remove on public.studio_posts for delete to authenticated
  using ((select studio_private.member()) and author_id=(select auth.uid()));
create policy studio_like_read on public.studio_likes for select to authenticated
  using ((select studio_private.member()) and exists(select 1 from public.studio_posts p where p.id=post_id) and studio_private.can_see(user_id));
create policy studio_like_add on public.studio_likes for insert to authenticated
  with check ((select studio_private.member()) and user_id=(select auth.uid()) and exists(select 1 from public.studio_posts p where p.id=post_id));
create policy studio_like_remove on public.studio_likes for delete to authenticated
  using ((select studio_private.member()) and user_id=(select auth.uid()));
create policy studio_save_read on public.studio_saves for select to authenticated
  using ((select studio_private.member()) and user_id=(select auth.uid()));
create policy studio_save_add on public.studio_saves for insert to authenticated
  with check ((select studio_private.member()) and user_id=(select auth.uid()) and exists(select 1 from public.studio_posts p where p.id=post_id));
create policy studio_save_remove on public.studio_saves for delete to authenticated
  using ((select studio_private.member()) and user_id=(select auth.uid()));
create policy studio_comment_read on public.studio_comments for select to authenticated
  using ((select studio_private.member()) and studio_private.can_see(author_id) and exists(select 1 from public.studio_posts p where p.id=post_id));
create policy studio_comment_add on public.studio_comments for insert to authenticated
  with check ((select studio_private.member()) and author_id=(select auth.uid()) and exists(
    select 1 from public.studio_posts p where p.id=post_id and studio_private.audience(p.author_id,'comment')));
create policy studio_comment_remove on public.studio_comments for delete to authenticated
  using ((select studio_private.member()) and author_id=(select auth.uid()));
create policy studio_message_read on public.studio_messages for select to authenticated
  using ((select studio_private.member()) and ((select auth.uid()) in (sender_id,recipient_id)) and
    studio_private.can_see(case when sender_id=(select auth.uid()) then recipient_id else sender_id end));
create policy studio_message_send on public.studio_messages for insert to authenticated
  with check ((select studio_private.member()) and sender_id=(select auth.uid()) and studio_private.can_see(recipient_id)
    and studio_private.audience(recipient_id,'message'));
create policy studio_message_remove on public.studio_messages for delete to authenticated
  using ((select studio_private.member()) and sender_id=(select auth.uid()));

-- Public-card projection; do not return phone, date of birth or account settings.
create function public.studio_people(term text default '', person uuid default null)
returns table(id uuid, username text, display_name text, avatar_url text, bio text, is_private boolean)
language sql stable security definer set search_path='' as $$
  select p.id,p.username,p.display_name,p.avatar_url,
    case when not studio_private.is_private(p.id) or p.id=auth.uid() or studio_private.follows(p.id) then p.bio else '' end,
    studio_private.is_private(p.id)
  from public.profiles p where studio_private.member() and studio_private.can_see(p.id)
    and (person is null or p.id=person)
    and (term='' or strpos(lower(p.username), lower(left(term,64)))>0 or strpos(lower(coalesce(p.display_name,'')), lower(left(term,64)))>0)
  order by lower(p.username),p.id limit 30
$$;
revoke all on function public.studio_people(text,uuid) from public,anon,authenticated;
grant execute on function public.studio_people(text,uuid) to authenticated;

create function public.studio_cards(people uuid[])
returns table(id uuid, username text, display_name text, avatar_url text)
language sql stable security definer set search_path='' as $$
  select p.id,p.username,p.display_name,p.avatar_url from public.profiles p
  where studio_private.member() and p.id=any(people[1:160]) and studio_private.can_see(p.id)
$$;
revoke all on function public.studio_cards(uuid[]) from public,anon,authenticated;
grant execute on function public.studio_cards(uuid[]) to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('avenzo-studio-media','avenzo-studio-media',false,25165824,array['image/jpeg','image/png','image/webp','video/mp4','video/webm'])
on conflict (id) do nothing;
create policy studio_media_add on storage.objects for insert to authenticated
  with check (bucket_id='avenzo-studio-media' and (select studio_private.member()) and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy studio_media_view on storage.objects for select to authenticated
  using (bucket_id='avenzo-studio-media' and (select studio_private.member()) and (
    (storage.foldername(name))[1]=(select auth.uid())::text or
    exists(select 1 from public.studio_posts p where p.media_path=name)));
create policy studio_media_remove on storage.objects for delete to authenticated
  using (bucket_id='avenzo-studio-media' and (select studio_private.member()) and (storage.foldername(name))[1]=(select auth.uid())::text);
commit;
