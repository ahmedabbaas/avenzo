-- Social write rate limits are enforced server-side at the database boundary.
-- This migration adds guardrails without changing the existing UI mutation contract.

create or replace function public.enforce_social_write_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_id uuid;
  action_scope text := tg_table_name;
  max_hits integer := 60;
  window_seconds integer := 60;
  candidate_hash text;
  decision record;
begin
  actor_id := case tg_table_name
    when 'posts' then new.author_id
    when 'reels' then new.author_id
    when 'stories' then new.author_id
    when 'messages' then new.sender_id
    when 'group_messages' then new.sender_id
    when 'broadcast_channel_posts' then new.author_id
    else new.user_id
  end;

  if actor_id is null or auth.uid() is null or actor_id <> auth.uid() then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  case tg_table_name
    when 'posts' then max_hits := 6;
    when 'reels' then max_hits := 4;
    when 'stories' then max_hits := 5;
    when 'comments' then max_hits := 20;
    when 'reel_comments' then max_hits := 20;
    when 'messages' then max_hits := 30;
    when 'group_messages' then max_hits := 40;
    when 'broadcast_channel_posts' then max_hits := 15;
    when 'reposts' then max_hits := 30;
    when 'likes' then max_hits := 90;
    when 'reel_likes' then max_hits := 90;
    when 'saved_posts' then max_hits := 120;
    when 'saved_reels' then max_hits := 120;
    else max_hits := 60;
  end case;

  candidate_hash := md5('avenzo-social-write|' || action_scope || '|' || actor_id::text);
  select * into decision
  from public.consume_auth_rate_limit(candidate_hash, max_hits, window_seconds);

  if not coalesce(decision.allowed, false) then
    raise exception using errcode = 'P0001', message = 'SOCIAL_RATE_LIMITED';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_social_write_rate_limit() from public, anon, authenticated;

do $$
declare
  target_table text;
begin
  foreach target_table in array array[
    'posts','reels','stories','messages','group_messages',
    'broadcast_channel_posts','comments','reel_comments',
    'likes','reel_likes','saved_posts','saved_reels','reposts'
  ] loop
    execute format('drop trigger if exists social_write_rate_limit on public.%I', target_table);
    execute format(
      'create trigger social_write_rate_limit before insert on public.%I for each row execute function public.enforce_social_write_rate_limit()',
      target_table
    );
  end loop;
end;
$$;

-- The auth rate-limit table remains private and is pruned by the existing updated_at index.
