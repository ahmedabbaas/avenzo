-- Persist DP-derived profile accents. Users can only update their own theme via profile RLS.
alter table public.profiles
  add column if not exists theme_colors jsonb;

comment on column public.profiles.theme_colors is 'Cached avatar-derived theme palette: primary, dark, light, glow, background, text.';

-- Allow authenticated viewers to cache a legacy profile theme exactly once, without
-- granting them general UPDATE access to another user's profile.
create or replace function public.cache_profile_theme(target_user uuid, colors jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $cache_profile_theme$
declare
  cached boolean := false;
begin
  if auth.uid() is null then
    return false;
  end if;

  if jsonb_typeof(colors) is distinct from 'object'
    or not (colors ?& array['primary','dark','light','glow','background','text'])
    or (colors->>'primary') !~ '^#[0-9a-fA-F]{6}$'
    or (colors->>'dark') !~ '^#[0-9a-fA-F]{6}$'
    or (colors->>'light') !~ '^#[0-9a-fA-F]{6}$'
    or (colors->>'background') !~ '^#[0-9a-fA-F]{6}$'
    or (colors->>'text') not in ('#000000','#ffffff')
    or (colors->>'glow') !~ '^rgba\([0-9]{1,3},[0-9]{1,3},[0-9]{1,3},0\.[0-9]{1,2}\)$'
  then
    return false;
  end if;

  update public.profiles
  set theme_colors = colors
  where id = target_user and theme_colors is null
  returning true into cached;

  return coalesce(cached, false);
end;
$cache_profile_theme$;

revoke all on function public.cache_profile_theme(uuid, jsonb) from public, anon;
grant execute on function public.cache_profile_theme(uuid, jsonb) to authenticated;
