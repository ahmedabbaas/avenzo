-- Persist DP-derived profile accents. Users can only write their own theme via existing profiles_update_self policy.
alter table public.profiles
  add column if not exists theme_colors jsonb;

comment on column public.profiles.theme_colors is 'Cached avatar-derived theme palette: primary, dark, light, glow, background, text.';
