export type Screen =
  | "home"
  | "explore"
  | "messages"
  | "activity"
  | "saved"
  | "profile";

export type Profile = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  website?: string | null;
  verified?: boolean;
  is_admin?: boolean;
  created_at?: string;
  theme_colors?: import("./lib/profile-theme").ThemeColors | null;
};

export type Comment = {
  id: string;
  body: string;
  user_id: string;
  created_at: string;
  parent_id?: string | null;
  likeCount?: number;
  liked?: boolean;
  profile?: Profile;
};

export type PostMediaItem = {
  id: string;
  post_id: string;
  media_path: string;
  media_type: "image";
  media_width: number | null;
  media_height: number | null;
  alt_text: string;
  position: number;
  url: string;
};

export type PostPollOption = {
  id: string;
  label: string;
  position: number;
  voteCount: number;
};

export type PostPoll = {
  id: string;
  post_id: string;
  question: string;
  multiple_choice: boolean;
  closes_at: string | null;
  totalVotes: number;
  selectedOptionId: string | null;
  options: PostPollOption[];
};

export type Post = {
  id: string;
  author_id: string;
  caption: string;
  media_path: string | null;
  media_type: "image" | "video" | null;
  media_width?: number | null;
  media_height?: number | null;
  cover_path?: string | null;
  hashtags?: string[];
  mentions?: string[];
  location?: string;
  created_at: string;
  pinned_at?: string | null;
  profile?: Profile;
  likeCount: number;
  liked: boolean;
  commentCount: number;
  comments: Comment[];
  reposted?: boolean;
  mediaItems?: PostMediaItem[];
  collaborators?: Profile[];
  poll?: PostPoll;
};

export type Reel = {
  id: string;
  author_id: string;
  title: string;
  caption: string;
  media_path: string;
  media_type: "video";
  cover_path: string | null;
  media_width?: number | null;
  media_height?: number | null;
  hashtags: string[];
  mentions: string[];
  location: string;
  viewCount: number;
  shareCount: number;
  saveCount: number;
  created_at: string;
  profile?: Profile;
  likeCount: number;
  liked: boolean;
  commentCount: number;
  comments: Comment[];
  reposted?: boolean;
};

export type Story = {
  id: string;
  author_id: string;
  media_path: string;
  media_type: "image" | "video";
  media_width?: number | null;
  media_height?: number | null;
  caption?: string;
  hashtags?: string[];
  mentions?: string[];
  location?: string;
  cover_path?: string | null;
  created_at: string;
  expires_at: string;
  profile?: Profile;
  viewed?: boolean;
  viewerCount?: number;
};

export type Message = {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
  read_at?: string | null;
};

export type Chat = {
  profile: Profile;
  last: string;
  updated: string;
  unread: number;
};

export type ProfileStats = {
  posts: number;
  followers: number;
  following: number;
};

export type FollowRelationshipState =
  | "none"
  | "requested"
  | "following"
  | "self";

export type NotificationRow = {
  id: string;
  type:
    | "follow"
    | "follow_request"
    | "follow_request_accepted"
    | "like"
    | "comment"
    | "reply"
    | "comment_like"
    | "message"
    | "message_request"
    | "message_reply"
    | "message_reaction"
    | "collab_invite"
    | "collab_accepted";
  created_at: string;
  actor_id: string;
  entity_id?: string | null;
  read_at?: string | null;
};
