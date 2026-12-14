-- Keep draft uploads private and require a real, owned upload for every
-- media post. This migration changes policies only; no existing rows move.
begin;
set local lock_timeout = '5s';

create function studio_private.media_mime(object_name text)
returns text language sql immutable security invoker set search_path = '' as $$
  select case when object_name ~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}[.](jpg|png|webp|mp4|webm)$'
    then case split_part(object_name, '.', 2)
      when 'jpg' then 'image/jpeg'
      when 'png' then 'image/png'
      when 'webp' then 'image/webp'
      when 'mp4' then 'video/mp4'
      when 'webm' then 'video/webm'
    end
  end
$$;

-- A restricted definer reads only the caller's matching object metadata.
-- Looking up storage here outside its RLS avoids recursion with the storage
-- read policy that checks the corresponding visible post.
create function studio_private.owns_uploaded_media(object_name text, media_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and split_part(object_name, '/', 1) = auth.uid()::text
    and split_part(studio_private.media_mime(object_name), '/', 1) = media_kind
    and exists (
      select 1 from storage.objects o
      where o.bucket_id = 'avenzo-studio-media'
        and o.name = object_name
        and o.owner_id = auth.uid()::text
        and o.metadata->>'mimetype' = studio_private.media_mime(object_name)
        and case when o.metadata->>'size' ~ '^[0-9]{1,8}$'
                 then (o.metadata->>'size')::integer between 1 and 25165824
                 else false end
    )
$$;

revoke all on function studio_private.media_mime(text) from public, anon, authenticated;
revoke all on function studio_private.owns_uploaded_media(text,text) from public, anon, authenticated;
grant execute on function studio_private.media_mime(text) to authenticated;
grant execute on function studio_private.owns_uploaded_media(text,text) to authenticated;

alter policy studio_post_add on public.studio_posts with check (
  (select studio_private.member())
  and author_id = (select auth.uid())
  and (media_path is null or studio_private.owns_uploaded_media(media_path, media_type))
);

alter policy studio_media_add on storage.objects with check (
  bucket_id = 'avenzo-studio-media'
  and (select studio_private.member())
  and owner_id = (select auth.uid())::text
  and split_part(name, '/', 1) = (select auth.uid())::text
  and studio_private.media_mime(name) is not null
);

-- Allow the owner to inspect drafts. For anyone else, use the post's RLS
-- (private accounts, approvals, blocks and Moment expiry all apply).
alter policy studio_media_view on storage.objects using (
  bucket_id = 'avenzo-studio-media'
  and (select studio_private.member())
  and (owner_id = (select auth.uid())::text or exists (
    select 1 from public.studio_posts p
    where p.media_path = storage.objects.name
      and p.author_id::text = storage.objects.owner_id
  ))
);

-- Remove unpublished drafts and the former asset after normal post deletion.
-- Keep an asset attached to a visible post from being removed on its own.
alter policy studio_media_remove on storage.objects using (
  bucket_id = 'avenzo-studio-media'
  and (select studio_private.member())
  and owner_id = (select auth.uid())::text
  and not exists (
    select 1 from public.studio_posts p where p.media_path = storage.objects.name
  )
);

commit;
