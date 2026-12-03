begin;

drop table if exists public.blocks, public.reports, public.follows, public.posts, public.likes, public.comments, public.saved_posts, public.messages, public.notifications, public.reels, public.reel_likes, public.reel_comments, public.saved_reels, public.stories, public.conversations, public.conversation_participants, public.conversation_user_state, public.message_requests, public.message_attachments, public.message_reactions, public.message_hidden, public.restricted_accounts, public.reel_views, public.call_sessions, public.call_signals, public.close_friends, public.follow_requests, public.notes, public.saved_collections, public.saved_collection_items, public.message_pins, public.story_views, public.reposts, public.story_highlights, public.story_highlight_items, public.post_media_items, public.scheduled_messages, public.group_chats, public.group_members, public.group_messages, public.group_message_reactions, public.broadcast_channels, public.broadcast_channel_members, public.broadcast_channel_posts, public.broadcast_channel_reactions, public.post_collaborators, public.comment_likes, public.post_polls, public.post_poll_options, public.post_poll_votes, public.brand_config cascade;

do $$ declare r record; begin
  for r in
    select n.nspname as schema_name, p.proname as function_name,
           pg_get_function_identity_arguments(p.oid) as identity_args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.proname not in ('change_username', 'consume_auth_rate_limit', 'deactivate_account', 'handle_new_user', 'is_username_available', 'prevent_username_change', 'protect_profile_privileged_fields', 'touch_updated_at')
  loop
    execute format('drop function if exists %I.%I(%s) cascade',
      r.schema_name, r.function_name, r.identity_args);
  end loop;
  for r in
    select n.nspname as schema_name, p.proname as function_name,
           pg_get_function_identity_arguments(p.oid) as identity_args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.prokind = 'f'
  loop
    execute format('drop function if exists %I.%I(%s) cascade',
      r.schema_name, r.function_name, r.identity_args);
  end loop;
end $$;

commit;
