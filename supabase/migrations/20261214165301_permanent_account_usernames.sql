-- Freeze assigned AVENZO handles without rewriting profiles, auth users or
-- legacy reservations left behind by the former rename feature.
begin;
set local lock_timeout = '5s';

-- Serialize with signup and legacy rename (both write claims before profiles).
lock table public.username_claims in access exclusive mode;
lock table public.profiles in share row exclusive mode;

do $$
begin
  if exists (
    select 1
    from public.profiles p
    left join public.username_claims c
      on c.username = p.username and c.claimed_by = p.id
    where c.username is null
  ) then
    raise exception 'USERNAME_IDENTITY_PREFLIGHT_FAILED: profile claim mismatch';
  end if;
end;
$$;

-- The baseline claim primary key and lowercase-only format already make
-- normalized handles globally unique, including historical reservations.
-- Only the chosen account handle participates in the per-account constraint.
alter table public.username_claims
  add column is_account_username boolean not null default false;

with chosen_claims as (
  select distinct on (c.claimed_by) c.username
  from public.username_claims c
  left join public.profiles p on p.id = c.claimed_by
  -- An existing profile's handle always wins. If the profile was deleted,
  -- designate the latest reservation, but continue to retain every claim.
  order by c.claimed_by, (c.username is not distinct from p.username) desc,
           c.claimed_at desc, c.username
)
update public.username_claims c
set is_account_username = true
from chosen_claims chosen
where c.username = chosen.username;

alter table public.username_claims
  alter column is_account_username set default true;

create unique index username_claims_one_account_username
  on public.username_claims (claimed_by) where is_account_username;

create function public.enforce_permanent_username_claim()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' then
    raise exception using errcode = '42501', message = 'USERNAME_CLAIM_IMMUTABLE';
  end if;
  if new.is_account_username is not true then
    raise exception using errcode = '23514', message = 'USERNAME_CLAIM_MUST_BE_ACCOUNT_USERNAME';
  end if;
  return new;
end;
$$;
revoke execute on function public.enforce_permanent_username_claim()
  from public, anon, authenticated;

create trigger enforce_permanent_username_claim
  before insert or update or delete on public.username_claims
  for each row execute function public.enforce_permanent_username_claim();

-- Restore the DB-level lock (removed by the rename feature). The insert
-- check also prevents detached/recreated profiles from claiming a historical
-- reservation or a different account's handle. All existing rows passed the
-- preflight and remain byte-for-byte unchanged.
create or replace function public.prevent_username_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.username is distinct from old.username or new.id is distinct from old.id then
      raise exception using errcode = '42501', message = 'USERNAME_IMMUTABLE';
    end if;
  elsif not exists (
    select 1 from public.username_claims c
    where c.username = new.username and c.claimed_by = new.id
      and c.is_account_username
  ) then
    raise exception using errcode = '23503', message = 'ACCOUNT_USERNAME_CLAIM_REQUIRED';
  end if;
  return new;
end;
$$;
revoke execute on function public.prevent_username_change()
  from public, anon, authenticated;

drop trigger if exists prevent_profile_username_change on public.profiles;
create trigger prevent_profile_username_change
  before insert or update of id, username on public.profiles
  for each row execute function public.prevent_username_change();

-- Old app versions can still save the same handle without error. This
-- compatibility function cannot write profiles or claims.
create or replace function public.change_username(candidate text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  current_username text;
begin
  if uid is null then
    raise exception using errcode = '42501', message = 'UNAUTHENTICATED';
  end if;

  select p.username into current_username from public.profiles p where p.id = uid;
  if current_username is null then
    raise exception using errcode = 'P0002', message = 'PROFILE_NOT_FOUND';
  end if;

  if lower(trim(coalesce(candidate, ''))) is distinct from current_username then
    raise exception using errcode = '42501', message = 'USERNAME_IMMUTABLE';
  end if;

  return current_username;
end;
$$;
revoke execute on function public.change_username(text) from public, anon;
grant execute on function public.change_username(text) to authenticated;

commit;
