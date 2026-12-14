"use client";

import { Component, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ErrorInfo, ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BrandLogo from "../components/brand-logo";
import ThemeSwitch from "../components/theme-switch";
import AvatarImage from "../features/social/components/avatar-image";
import Icon from "../features/social/components/icon";
import PostCard from "../features/social/components/post-card";
import StoryViewer from "../features/social/components/story-viewer";
import VerifiedBadge from "../features/social/components/verified-badge";
import { createClient } from "../lib/supabase/client";
import {
  fetchExplorePostsPage,
  fetchFeedPostsPage,
  fetchProfileStats,
  fetchSavedPostIds,
  fetchStories,
} from "../features/social/data/queries";
import {
  createPostComment,
  removePost,
  removePostComment,
  reportPost,
  setPostCommentLike,
  setPostLike,
  setPostPollVote,
  setPostReposted,
  setPostSaved,
  updatePostCaption,
} from "../features/social/data/mutations";
import { groupStoriesForTray } from "../features/social/lib/story-tray";
import { avatarFor } from "../features/social/lib/profile";
import { useRuntimePreferences } from "../features/settings/lib/runtime-preferences";
import type { Comment, Post, Profile, ProfileStats, Story } from "../features/social/types";

const NAV = [
  { label: "Home", icon: "homeModern", href: "/home" },
  { label: "Discover", icon: "compassModern", href: "/home?screen=explore" },
  { label: "Clips", icon: "filmModern", href: "/reels" },
  { label: "Messages", icon: "messagesModern", href: "/messages" },
  { label: "Activity", icon: "bellModern", href: "/home?screen=activity" },
  { label: "Saved", icon: "bookmarkModern", href: "/home?screen=saved" },
  { label: "Profile", icon: "userModern", href: "/home?screen=profile" },
] as const;

function HomeReferenceInner({ initialProfile }: { initialProfile?: Profile }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const runtime = useRuntimePreferences();
  const [loadedProfile, setProfile] = useState<Profile | null>(null);
  const [waitingForProfile, setProfileLoading] = useState(true);
  const profile = initialProfile ?? loadedProfile;
  const memberId = profile?.id;
  const profileLoading = !initialProfile && waitingForProfile;
  const feedRequest = useRef(0);
  const [profileLoadError, setProfileLoadError] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [stats, setStats] = useState<ProfileStats>({ posts: 0, followers: 0, following: 0 });
  const [feedMode, setFeedMode] = useState<"discover" | "following">("discover");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [storyViewer, setStoryViewer] = useState<Story | null>(null);

  useEffect(() => {
    if (initialProfile) return;
    let active = true;
    async function loadCurrentProfile() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) {
        router.replace("/login");
        return;
      }
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, bio, avatar_url, website, verified, is_admin, created_at, theme_colors")
        .eq("id", user.id)
        .maybeSingle();
      if (!active) return;
      if (error || !data) {
        setProfileLoadError(true);
        setProfileLoading(false);
        return;
      }
      setProfile(data as Profile);
      setProfileLoading(false);
    }
    void loadCurrentProfile().catch(() => {
      if (!active) return;
      setProfileLoadError(true);
      setProfileLoading(false);
    });
    return () => { active = false; };
  }, [initialProfile, router, supabase]);

  const mediaUrl = useCallback((path: string) => supabase.storage.from("media").getPublicUrl(path).data.publicUrl, [supabase]);
  const storyAvatars = useMemo(() => groupStoriesForTray(stories), [stories]);
  const storySequence = useMemo(
    () => stories.slice().sort((a, b) => a.author_id.localeCompare(b.author_id) || Date.parse(a.created_at) - Date.parse(b.created_at)),
    [stories]
  );
  const storyPosition = storyViewer ? Math.max(0, storySequence.findIndex((item) => item.id === storyViewer.id)) : 0;

  const loadFeed = useCallback(async (mode: "discover" | "following", signal?:AbortSignal) => {
    if (!memberId) return;
    const request = ++feedRequest.current;
    setLoading(true);
    setError("");
    try {
      const page = mode === "following"
        ? await fetchFeedPostsPage(supabase, memberId, null, 36)
        : await fetchExplorePostsPage(supabase, memberId, null, 36);
      if (!signal?.aborted && request === feedRequest.current) setPosts(page.posts);
    } catch {
      if (!signal?.aborted && request === feedRequest.current) {
        setPosts([]);
        setError("The feed could not load. Try again.");
      }
    } finally {
      if (!signal?.aborted && request === feedRequest.current) setLoading(false);
    }
  }, [memberId, supabase]);

  useEffect(() => {
    if (!memberId) return;
    const capture = new AbortController();
    const timer = window.setTimeout(() => { void loadFeed(feedMode, capture.signal); }, 0);
    return () => {
      window.clearTimeout(timer);
      capture.abort();
    };
  }, [memberId, feedMode, loadFeed]);

  useEffect(() => {
    if (!profile?.id) return;
    let active = true;
    void Promise.all([
      fetchStories(supabase),
      fetchProfileStats(supabase, profile.id),
      fetchSavedPostIds(supabase, profile.id),
    ]).then(([nextStories, nextStats, nextSaved]) => {
      if (!active) return;
      setStories(nextStories);
      setStats(nextStats);
      setSaved(nextSaved);
    }).catch(() => {
      // Secondary profile data must never block the feed.
    });
    return () => { active = false; };
  }, [profile?.id, supabase]);

  if (profileLoading) {
    return (
      <div className="avenzo-reference-home">
        <header className="ar-topbar">
          <div className="ar-brand"><BrandLogo size={34} /><span>avenzo<span className="ar-brand-dot">.</span></span></div>
          <div className="ar-search"><Icon name="search" size={17} /><span>Loading your space…</span></div>
        </header>
        <div className="ar-shell">
          <aside className="ar-sidebar"><div className="ar-skeleton" style={{ minHeight: 260 }} /></aside>
          <main className="ar-main"><div className="ar-feed-grid">{[0,1,2].map((item) => <div className="ar-skeleton" key={item}><i /><b /><span /><div /></div>)}</div></main>
        </div>
      </div>
    );
  }

  if (!profile) {
    return <main className="ar-fatal-error" role="alert"><h1>We could not load your Avenzo profile.</h1><p>{profileLoadError ? "Your account profile is currently unavailable. Refresh to retry." : "Please sign in again."}</p><button type="button" onClick={() => window.location.reload()}>Retry</button></main>;
  }

  const activeProfile = profile;

  const refreshFeed = () => loadFeed(feedMode);

  async function toggleLike(post: Post) {
    const liked = post.liked;
    setPosts((current) => current.map((item) => item.id === post.id ? { ...item, liked: !liked, likeCount: Math.max(0, item.likeCount + (liked ? -1 : 1)) } : item));
    try { await setPostLike(supabase, activeProfile.id, post.id, liked); }
    catch { setPosts((current) => current.map((item) => item.id === post.id ? { ...item, liked, likeCount: Math.max(0, item.likeCount + (liked ? 1 : -1)) } : item)); }
  }

  async function toggleSave(post: Post) {
    const isSaved = saved.includes(post.id);
    setSaved((current) => isSaved ? current.filter((id) => id !== post.id) : [...current, post.id]);
    try { await setPostSaved(supabase, activeProfile.id, post.id, isSaved); }
    catch { setSaved((current) => isSaved ? [...current, post.id] : current.filter((id) => id !== post.id)); }
  }

  async function addComment(post: Post, body: string, parentId?: string | null) {
    try {
      await createPostComment(supabase, activeProfile.id, post.id, body, parentId || null);
      await refreshFeed();
      return true;
    } catch { return false; }
  }

  async function toggleCommentLike(post: Post, comment: Comment) {
    await setPostCommentLike(supabase, activeProfile.id, comment.id, Boolean(comment.liked));
    await refreshFeed();
  }

  async function deleteComment(post: Post, comment: Comment) {
    await removePostComment(supabase, activeProfile.id, comment.id);
    await refreshFeed();
  }

  async function editCaption(post: Post, caption: string) {
    await updatePostCaption(supabase, activeProfile.id, post.id, caption);
    setPosts((current) => current.map((item) => item.id === post.id ? { ...item, caption } : item));
  }

  async function sharePost(post: Post) {
    const url = window.location.origin + "/post/" + post.id;
    try {
      if (navigator.share) await navigator.share({ title: "Avenzo post", url });
      else { await navigator.clipboard.writeText(url); }
    } catch { /* A dismissed share sheet is not an error. */ }
  }

  async function repost(post: Post) {
    await setPostReposted(supabase, activeProfile.id, post.id, Boolean(post.reposted));
    await refreshFeed();
  }

  async function vote(post: Post, optionId: string) {
    if (!post.poll) return;
    await setPostPollVote(supabase, activeProfile.id, post.poll.id, optionId, post.poll.selectedOptionId || null);
    await refreshFeed();
  }

  async function remove(post: Post) {
    if (!window.confirm("Delete this post? This cannot be undone.")) return;
    await removePost(supabase, activeProfile.id, post);
    setPosts((current) => current.filter((item) => item.id !== post.id));
  }

  async function report(post: Post) {
    await reportPost(supabase, activeProfile.id, post.id);
  }

  function createPost() {
    setNotice("Post publishing is paused because the social backend tables have been removed.");
  }

  function openStory(story: Story) {
    const firstUnseen = storySequence.find((item) => item.author_id === story.author_id && !item.viewed);
    setStoryViewer(firstUnseen || story);
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="avenzo-reference-home">
      <header className="ar-topbar">
        <Link href="/home" className="ar-brand" aria-label="Avenzo home">
          <BrandLogo size={34} />
          <span>avenzo<span className="ar-brand-dot">.</span></span>
        </Link>
        <label className="ar-search">
          <Icon name="search" size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") router.push("/home?screen=explore"); }}
            placeholder="Search people, posts and moments"
            aria-label="Search Avenzo"
          />
        </label>
        <div className="ar-top-actions">
          <button type="button" aria-label="Notifications" onClick={() => router.push("/home?screen=activity")}><Icon name="bellModern" size={20} /></button>
          <button type="button" aria-label="Messages" onClick={() => router.push("/messages")}><Icon name="chatRound" size={20} /></button>
          <button type="button" className="ar-create" onClick={createPost}><Icon name="plus" size={16} /> Create a post</button>
          <ThemeSwitch />
        </div>
      </header>

      <div className="ar-shell">
        <aside className="ar-sidebar">
          <div className="ar-profile">
            <Link href="/home?screen=profile" className="ar-avatar-link">
              <AvatarImage src={avatarFor(activeProfile)} alt={activeProfile.display_name} size={104} />
            </Link>
            <b>{activeProfile.display_name}</b>
            <span>@{activeProfile.username}<VerifiedBadge verified={activeProfile.verified} /></span>
            <div className="ar-stats">
              <Link href="/home?screen=profile"><strong>{stats.posts}</strong><small>Posts</small></Link>
              <Link href="/home?screen=profile"><strong>{stats.followers}</strong><small>Followers</small></Link>
              <Link href="/home?screen=profile"><strong>{stats.following}</strong><small>Following</small></Link>
            </div>
            {activeProfile.bio && <p>{activeProfile.bio}</p>}
          </div>

          <div className="ar-sidebar-label">YOUR SPACE</div>
          <nav className="ar-nav" aria-label="Primary navigation">
            {NAV.map((item) => (
              <Link key={item.label} href={item.href} className={item.label === "Home" ? "active" : ""}>
                <Icon name={item.icon} size={19} />
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>
          <button type="button" className="ar-nav-settings" onClick={() => router.push("/settings")}><Icon name="settingsModern" size={19} /> Settings</button>
          {activeProfile.is_admin && <button type="button" className="ar-nav-settings" onClick={() => router.push("/admin/verification")}><Icon name="userModern" size={19} /> Verification admin</button>}
          <button type="button" className="ar-signout" onClick={signOut}><Icon name="logout" size={18} /> Sign out</button>
        </aside>

        <main className="ar-main">
          <section className="ar-heading">
            <div><span className="ar-eyebrow">YOUR WORLD, IN ONE PLACE</span><h1>Stories</h1></div>
            <button type="button" className="ar-mobile-create" onClick={createPost}><Icon name="plus" size={16} /> Post</button>
          </section>

          <section className="ar-stories" aria-label="Stories">
            <button type="button" className="ar-story ar-story-own" onClick={() => setNotice("Story publishing is paused because the Stories backend table has been removed.")}>
              <span className="ar-story-ring"><AvatarImage src={avatarFor(activeProfile)} alt="" size={80} /><i>+</i></span>
              <small>Your story</small>
            </button>
            {storyAvatars.map((story) => (
              <button type="button" className={"ar-story " + (story.viewed ? "viewed" : "unseen")} key={story.id} onClick={() => openStory(story)}>
                <span className="ar-story-ring"><AvatarImage src={avatarFor(story.profile || profile)} alt="" size={80} /></span>
                <small>{story.author_id === activeProfile.id ? "Your story" : story.profile?.username || "Member"}</small>
              </button>
            ))}
            {storyAvatars.length === 0 && <p className="ar-stories-empty">Moments from people you follow will appear here.</p>}
          </section>

          <section className="ar-feed-head">
            <div><span className="ar-eyebrow">THE COMMUNITY</span><h2>Feed</h2></div>
            <div className="ar-feed-tabs" role="group" aria-label="Feed source">
              <button type="button" className={feedMode === "following" ? "active" : ""} aria-pressed={feedMode === "following"} onClick={() => setFeedMode("following")}>Following</button>
              <button type="button" className={feedMode === "discover" ? "active" : ""} aria-pressed={feedMode === "discover"} onClick={() => setFeedMode("discover")}>Discover</button>
            </div>
          </section>

          {notice && <div className="ar-notice" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice("")}>Dismiss</button></div>}
          {error && <div className="ar-error" role="alert"><span>{error}</span><button type="button" onClick={() => void loadFeed(feedMode)}>Retry</button></div>}
          {loading ? (
            <div className="ar-feed-grid" aria-label="Loading feed">{[0,1,2].map((item) => <div className="ar-skeleton" key={item}><i /><b /><span /><div /></div>)}</div>
          ) : posts.length === 0 ? (
            <div className="ar-empty"><span className="ar-empty-mark">A</span><h3>Your feed starts here.</h3><p>Follow people or share your first moment to bring your Avenzo feed to life.</p><button type="button" onClick={createPost}>Create your first post</button></div>
          ) : (
            <div className="ar-feed-grid">
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  saved={saved.includes(post.id)}
                  mediaUrl={post.media_path ? mediaUrl(post.media_path) : ""}
                  onLike={() => void toggleLike(post)}
                  onSave={() => void toggleSave(post)}
                  onShare={() => void sharePost(post)}
                  onRepost={() => void repost(post)}
                  onPollVote={(optionId) => void vote(post, optionId)}
                  onComment={(body, parentId) => addComment(post, body, parentId)}
                  onCommentLike={(comment) => void toggleCommentLike(post, comment)}
                  onCommentDelete={(comment) => void deleteComment(post, comment)}
                  onEditCaption={(caption) => void editCaption(post, caption)}
                  onReport={() => void report(post)}
                  currentUserId={activeProfile.id}
                  own={post.author_id === activeProfile.id}
                  onDelete={() => void remove(post)}
                  autoplayVideo={runtime.feed_autoplay_videos}
                  dataSaving={runtime.data_saving_mode || runtime.use_less_mobile_data}
                  commentAvatarUrl={avatarFor(activeProfile)}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      <nav className="ar-mobile-nav" aria-label="Mobile navigation">
        <Link href="/home" aria-label="Home" className="active"><Icon name="homeModern" size={21} /></Link>
        <Link href="/home?screen=explore" aria-label="Discover"><Icon name="search" size={21} /></Link>
        <button type="button" onClick={createPost} aria-label="Create"><Icon name="plus" size={22} /></button>
        <Link href="/reels" aria-label="Clips"><Icon name="filmModern" size={21} /></Link>
        <Link href="/home?screen=profile" aria-label="Profile"><AvatarImage src={avatarFor(activeProfile)} alt="" size={28} /></Link>
      </nav>

      {storyViewer && <StoryViewer
        story={storyViewer}
        fallbackProfile={profile}
        currentUserId={activeProfile.id}
        mediaUrl={mediaUrl}
        onClose={() => setStoryViewer(null)}
        onNext={() => setStoryViewer((current) => {
          if (!current) return null;
          const next = storySequence[storySequence.findIndex((item) => item.id === current.id) + 1];
          return next || null;
        })}
        onPrevious={() => setStoryViewer((current) => {
          if (!current) return null;
          const previous = storySequence[storySequence.findIndex((item) => item.id === current.id) - 1];
          return previous || current;
        })}
        hasPrevious={storyPosition > 0}
        position={storyPosition}
        total={Math.max(1, storySequence.length)}
        autoplayVideo={runtime.feed_autoplay_videos}
        dataSaving={runtime.data_saving_mode || runtime.use_less_mobile_data}
      />}
    </div>
  );
}


class HomeReferenceBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };

  static getDerivedStateFromError(error: Error) {
    return { error: error.message || "Unknown render error" };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Avenzo home render failed", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <main className="ar-fatal-error" role="alert">
          <h1>Avenzo home could not render</h1>
          <p>{this.state.error}</p>
          <button type="button" onClick={() => window.location.reload()}>Retry</button>
        </main>
      );
    }
    return this.props.children;
  }
}

export default function HomeReferenceClient({ profile }: { profile?: Profile }) {
  return (
    <HomeReferenceBoundary>
      <HomeReferenceInner initialProfile={profile} />
    </HomeReferenceBoundary>
  );
}
