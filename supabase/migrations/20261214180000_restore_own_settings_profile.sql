-- Return only the signed-in active member's settings profile. Public profile
-- access still cannot select gender or date_of_birth from profiles directly.
begin;

create or replace function public.avenzo_own_settings_profile()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'username', p.username, 'display_name', p.display_name,
    'bio', p.bio, 'avatar_url', p.avatar_url, 'website', p.website,
    'gender', p.gender, 'date_of_birth', p.date_of_birth,
    'verified', p.verified, 'created_at', p.created_at, 'theme_colors', p.theme_colors
  )
  from public.profiles p
  where p.id = (select auth.uid()) and (select studio_private.member())
$$;

revoke all on function public.avenzo_own_settings_profile() from public, anon, authenticated;
grant execute on function public.avenzo_own_settings_profile() to authenticated;
commit;
