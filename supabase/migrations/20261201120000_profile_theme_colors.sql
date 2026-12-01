alter table public.profiles
  add column if not exists theme_colors jsonb;

comment on column public.profiles.theme_colors is
  'Profile accent palette. JSON shape includes mode auto/custom and primary/dark/light/glow/background/text; auto/custom nested palettes may be retained.';
