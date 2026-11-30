"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  avatarFor,
  formatRelativeTime,
  initialsAvatar,
} from "../lib/profile";
import type { NotificationRow, Profile } from "../types";
import { respondPostCollaboration } from "../data/mutations";
import AvatarImage from "./avatar-image";
import UserMediaImage from "./user-media-image";
import Icon from "./icon";
import { NotificationSkeleton } from "./loading-skeletons";

type ActivityEntity = {
  id: string;
  kind: "post" | "reel";
  mediaPath: string | null;
  mediaType: "image" | "video" | null;
};

type ActivityItem = NotificationRow & {
  actor?: Profile;
  entity?: ActivityEntity;
};

const ACTIVITY_NOTIFICATION_TYPES = [
  "like",
  "comment",
  "reply",
  "comment_like",
  "follow",
  "follow_request",
  "follow_request_accepted",
];

function notificationCopy(item: ActivityItem) {
  const contentLabel = item.entity?.kind === "reel" ? "reel" : "post";

  switch (item.type) {
    case "follow":
      return "followed you";
    case "follow_request":
      return "requested to follow you";
    case "follow_request_accepted":
      return "accepted your follow request";
    case "like":
      return "liked your " + contentLabel;
    case "comment":
      return "commented on your " + contentLabel;
    case "reply":
      return "replied to your comment";
    case "comment_like":
      return "liked your comment";
    default:
      return "interacted with you";
  }
}

function notificationHref(item: ActivityItem) {
  if (item.entity) {
    return item.entity.kind === "post"
      ? "/p/" + encodeURIComponent(item.entity.id)
      : "/reels?reel=" + encodeURIComponent(item.entity.id);
  }

  if (item.type === "follow_request") {
    return "/settings/follow-requests";
  }

  return item.actor?.username
    ? "/u/" + encodeURIComponent(item.actor.username)
    : "/home?screen=activity";
}


function groupActivityDate(dateString: string) { const date = new Date(dateString); const today = new Date(); const start = new Date(today.getFullYear(),today.getMonth(),today.getDate()); const day = new Date(date.getFullYear(),date.getMonth(),date.getDate()); const diff = Math.floor((start.getTime()-day.getTime())/86400000); return diff <= 0 ? "Today" : diff < 7 ? "This week" : "Earlier"; }
function activityTone(type: string) { if(type === "like" || type === "comment_like") return { icon:"heartModern" as const, tone:"heart" }; if(type === "comment" || type === "reply") return { icon:"messages" as const, tone:"comment" }; if(type.startsWith("follow")) return { icon:"userModern" as const, tone:"follow" }; return { icon:"bellModern" as const, tone:"other" }; }

export default function ActivityPanel({
  supabase,
  userId,
  onRead,
}: {
  supabase: SupabaseClient;
  userId: string;
  onRead: () => void;
}) {
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [collabInvites, setCollabInvites] = useState<Array<{
    post_id: string;
    invited_by: string;
    created_at: string;
    inviter?: Profile;
  }>>([]);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [revealedActions, setRevealedActions] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setLoadError("");

      try {
        const { data, error } = await supabase
          .from("notifications")
          .select("id,type,created_at,actor_id,entity_id,read_at")
          .eq("recipient_id", userId)
          .in("type", ACTIVITY_NOTIFICATION_TYPES)
          .order("created_at", { ascending: false })
          .limit(60);

        if (error) throw error;

        const rows = (data || []) as NotificationRow[];
        const actorIds = [...new Set(rows.map((item) => item.actor_id))];
        const entityIds = [
          ...new Set(
            rows
              .filter((item) =>
                ["like", "comment", "reply", "comment_like"].includes(item.type)
              )
              .flatMap((item) => (item.entity_id ? [item.entity_id] : []))
          ),
        ];

        const [actorsResult, postsResult, reelsResult, collabResult] =
          await Promise.all([
            actorIds.length
              ? supabase
                  .from("profiles")
                  .select(
                    "id,username,display_name,bio,avatar_url,verified,created_at"
                  )
                  .in("id", actorIds)
              : Promise.resolve({ data: [], error: null }),
            entityIds.length
              ? supabase
                  .from("posts")
                  .select("id,media_path,media_type,cover_path")
                  .in("id", entityIds)
              : Promise.resolve({ data: [], error: null }),
            entityIds.length
              ? supabase
                  .from("reels")
                  .select("id,media_path,cover_path")
                  .in("id", entityIds)
              : Promise.resolve({ data: [], error: null }),
            supabase
              .from("post_collaborators")
              .select("post_id,invited_by,created_at")
              .eq("user_id", userId)
              .eq("status", "pending")
              .order("created_at", { ascending: false }),
          ]);

        if (actorsResult.error) throw actorsResult.error;
        if (postsResult.error) throw postsResult.error;
        if (reelsResult.error) throw reelsResult.error;
        if (collabResult.error) throw collabResult.error;

        const actorMap = new Map(
          ((actorsResult.data || []) as Profile[]).map((actor) => [
            actor.id,
            actor,
          ])
        );

        const entityMap = new Map<string, ActivityEntity>();

        for (const post of postsResult.data || []) {
          entityMap.set(post.id, {
            id: post.id,
            kind: "post",
            mediaPath:
              post.media_type === "image"
                ? post.media_path
                : post.cover_path || null,
            mediaType:
              post.media_type === "image" || post.media_type === "video"
                ? post.media_type
                : null,
          });
        }

        for (const reel of reelsResult.data || []) {
          entityMap.set(reel.id, {
            id: reel.id,
            kind: "reel",
            mediaPath: reel.cover_path || null,
            mediaType: "video",
          });
        }

        const nextItems: ActivityItem[] = rows.map((item) => ({
          ...item,
          actor: actorMap.get(item.actor_id),
          entity: item.entity_id ? entityMap.get(item.entity_id) : undefined,
        }));

        const collabRows = collabResult.data || [];
        const inviterIds = [...new Set(collabRows.map((row) => row.invited_by))];
        const inviterResult = inviterIds.length
          ? await supabase
              .from("profiles")
              .select(
                "id,username,display_name,bio,avatar_url,verified,created_at"
              )
              .in("id", inviterIds)
          : { data: [], error: null };

        if (inviterResult.error) throw inviterResult.error;

        const inviterMap = new Map(
          ((inviterResult.data || []) as Profile[]).map((profile) => [
            profile.id,
            profile,
          ])
        );

        if (!active) return;

        setItems(nextItems);
        setCollabInvites(
          collabRows.map((row) => ({
            ...row,
            inviter: inviterMap.get(row.invited_by),
          }))
        );

        const markRead = await supabase
          .from("notifications")
          .update({ read_at: new Date().toISOString() })
          .eq("recipient_id", userId)
          .in("type", ACTIVITY_NOTIFICATION_TYPES)
          .is("read_at", null);

        if (markRead.error) throw markRead.error;
        onRead();
      } catch {
        if (active) {
          setLoadError("Notifications could not be loaded. Please try again.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [supabase, userId, onRead]);

  async function respondCollab(postId: string, accept: boolean) {
    setBusyPostId(postId);
    try {
      await respondPostCollaboration(supabase, postId, accept);
      setCollabInvites((current) =>
        current.filter((item) => item.post_id !== postId)
      );
    } finally {
      setBusyPostId(null);
    }
  }

  return (
    <>
      <div className="activity-page-heading"><div className="activity-heading-orb"><Icon name="bellModern" size={21}/></div><div><small className="activity-eyebrow">YOUR SOCIAL PULSE</small><h1>Activity</h1><p>Likes, comments, replies and follows.</p></div>{items.some((item) => !item.read_at) && <span className="activity-unread-total">{items.filter((item) => !item.read_at).length} new</span>}</div>

      {collabInvites.length > 0 && (
        <section className="collab-invites" aria-label="Collaboration invites">
          <div className="collab-invites-head">
            <div>
              <small>COLLABORATIONS</small>
              <h3>Post invitations</h3>
            </div>
            <span>{collabInvites.length}</span>
          </div>

          {collabInvites.map((invite) => {
            const inviterName =
              invite.inviter?.display_name || "An AVENZO creator";

            return (
              <div className="collab-invite-row" key={invite.post_id}>
                <AvatarImage
                  src={
                    invite.inviter
                      ? avatarFor(invite.inviter)
                      : initialsAvatar(inviterName)
                  }
                  alt={inviterName}
                  size={72}
                />
                <div>
                  <b >
                    {inviterName}
                  </b>
                  <small>invited you to collaborate on a post</small>
                </div>
                <div className="collab-invite-actions">
                  <button
                    type="button"
                    className="btn small"
                    disabled={busyPostId === invite.post_id}
                    onClick={() => void respondCollab(invite.post_id, true)}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className="btn secondary small"
                    disabled={busyPostId === invite.post_id}
                    onClick={() => void respondCollab(invite.post_id, false)}
                  >
                    Decline
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {loading ? (
        <NotificationSkeleton />
      ) : loadError ? (
        <div className="activity-error" role="alert">
          <Icon name="activity" size={28} />
          <b>Could not load notifications</b>
          <span>{loadError}</span>
          <button
            type="button"
            className="btn small"
            onClick={() => window.location.reload()}
          >
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <section className="activity-empty">
          <div className="activity-empty-art" aria-hidden="true">
            <span className="activity-empty-orbit orbit-one" />
            <span className="activity-empty-orbit orbit-two" />
            <div className="activity-empty-bell"><Icon name="bellModern" size={42} /></div>
            <span className="activity-empty-spark spark-a">✦</span><span className="activity-empty-spark spark-b">✧</span><span className="activity-empty-spark spark-c">✦</span>
          </div>
          <h2>You’re all caught up</h2>
          <p>When someone likes, comments, follows or replies, you’ll see it here.</p>
          <Link className="btn secondary" href="/home">Explore AVENZO</Link>
        </section>
      ) : (
        <div className="activity-groups">
          {(["Today", "This week", "Earlier"] as const).map((label) => {
            const group = items.filter((item) => groupActivityDate(item.created_at) === label);
            if (!group.length) return null;
            return (
              <section className="activity-group" key={label}>
                <div className="activity-group-heading"><h2>{label}</h2><span>{group.length}</span></div>
                <div className="notification-list activity-notification-list">
                  {group.map((item, index) => {
                    const actorName = item.actor?.display_name || "Someone";
                    const username = item.actor?.username || "user";
                    const href = notificationHref(item);
                    const tone = activityTone(item.type);
                    const thumbnailUrl = item.entity?.mediaPath ? supabase.storage.from("media").getPublicUrl(item.entity.mediaPath).data.publicUrl : "";
                    return (
                      <article className={"activity-notification-shell " + (revealedActions === item.id ? "actions-revealed " : "") + (!item.read_at ? "unread" : "")} key={item.id} style={{ "--activity-delay": Math.min(index, 9) * 45 + "ms" } as React.CSSProperties} onTouchStart={(event) => { event.currentTarget.dataset.startX = String(event.touches[0].clientX); }} onTouchEnd={(event) => { const start = Number(event.currentTarget.dataset.startX || 0); const delta = event.changedTouches[0].clientX - start; if (delta < -40) setRevealedActions(item.id); else if (delta > 40) setRevealedActions(null); }}>
                        <Link className="notification notification-link activity-notification" href={href}>
                          <span className={"activity-type-glow tone-" + tone.tone}><Icon name={tone.icon} size={18} /></span>
                          <AvatarImage src={item.actor ? avatarFor(item.actor) : initialsAvatar(actorName)} alt={actorName} size={80} />
                          <div className="notification-copy"><p><b>@{username}</b> {notificationCopy(item)}</p><small>{formatRelativeTime(item.created_at)}</small></div>
                          {!item.read_at && <i className="notification-unread-dot activity-pulse-dot" aria-label="Unread notification" />}
                          {item.entity && (thumbnailUrl ? <UserMediaImage src={thumbnailUrl} alt={item.entity.kind === "post" ? "Post thumbnail" : "Reel thumbnail"} className="notification-thumbnail" loading="lazy" /> : item.entity.mediaType === "video" ? <span className="notification-thumbnail notification-video-placeholder"><Icon name="reels" size={18} /></span> : null)}
                        </Link>
                        <div className="activity-hover-actions"><Link href={href} className="activity-action-open"><Icon name="activity" size={14} /> Open</Link>{item.actor?.username && <Link href={"/u/" + encodeURIComponent(item.actor.username)} className="activity-action-profile"><Icon name="userModern" size={14} /> Profile</Link>}</div>
                        <button className="activity-mobile-action-toggle" type="button" aria-label="Show notification actions" onClick={() => setRevealedActions(revealedActions === item.id ? null : item.id)}><Icon name="messages" size={16}/></button>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
