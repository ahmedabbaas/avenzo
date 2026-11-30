"use client";

import {
  type ChangeEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import BrandLogo from "../../../components/brand-logo";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import AvatarImage from "../../social/components/avatar-image";
import { MessagesSkeleton } from "../../social/components/loading-skeletons";
import UserMediaImage from "../../social/components/user-media-image";
import Icon from "../../social/components/icon";
import { avatarFor, formatRelativeTime } from "../../social/lib/profile";
import type { Profile } from "../../social/types";
import {
  acceptMessageRequest,
  blockUserFromMessages,
  deleteConversationForMe,
  deleteMessageForEveryone,
  deleteMessageRequest,
  editMessage,
  ensureConversation,
  fetchActiveNotes,
  fetchConversationMessages,
  fetchInbox,
  fetchInboxPair,
  fetchMessageUsers,
  fetchMessagingPrivacy,
  fetchPinnedMessages,
  fetchScheduledMessages,
  hideMessageForMe,
  markMessageDelivered,
  markMessagesRead,
  reportMessage,
  reportUserFromMessages,
  restrictUser,
  sendDirectMessage,
  sendMessageAttachment,
  scheduleDirectMessage,
  cancelScheduledMessage,
  saveOwnNote,
  deleteOwnNote,
  setConversationMuted,
  setConversationTheme,
  setConversationFolder,
  setConversationPinned,
  setMessagePinned,
  setMessageReaction,
} from "../data";
import type {
  DirectMessage,
  InboxConversation,
  MessageNote,
  MessageReaction,
  PinnedMessage,
  ScheduledMessage,
} from "../types";

const REACTIONS = ["❤️", "😂", "👍", "😮", "😢", "😡"];
const CHAT_THEMES: Array<{
  id: InboxConversation["theme"];
  label: string;
}> = [
  { id: "violet", label: "Violet" },
  { id: "ocean", label: "Ocean" },
  { id: "emerald", label: "Emerald" },
  { id: "sunset", label: "Sunset" },
  { id: "mono", label: "Mono" },
];
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const ALLOWED_ATTACHMENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "audio/webm",
  "audio/mpeg",
  "audio/mp4",
  "audio/ogg",
  "audio/aac",
  "application/pdf",
  "text/plain",
]);

function profileFromInbox(item: InboxConversation): Profile {
  return {
    id: item.other_user_id,
    username: item.username,
    display_name: item.display_name,
    bio: "",
    avatar_url: item.avatar_url,
    verified: item.verified,
  };
}

function dateLabel(value: string) {
  const date = new Date(value);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.round((today.getTime() - target.getTime()) / 86400000);

  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

function messageTime(value: string) {
  return new Date(value).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function inboxTime(value: string) {
  const date = new Date(value);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.round((today.getTime() - target.getTime()) / 86400000);

  if (diff === 0) {
    return date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  if (diff === 1) return "Yesterday";

  return date.toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: date.getFullYear() === now.getFullYear() ? undefined : "2-digit",
  });
}

function recordingTime(value: number) {
  const minutes = Math.floor(value / 60);
  const seconds = value % 60;
  return minutes + ":" + String(seconds).padStart(2, "0");
}

function fileSizeLabel(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "File";
  if (value < 1024 * 1024) return Math.max(1, Math.round(value / 1024)) + " KB";
  return (value / (1024 * 1024)).toFixed(value >= 10 * 1024 * 1024 ? 0 : 1) + " MB";
}

const subscribeToWideMessagesLayout = (notify: () => void) => {
  const query = window.matchMedia("(min-width: 1181px)");
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const getWideMessagesLayout = () => window.matchMedia("(min-width: 1181px)").matches;
const getServerMessagesLayout = () => false;

function defaultScheduleValue() {
  const date = new Date(Date.now() + 15 * 60 * 1000);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function receipt(message: DirectMessage, own: boolean) {
  if (!own) return "";
  if (message.read_at) return "✓✓ Seen";
  if (message.delivered_at) return "✓✓ Delivered";
  return "✓ Sent";
}

function reactionGroups(reactions: MessageReaction[]) {
  const grouped = new Map<string, number>();
  for (const reaction of reactions) {
    grouped.set(reaction.emoji, (grouped.get(reaction.emoji) || 0) + 1);
  }
  return [...grouped.entries()];
}

export default function MessagesWorkspace({
  currentUser,
  initialUsername = "",
  sharePostId = "",
  shareReelId = "",
  shareProfileId = "",
  initialTab = "primary",
  focusedConversation = false,
}: {
  currentUser: Profile;
  initialUsername?: string;
  sharePostId?: string;
  shareReelId?: string;
  shareProfileId?: string;
  initialTab?: "primary" | "requests";
  focusedConversation?: boolean;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [inbox, setInbox] = useState<InboxConversation[]>([]);
  const [requests, setRequests] = useState<InboxConversation[]>([]);
  const [active, setActive] = useState<InboxConversation | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [pinnedMessages, setPinnedMessages] = useState<PinnedMessage[]>([]);
  const [scheduledMessages, setScheduledMessages] = useState<ScheduledMessage[]>([]);
  const [people, setPeople] = useState<Profile[]>([]);
  const [notes, setNotes] = useState<MessageNote[]>([]);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteBody, setNoteBody] = useState("");
  const [noteAudience, setNoteAudience] =
    useState<MessageNote["audience"]>("followers");
  const [query, setQuery] = useState("");
  const inboxSearchRef = useRef<HTMLInputElement | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [messageQuery, setMessageQuery] = useState("");
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<DirectMessage | null>(null);
  const [tab, setTab] =
    useState<"primary" | "general" | "requests">(initialTab);
  const [newMessageOpen, setNewMessageOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [detailsOverride, setDetailsOverride] = useState<boolean | null>(null);
  const wideMessagesLayout = useSyncExternalStore(
    subscribeToWideMessagesLayout,
    getWideMessagesLayout,
    getServerMessagesLayout,
  );
  const detailsOpen = detailsOverride ?? wideMessagesLayout;
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileInboxMenuOpen, setMobileInboxMenuOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  const [actionMessage, setActionMessage] = useState<DirectMessage | null>(null);
  const [typing, setTyping] = useState(false);
  const [otherOnline, setOtherOnline] = useState(false);
  const [otherAllowsOnline, setOtherAllowsOnline] = useState(false);
  const [ownOnlineEnabled, setOwnOnlineEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [notice, setNotice] = useState("");
  const [online, setOnline] = useState(true);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [unreadAnchorId, setUnreadAnchorId] = useState("");
  const [viewer, setViewer] = useState("");
  const [sharePending, setSharePending] = useState(
    sharePostId || shareReelId || shareProfileId
  );
  const fileRef = useRef<HTMLInputElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const messageSearchRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordingChunksRef = useRef<BlobPart[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const cancelRecordingRef = useRef(false);
  const stickToBottomRef = useRef(true);
  const typingTimer = useRef<number | null>(null);
  const messageHoldTimerRef = useRef<number | null>(null);
  const messageHoldStartRef = useRef<{ x: number; y: number } | null>(null);
  const activeRef = useRef<InboxConversation | null>(null);
  const typingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(
    null
  );

  const pendingShare = sharePending;

  const returnToInbox = useCallback(() => {
    if (focusedConversation) {
      router.push("/messages");
      return;
    }
    setActive(null);
  }, [focusedConversation, router]);

  const scrollToLatest = useCallback((behavior: ScrollBehavior = "auto") => {
    const node = bodyRef.current;
    if (!node) return;

    window.requestAnimationFrame(() => {
      node.scrollTo({
        top: node.scrollHeight,
        behavior,
      });
    });
  }, []);

  function handleMessageScroll() {
    const node = bodyRef.current;
    if (!node) return;

    const distanceFromBottom =
      node.scrollHeight - node.scrollTop - node.clientHeight;

    const nearBottom = distanceFromBottom < 120;
    stickToBottomRef.current = nearBottom;
    setShowJumpToLatest(distanceFromBottom > 180);
  }

  useEffect(() => {
    activeRef.current = active;
  }, [active]);


  useEffect(() => {
    const syncNetworkState = () => setOnline(navigator.onLine);
    syncNetworkState();
    window.addEventListener("online", syncNetworkState);
    window.addEventListener("offline", syncNetworkState);
    return () => {
      window.removeEventListener("online", syncNetworkState);
      window.removeEventListener("offline", syncNetworkState);
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const key =
      "avenzo:dm-draft:" + currentUser.id + ":" + active.conversation_id;
    const timer = window.setTimeout(() => {
      if (text.trim()) {
        window.localStorage.setItem(key, text);
      } else {
        window.localStorage.removeItem(key);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [active, currentUser.id, text]);

  useEffect(() => {
    const node = composerRef.current;
    if (!node) return;
    node.style.height = "0px";
    node.style.height = Math.min(Math.max(node.scrollHeight, 36), 132) + "px";
  }, [text, recording]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoreOpen(false);
        setThemeOpen(false);
        setSearchOpen(false);
        setMobileInboxMenuOpen(false);
        setActionMessage(null);
        setViewer("");
        setReplyTo(null);
      }

      if (
        activeRef.current &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setSearchOpen(true);
        window.setTimeout(() => messageSearchRef.current?.focus(), 0);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!notice) return;

    const timer = window.setTimeout(() => setNotice(""), 5200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function clearMessageHold() {
    if (messageHoldTimerRef.current !== null) {
      window.clearTimeout(messageHoldTimerRef.current);
      messageHoldTimerRef.current = null;
    }
    messageHoldStartRef.current = null;
  }

  function startMessageHold(message: DirectMessage, x: number, y: number) {
    clearMessageHold();
    if (message.deleted_for_everyone_at) return;

    messageHoldStartRef.current = { x, y };
    messageHoldTimerRef.current = window.setTimeout(() => {
      setActionMessage(message);
      messageHoldTimerRef.current = null;
      messageHoldStartRef.current = null;
      if ("vibrate" in navigator) {
        navigator.vibrate(18);
      }
    }, 420);
  }

  function moveMessageHold(x: number, y: number) {
    const start = messageHoldStartRef.current;
    if (!start) return;
    if (Math.abs(x - start.x) > 10 || Math.abs(y - start.y) > 10) {
      clearMessageHold();
    }
  }

  function openMessageActions(message: DirectMessage) {
    clearMessageHold();
    if (!message.deleted_for_everyone_at) {
      setActionMessage(message);
    }
  }

  const loadNotes = useCallback(async () => {
    setNotes(await fetchActiveNotes(supabase));
  }, [supabase]);

  const loadLists = useCallback(async (preferCache = false) => {
    const { inbox: nextInbox, requests: nextRequests } = await fetchInboxPair(supabase, currentUser.id, preferCache);
    setInbox(nextInbox);
    setRequests(nextRequests);

    const current = activeRef.current;
    if (current) {
      const replacement = [...nextInbox, ...nextRequests].find(
        (item) => item.conversation_id === current.conversation_id
      );
      if (replacement) setActive(replacement);
    }
  }, [supabase, currentUser.id]);

  useEffect(() => {
    const candidates = [...inbox, ...requests].slice(0, 8);
    for (const item of candidates) {
      router.prefetch("/u/" + encodeURIComponent(item.username));
    }
  }, [inbox, requests, router]);

  const loadPeople = useCallback(
    async (search = "") => {
      const next = await fetchMessageUsers(
        supabase,
        currentUser.id,
        search
      );
      setPeople(next);
      return next;
    },
    [supabase, currentUser.id]
  );

  const loadConversation = useCallback(
    async (conversation: InboxConversation) => {
      const draftKey =
        "avenzo:dm-draft:" + currentUser.id + ":" + conversation.conversation_id;
      setText(window.localStorage.getItem(draftKey) || "");
      setReplyTo(null);
      setUnreadAnchorId("");
      setShowJumpToLatest(false);
      setActive(conversation);
      router.prefetch("/u/" + encodeURIComponent(conversation.username));
      setChatLoading(true);
      setChatError("");
      stickToBottomRef.current = true;

      try {
        const [nextMessages, nextPinnedMessages, nextScheduledMessages] =
          await Promise.all([
            fetchConversationMessages(
              supabase,
              conversation.conversation_id
            ),
            fetchPinnedMessages(
              supabase,
              conversation.conversation_id
            ),
            fetchScheduledMessages(
              supabase,
              conversation.conversation_id
            ),
          ]);
        setMessages(nextMessages);
        setPinnedMessages(nextPinnedMessages);
        setScheduledMessages(nextScheduledMessages);
        setUnreadAnchorId(
          conversation.unread_count > 0
            ? nextMessages[
                Math.max(0, nextMessages.length - conversation.unread_count)
              ]?.id || ""
            : ""
        );

        if (!conversation.request_incoming) {
          void markMessagesRead(
            supabase,
            conversation.conversation_id
          ).catch(() => undefined);
        }

        void fetchMessagingPrivacy(
          supabase,
          conversation.other_user_id
        )
          .then((privacy) => setOtherAllowsOnline(privacy.onlineStatus))
          .catch(() => undefined);
        void loadLists().catch(() => undefined);
        window.setTimeout(() => scrollToLatest("auto"), 0);
      } catch {
        setChatError(
          "Conversation could not be loaded. Check your connection and try again."
        );
      } finally {
        setChatLoading(false);
      }
    },
    [supabase, loadLists, router, scrollToLatest, currentUser.id]
  );

  const openConversation = useCallback((conversation: InboxConversation) => {
    router.push("/messages/" + encodeURIComponent(conversation.username));
  }, [router]);

  useEffect(() => {
    let activeEffect = true;

    const timer = window.setTimeout(() => {
      setLoadError("");
      void supabase
        .from("privacy_settings")
        .select("online_status")
        .eq("user_id", currentUser.id)
        .single()
        .then(({ data }) => {
          if (activeEffect) setOwnOnlineEnabled(data?.online_status ?? true);
        })
        .then(undefined, () => undefined);
      void loadLists(true)
        .then(async () => {
          if (!activeEffect) return;
          setLoading(false);
          setLoadError("");

          void loadNotes().catch(() => undefined);

          if (!initialUsername) {
            void loadPeople("").catch(() => undefined);
            return;
          }

          const users = await loadPeople(initialUsername);
          if (!activeEffect) return;
          const person = users.find(
            (item) =>
              item.username.toLowerCase() === initialUsername.toLowerCase()
          );
          if (person) {
            const ensured = await ensureConversation(supabase, person.id);
            const all = [
              ...(await fetchInbox(supabase, false)),
              ...(await fetchInbox(supabase, true)),
            ];
            const found =
              all.find(
                (item) =>
                  item.conversation_id === ensured.conversationId
              ) || {
                conversation_id: ensured.conversationId,
                other_user_id: person.id,
                username: person.username,
                display_name: person.display_name,
                avatar_url: person.avatar_url,
                verified: Boolean(person.verified),
                last_message: "",
                last_message_type: null,
                last_message_at: new Date().toISOString(),
                unread_count: 0,
                request_status:
                  ensured.requestStatus as InboxConversation["request_status"],
                request_incoming: false,
                muted: false,
                theme: "violet" as InboxConversation["theme"],
                inbox_folder: "primary" as InboxConversation["inbox_folder"],
                pinned: false,
                pinned_at: null,
              };

            await loadConversation(found);
          }
        })
        .catch(() => {
          if (activeEffect) {
            setLoadError(
              "Messages could not be loaded. Check your connection and try again."
            );
            setNotice("Messages could not be loaded right now.");
            setLoading(false);
          }
        });
    }, 0);

    return () => {
      activeEffect = false;
      window.clearTimeout(timer);
    };
  }, [
    currentUser.id,
    initialUsername,
    loadConversation,
    loadLists,
    loadPeople,
    loadNotes,
    supabase,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        void loadPeople(query).catch(() =>
          setNotice("User search is unavailable right now.")
        );
      },
      query.trim() ? 280 : 0
    );

    return () => window.clearTimeout(timer);
  }, [query, loadPeople]);

  useEffect(() => {
    if (!active || !stickToBottomRef.current) return;
    scrollToLatest("smooth");
  }, [active, messages.length, scrollToLatest]);

  useEffect(() => {
    const channel = supabase
      .channel("avenzo-dm-inbox-" + currentUser.id)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: "recipient_id=eq." + currentUser.id,
        },
        async (payload) => {
          const incoming = payload.new as DirectMessage;
          await markMessageDelivered(supabase, incoming.id);

          if (
            activeRef.current?.conversation_id === incoming.conversation_id
          ) {
            const next = await fetchConversationMessages(
              supabase,
              incoming.conversation_id
            );
            setMessages(next);
            if (!activeRef.current.request_incoming) {
              await markMessagesRead(
                supabase,
                incoming.conversation_id
              );
            }
          }

          await loadLists();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "message_reactions" },
        async () => {
          const conversation = activeRef.current;
          if (!conversation) return;
          setMessages(
            await fetchConversationMessages(
              supabase,
              conversation.conversation_id
            )
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "message_requests" },
        () => void loadLists()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notes" },
        () => void loadNotes()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, currentUser.id, loadLists, loadNotes]);

  useEffect(() => {
    if (!active) {
      const timer = window.setTimeout(() => {
        setPinnedMessages([]);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    const channel = supabase
      .channel("avenzo-dm-pins-" + active.conversation_id)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "message_pins",
          filter: "conversation_id=eq." + active.conversation_id,
        },
        () => {
          void fetchPinnedMessages(
            supabase,
            active.conversation_id
          ).then(setPinnedMessages);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [active, supabase]);

  useEffect(() => {
    if (!active) {
      const timer = window.setTimeout(() => {
        setTyping(false);
        setOtherOnline(false);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    const channel = supabase.channel(
      "avenzo-dm-presence-" + active.conversation_id,
      {
        config: {
          presence: { key: currentUser.id },
          broadcast: { self: false },
        },
      }
    );

    typingChannelRef.current = channel;

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        setOtherOnline(
          otherAllowsOnline &&
            Object.prototype.hasOwnProperty.call(
              state,
              active.other_user_id
            )
        );
      })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (payload?.userId !== active.other_user_id) return;
        setTyping(Boolean(payload.typing));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED" && ownOnlineEnabled) {
          await channel.track({
            userId: currentUser.id,
            onlineAt: new Date().toISOString(),
          });
        }
      });

    return () => {
      if (typingChannelRef.current === channel) {
        typingChannelRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [
    active,
    currentUser.id,
    otherAllowsOnline,
    ownOnlineEnabled,
    supabase,
  ]);

  useEffect(() => {
    return () => {
      clearRecordingTimer();
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        cancelRecordingRef.current = true;
        mediaRecorderRef.current.stop();
      }
      stopRecordingStream();
    };
  }, []);

  function openOwnNote() {
    const own = notes.find((note) => note.user_id === currentUser.id);
    setNoteBody(own?.body || "");
    setNoteAudience(own?.audience || "followers");
    setNoteOpen(true);
  }

  async function saveNote() {
    const clean = noteBody.trim();
    if (!clean) {
      setNotice("Write something before sharing your Note.");
      return;
    }

    try {
      await saveOwnNote(
        supabase,
        currentUser.id,
        clean,
        noteAudience
      );
      setNoteOpen(false);
      await loadNotes();
      setNotice("Note shared for 24 hours.");
    } catch {
      setNotice("Could not share your Note.");
    }
  }

  async function removeNote() {
    try {
      await deleteOwnNote(supabase, currentUser.id);
      setNoteOpen(false);
      setNoteBody("");
      await loadNotes();
      setNotice("Note removed.");
    } catch {
      setNotice("Could not remove your Note.");
    }
  }

  async function openNoteConversation(note: MessageNote) {
    if (note.user_id === currentUser.id) {
      openOwnNote();
      return;
    }

    const person: Profile = {
      id: note.user_id,
      username: note.username,
      display_name: note.display_name,
      bio: "",
      avatar_url: note.avatar_url,
      verified: note.verified,
    };

    await startConversation(person);
  }

  async function startConversation(person: Profile) {
    if (person.id === currentUser.id) return;
    setNotice("");

    try {
      const ensured = await ensureConversation(supabase, person.id);
      await loadLists();

      const all = [
        ...(await fetchInbox(supabase, false)),
        ...(await fetchInbox(supabase, true)),
      ];

      const item =
        all.find(
          (conversation) =>
            conversation.conversation_id === ensured.conversationId
        ) || {
          conversation_id: ensured.conversationId,
          other_user_id: person.id,
          username: person.username,
          display_name: person.display_name,
          avatar_url: person.avatar_url,
          verified: Boolean(person.verified),
          last_message: "",
          last_message_type: null,
          last_message_at: new Date().toISOString(),
          unread_count: 0,
          request_status: ensured.requestStatus as InboxConversation["request_status"],
          request_incoming: false,
          muted: false,
          theme: "violet" as InboxConversation["theme"],
          inbox_folder: "primary" as InboxConversation["inbox_folder"],
          pinned: false,
          pinned_at: null,
        };

      setNewMessageOpen(false);
      setQuery("");
      openConversation(item);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to start chat.";
      setNotice(
        message.includes("MESSAGE")
          ? "This account is not accepting messages from you."
          : message
      );
    }
  }

  function openSchedule() {
    if (!active || !text.trim()) return;
    if (active.request_status !== "accepted") {
      setNotice("Accept the message request before scheduling a message.");
      return;
    }
    setScheduleAt(defaultScheduleValue());
    setScheduleOpen(true);
  }

  async function scheduleCurrentMessage() {
    if (!active || !text.trim() || !scheduleAt) return;
    if (!online) {
      setNotice("You’re offline. Reconnect before scheduling a message.");
      return;
    }

    const sendDate = new Date(scheduleAt);
    if (Number.isNaN(sendDate.getTime())) {
      setNotice("Choose a valid date and time.");
      return;
    }

    setSending(true);
    try {
      await scheduleDirectMessage(
        supabase,
        active.conversation_id,
        active.other_user_id,
        text.trim(),
        sendDate.toISOString(),
        replyTo?.id || null
      );
      setText("");
      setReplyTo(null);
      setScheduleOpen(false);
      setScheduledMessages(
        await fetchScheduledMessages(
          supabase,
          active.conversation_id
        )
      );
      setNotice("Message scheduled.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      setNotice(
        message.includes("SCHEDULE_TOO_SOON")
          ? "Schedule it at least 30 seconds from now."
          : message.includes("SCHEDULE_TOO_FAR")
            ? "Messages can be scheduled up to 30 days ahead."
            : "Message could not be scheduled."
      );
    } finally {
      setSending(false);
    }
  }

  async function cancelScheduled(item: ScheduledMessage) {
    if (!active) return;

    try {
      await cancelScheduledMessage(supabase, item.id);
      setScheduledMessages((current) =>
        current.filter((message) => message.id !== item.id)
      );
      setNotice("Scheduled message cancelled.");
    } catch {
      setNotice("Could not cancel scheduled message.");
    }
  }

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const clean = text.trim();
    if (!active || !clean || sending || active.request_incoming) return;
    if (!online) {
      setNotice("You’re offline. Reconnect to send this message.");
      return;
    }

    setSending(true);
    setNotice("");

    try {
      stickToBottomRef.current = true;
      const message = await sendDirectMessage({
        supabase,
        conversationId: active.conversation_id,
        senderId: currentUser.id,
        recipientId: active.other_user_id,
        body: clean,
        replyToId: replyTo?.id || null,
      });

      setMessages((current) => [
        ...current,
        { ...message, attachments: [], reactions: [], reply_to: replyTo },
      ]);
      setText("");
      window.localStorage.removeItem(
        "avenzo:dm-draft:" + currentUser.id + ":" + active.conversation_id
      );
      setReplyTo(null);
      await loadLists();
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";

      setNotice(
        active.request_status === "pending"
          ? "Wait for this message request to be accepted before sending more."
          : detail.includes("MESSAGING_BLOCKED")
            ? "Messaging is unavailable because one of these accounts is blocked."
            : detail.includes("MESSAGES_NOT_ALLOWED")
              ? "This account is not accepting messages from you."
              : "Couldn’t send that message. Please try again."
      );
    } finally {
      setSending(false);
    }
  }

  async function sendShare() {
    if (!active || active.request_incoming || !pendingShare) return;
    if (!online) {
      setNotice("You’re offline. Reconnect before sharing.");
      return;
    }

    const type = sharePostId
      ? "shared_post"
      : shareReelId
        ? "shared_reel"
        : "shared_profile";

    try {
      await sendDirectMessage({
        supabase,
        conversationId: active.conversation_id,
        senderId: currentUser.id,
        recipientId: active.other_user_id,
        body: "",
        messageType: type,
        sharedPostId: sharePostId || null,
        sharedReelId: shareReelId || null,
        sharedProfileId: shareProfileId || null,
      });
      setMessages(
        await fetchConversationMessages(
          supabase,
          active.conversation_id
        )
      );
      setNotice("Shared in conversation.");
      setSharePending("");
      window.history.replaceState({}, "", "/messages");
      await loadLists();
    } catch {
      setNotice("Could not share this item.");
    }
  }

  async function attach(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    if (!active || !file || active.request_incoming) return;
    if (!online) {
      setNotice("You’re offline. Reconnect before sending an attachment.");
      return;
    }

    if (
      file.size > MAX_ATTACHMENT_BYTES ||
      !ALLOWED_ATTACHMENT_TYPES.has(file.type)
    ) {
      setNotice("Choose a supported attachment up to 25 MB.");
      return;
    }

    setSending(true);
    setNotice("Sending " + file.name + "…");
    try {
      await sendMessageAttachment({
        supabase,
        conversationId: active.conversation_id,
        senderId: currentUser.id,
        recipientId: active.other_user_id,
        file,
        replyToId: replyTo?.id || null,
      });
      setReplyTo(null);
      setNotice("");
      setMessages(
        await fetchConversationMessages(
          supabase,
          active.conversation_id
        )
      );
      await loadLists();
    } catch {
      setNotice("Attachment could not be sent.");
    } finally {
      setSending(false);
    }
  }

  function clearRecordingTimer() {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  }

  function stopRecordingStream() {
    recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
    recordingStreamRef.current = null;
  }

  async function sendVoiceBlob(blob: Blob, mimeType: string) {
    if (!active || active.request_incoming || cancelRecordingRef.current) {
      cancelRecordingRef.current = false;
      return;
    }

    if (!online) {
      setNotice("Voice message kept unsent because the connection dropped. Record again after reconnecting.");
      return;
    }

    if (blob.size === 0) {
      setNotice("Voice message was empty.");
      return;
    }

    if (blob.size > MAX_ATTACHMENT_BYTES) {
      setNotice("Voice message is too large.");
      return;
    }

    const normalizedMime = (mimeType || "audio/webm").split(";")[0] || "audio/webm";
    const extension =
      normalizedMime === "audio/mp4"
        ? "m4a"
        : normalizedMime === "audio/ogg"
          ? "ogg"
          : "webm";
    const file = new File(
      [blob],
      "voice-" + Date.now() + "." + extension,
      { type: normalizedMime }
    );

    setSending(true);
    try {
      await sendMessageAttachment({
        supabase,
        conversationId: active.conversation_id,
        senderId: currentUser.id,
        recipientId: active.other_user_id,
        file,
        replyToId: replyTo?.id || null,
      });
      setReplyTo(null);
      setMessages(
        await fetchConversationMessages(
          supabase,
          active.conversation_id
        )
      );
      await loadLists();
      stickToBottomRef.current = true;
      window.setTimeout(() => scrollToLatest("smooth"), 0);
    } catch {
      setNotice("Voice message could not be sent.");
    } finally {
      setSending(false);
      cancelRecordingRef.current = false;
    }
  }

  async function startVoiceRecording() {
    if (!active || active.request_incoming || sending || recording) return;

    if (active.request_status === "pending") {
      setNotice(
        "Wait for this message request to be accepted before sending a voice message."
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setNotice("Voice recording is not supported on this device.");
      return;
    }

    if (!window.isSecureContext) {
      setNotice("Voice recording needs a secure connection.");
      return;
    }

    try {
      if (navigator.permissions?.query) {
        try {
          const permission = await navigator.permissions.query(
            { name: "microphone" } as PermissionDescriptor
          );
          if (permission.state === "denied") {
            setNotice(
              "Microphone access is blocked. Enable it in your browser or app settings."
            );
            return;
          }
        } catch {
          // Permission querying is not supported consistently in every WebView.
        }
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      recordingStreamRef.current = stream;
      recordingChunksRef.current = [];
      cancelRecordingRef.current = false;

      const preferredMime = [
        "audio/mp4",
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
      ].find((candidate) => MediaRecorder.isTypeSupported(candidate)) || "";

      let recorder: MediaRecorder;
      try {
        recorder = preferredMime
          ? new MediaRecorder(stream, {
              mimeType: preferredMime,
              audioBitsPerSecond: 64000,
            })
          : new MediaRecorder(stream, { audioBitsPerSecond: 64000 });
      } catch {
        recorder = new MediaRecorder(stream);
      }

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          recordingChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        cancelRecordingRef.current = true;
        clearRecordingTimer();
        stopRecordingStream();
        mediaRecorderRef.current = null;
        recordingChunksRef.current = [];
        setRecording(false);
        setRecordingSeconds(0);
        setNotice("Voice recording failed on this device. Try again.");
      };

      recorder.onstop = () => {
        clearRecordingTimer();
        stopRecordingStream();
        mediaRecorderRef.current = null;
        setRecording(false);
        setRecordingSeconds(0);

        const type = recorder.mimeType || "audio/webm";
        const blob = new Blob(recordingChunksRef.current, { type });
        recordingChunksRef.current = [];
        void sendVoiceBlob(blob, type);
      };

      recorder.start(250);
      setRecording(true);
      setRecordingSeconds(0);

      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((value) => {
          const next = value + 1;
          if (next >= 120) {
            window.setTimeout(() => stopVoiceRecording(true), 0);
          }
          return next;
        });
      }, 1000);
    } catch (error) {
      stopRecordingStream();
      setRecording(false);
      clearRecordingTimer();
      const errorName =
        error && typeof error === "object" && "name" in error
          ? String((error as { name?: unknown }).name || "")
          : "";
      setNotice(
        errorName === "NotAllowedError" || errorName === "SecurityError"
          ? "Microphone permission is required for voice messages."
          : errorName === "NotFoundError"
            ? "No microphone was found on this device."
            : "Could not start voice recording. Try again."
      );
    }
  }

  function stopVoiceRecording(sendRecording: boolean) {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;

    cancelRecordingRef.current = !sendRecording;
    try {
      if (recorder.state === "recording") recorder.requestData();
    } catch {
      // Some WebViews do not support requestData while stopping.
    }
    recorder.stop();
  }

  function startAudioCall() {
    if (!active || active.request_incoming) return;
    if (!online) {
      setNotice("You’re offline. Reconnect before starting a call.");
      return;
    }

    if (active.request_status !== "accepted") {
      setNotice("The message request must be accepted before starting a call.");
      return;
    }

    window.dispatchEvent(
      new CustomEvent("avenzo:start-audio-call", {
        detail: {
          conversationId: active.conversation_id,
          otherUserId: active.other_user_id,
          username: active.username,
          displayName: active.display_name,
          avatarUrl: active.avatar_url,
        },
      })
    );
  }

  function startVideoCall() {
    if (!active || active.request_incoming) return;
    if (!online) {
      setNotice("You’re offline. Reconnect before starting a video call.");
      return;
    }

    if (active.request_status !== "accepted") {
      setNotice("The message request must be accepted before starting a video call.");
      return;
    }

    window.dispatchEvent(
      new CustomEvent("avenzo:start-video-call", {
        detail: {
          conversationId: active.conversation_id,
          otherUserId: active.other_user_id,
          username: active.username,
          displayName: active.display_name,
          avatarUrl: active.avatar_url,
        },
      })
    );
  }

  async function refreshPinnedMessages(conversationId: string) {
    setPinnedMessages(
      await fetchPinnedMessages(supabase, conversationId)
    );
  }

  async function toggleMessagePinned(message: DirectMessage) {
    const isPinned = pinnedMessages.some(
      (item) => item.message_id === message.id
    );

    try {
      await setMessagePinned(supabase, message.id, !isPinned);
      await refreshPinnedMessages(message.conversation_id);
      setNotice(isPinned ? "Message unpinned." : "Message pinned.");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      setNotice(
        detail.includes("PINNED_MESSAGE_LIMIT")
          ? "You can pin up to 3 messages in a conversation."
          : "Could not update pinned messages."
      );
    }
  }

  async function react(message: DirectMessage, emoji: string) {
    const mine = message.reactions.find(
      (reaction) => reaction.user_id === currentUser.id
    );
    await setMessageReaction(
      supabase,
      currentUser.id,
      message.id,
      mine?.emoji === emoji ? null : emoji
    );
    setMessages(
      await fetchConversationMessages(
        supabase,
        message.conversation_id
      )
    );
  }

  async function messageAction(
    action: "copy" | "edit" | "delete_me" | "delete_everyone" | "report",
    message: DirectMessage
  ) {
    try {
      if (action === "copy") {
        await navigator.clipboard.writeText(message.body);
        setNotice("Message copied.");
      }
      if (action === "edit") {
        const next = window.prompt("Edit message", message.body);
        if (next?.trim()) {
          await editMessage(supabase, message.id, next.trim());
        }
      }
      if (action === "delete_me") {
        await hideMessageForMe(supabase, currentUser.id, message.id);
      }
      if (action === "delete_everyone") {
        if (
          window.confirm(
            "Delete this message for everyone? This cannot be undone."
          )
        ) {
          await deleteMessageForEveryone(supabase, message.id);
        }
      }
      if (action === "report") {
        if (window.confirm("Report this message for review?")) {
          await reportMessage(supabase, currentUser.id, message.id);
          setNotice("Message reported.");
        }
      }

      if (active) {
        setMessages(
          await fetchConversationMessages(
            supabase,
            active.conversation_id
          )
        );
      }
    } catch {
      setNotice("That message action could not be completed.");
    }
  }

  async function acceptRequest() {
    if (!active) return;
    await acceptMessageRequest(supabase, active.conversation_id);
    await loadLists();
    const next = (await fetchInbox(supabase, false)).find(
      (item) => item.conversation_id === active.conversation_id
    );
    if (next) await loadConversation(next);
    setTab("primary");
  }

  async function deleteRequest() {
    if (!active) return;
    await deleteMessageRequest(supabase, active.conversation_id);
    setActive(null);
    setMessages([]);
    await loadLists();
  }

  async function changeConversationTheme(
    theme: InboxConversation["theme"]
  ) {
    if (!active) return;

    const previous = active.theme;
    setActive({ ...active, theme });
    setThemeOpen(false);
    setMoreOpen(false);

    try {
      await setConversationTheme(supabase, active.conversation_id, theme);
      await loadLists();
    } catch {
      setActive({ ...active, theme: previous });
      setNotice("Chat theme could not be updated.");
    }
  }

  async function moveConversationFolder(
    folder: InboxConversation["inbox_folder"]
  ) {
    if (!active) return;

    const previous = active.inbox_folder;
    setActive({ ...active, inbox_folder: folder });
    setMoreOpen(false);

    try {
      await setConversationFolder(
        supabase,
        active.conversation_id,
        folder
      );
      setTab(folder);
      await loadLists();
      setNotice(
        folder === "general"
          ? "Conversation moved to General."
          : "Conversation moved to Primary."
      );
    } catch {
      setActive({ ...active, inbox_folder: previous });
      setNotice("Could not move this conversation.");
    }
  }

  async function toggleConversationPinned() {
    if (!active) return;

    const previousPinned = active.pinned;
    const previousPinnedAt = active.pinned_at;
    const nextPinned = !active.pinned;

    setActive({
      ...active,
      pinned: nextPinned,
      pinned_at: nextPinned ? new Date().toISOString() : null,
    });
    setMoreOpen(false);

    try {
      await setConversationPinned(
        supabase,
        active.conversation_id,
        nextPinned
      );
      await loadLists();
      setNotice(nextPinned ? "Conversation pinned." : "Conversation unpinned.");
    } catch (error) {
      setActive({
        ...active,
        pinned: previousPinned,
        pinned_at: previousPinnedAt,
      });

      const message = error instanceof Error ? error.message : "";
      setNotice(
        message.includes("PIN_LIMIT_REACHED")
          ? "You can pin up to 3 conversations."
          : "Could not update pinned chats."
      );
    }
  }

  async function conversationAction(
    action: "mute" | "delete" | "block" | "restrict" | "report"
  ) {
    if (!active) return;
    const otherId = active.other_user_id;

    try {
      if (action === "mute") {
        await setConversationMuted(
          supabase,
          active.conversation_id,
          !active.muted
        );
        setNotice(active.muted ? "Conversation unmuted." : "Conversation muted.");
      }
      if (action === "delete") {
        if (
          window.confirm(
            "Delete this conversation from your inbox? The other person keeps their copy."
          )
        ) {
          await deleteConversationForMe(
            supabase,
            active.conversation_id
          );
          setActive(null);
          setMessages([]);
        }
      }
      if (action === "block") {
        if (window.confirm("Block this account? New messages will stop.")) {
          await blockUserFromMessages(
            supabase,
            currentUser.id,
            otherId
          );
          setActive(null);
          setMessages([]);
        }
      }
      if (action === "restrict") {
        await restrictUser(supabase, currentUser.id, otherId);
        setNotice("Account restricted.");
      }
      if (action === "report") {
        if (window.confirm("Report this account for review?")) {
          await reportUserFromMessages(
            supabase,
            currentUser.id,
            otherId
          );
          setNotice("Account reported.");
        }
      }
      setMoreOpen(false);
      await loadLists();
    } catch {
      setNotice("Conversation action failed.");
    }
  }

  function updateTyping(next: string) {
    const clean = next.slice(0, 5000);
    setText(clean);
    if (!active) return;

    const channel = typingChannelRef.current;
    if (!channel) return;

    void channel.send({
      type: "broadcast",
      event: "typing",
      payload: {
        userId: currentUser.id,
        typing: clean.trim().length > 0,
      },
    });

    if (typingTimer.current) window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => {
      void channel.send({
        type: "broadcast",
        event: "typing",
        payload: { userId: currentUser.id, typing: false },
      });
    }, 1200);
  }

  const ownNote = notes.find((note) => note.user_id === currentUser.id);
  const visibleNotes = [
    ...(ownNote ? [ownNote] : []),
    ...notes.filter((note) => note.user_id !== currentUser.id),
  ].slice(0, 12);

  const baseConversations =
    tab === "requests"
      ? requests
      : inbox.filter(
          (item) =>
            (item.inbox_folder || "primary") === tab
        );

  const unreadConversationCount = baseConversations.filter(item => item.unread_count > 0).length;
  const primaryUnreadCount = inbox
    .filter((item) => (item.inbox_folder || "primary") === "primary")
    .reduce((total, item) => total + Math.max(0, Number(item.unread_count) || 0), 0);
  const generalUnreadCount = inbox
    .filter((item) => item.inbox_folder === "general")
    .reduce((total, item) => total + Math.max(0, Number(item.unread_count) || 0), 0);

  const shown = baseConversations.filter((item) =>
    (!unreadOnly || item.unread_count > 0) &&
    (item.display_name + " " + item.username + " " + item.last_message)
      .toLowerCase()
      .includes(query.toLowerCase().trim())
  );

  const mobileBaseConversations = tab === "requests" ? requests : inbox;
  const mobileShown = mobileBaseConversations.filter((item) =>
    (!unreadOnly || item.unread_count > 0) &&
    (item.display_name + " " + item.username + " " + item.last_message)
      .toLowerCase()
      .includes(query.toLowerCase().trim())
  );

  const filteredMessages = messageQuery.trim()
    ? messages.filter((message) =>
        message.body
          .toLowerCase()
          .includes(messageQuery.toLowerCase().trim())
      )
    : messages;

  let previousDate = "";
  const activeProfile = active ? profileFromInbox(active) : null;
  const sharedMedia = messages.flatMap((message) => {
    if (message.deleted_for_everyone_at) return [];
    const assets = message.attachments
      .filter((item) => item.kind === "image" || item.kind === "video")
      .map((item) => ({
        key: item.id,
        kind: item.kind as "image" | "video",
        label: item.file_name || (item.kind === "video" ? "Video" : "Photo"),
        src: supabase.storage.from("media").getPublicUrl(item.storage_path).data.publicUrl,
      }));
    if (message.shared_post?.media_path) {
      assets.push({
        key: "post-" + message.id,
        kind: message.shared_post.media_type === "video" ? "video" : "image",
        label: "Shared post",
        src: supabase.storage.from("media").getPublicUrl(message.shared_post.media_path).data.publicUrl,
      });
    }
    if (message.shared_reel?.media_path) {
      assets.push({
        key: "reel-" + message.id,
        kind: "video",
        label: "Shared reel",
        src: supabase.storage.from("media").getPublicUrl(message.shared_reel.cover_path || message.shared_reel.media_path).data.publicUrl,
      });
    }
    return assets;
  }).slice(-18).reverse();
  const sharedFiles = messages.flatMap((message) =>
    message.deleted_for_everyone_at
      ? []
      : message.attachments
          .filter((item) => item.kind === "file")
          .map((item) => ({
            ...item,
            url: supabase.storage.from("media").getPublicUrl(item.storage_path).data.publicUrl,
          }))
  ).slice(-12).reverse();
  const sharedLinks = [...new Set(messages.flatMap((message) =>
    message.deleted_for_everyone_at
      ? []
      : (message.body.match(/https?:\/\/[^\s<>]+/g) || []).map((value) =>
          value.replace(/[),.!?]+$/, "")
        )
  ))].slice(-12).reverse();

  return (
    <div className={"dm-workspace rich-messages-workspace" + (focusedConversation ? " dm-focused-conversation" : "") + (active && detailsOpen ? " dm-with-details" : "")}>
      <nav className="dm-app-rail" aria-label="AVENZO navigation">
        <Link className="dm-app-rail-brand" href="/home" aria-label="AVENZO home">
          <BrandLogo size={30} />
        </Link>
          <Link href="/home" aria-label="Home" title="Home"><Icon name="homeModern" size={20} /></Link>
          <Link href="/home?screen=explore" aria-label="Explore" title="Explore"><Icon name="compassModern" size={20} /></Link>
          <Link href="/messages" className="active" aria-current="page" aria-label="Messages" title="Messages"><Icon name="messagesModern" size={20} /></Link>
          <Link href="/home?screen=activity" aria-label="Activity" title="Activity"><Icon name="bellModern" size={20} /></Link>
          <Link href="/home?screen=profile" aria-label="Profile" title="Profile"><Icon name="userModern" size={20} /></Link>
          <Link className="dm-app-rail-settings" href="/settings" aria-label="Settings" title="Settings"><Icon name="settingsModern" size={20} /></Link>
      </nav>
      <section className={"dm-sidebar " + (active ? "dm-mobile-hidden" : "")}>
        <div className="dm-mobile-inbox-head" style={{ display: "none" }}>
          <div className="dm-mobile-inbox-copy">
            <span className="dm-mobile-brand">AVENZO.</span>
            <small>Hello,</small>
            <h1>{currentUser.display_name}</h1>
          </div>
          <div className="dm-mobile-inbox-actions">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((value) => !value)}
              aria-label="Search conversations"
            >
              <Icon name="search" size={22} />
            </button>
            <button
              type="button"
              onClick={() => setMobileInboxMenuOpen((value) => !value)}
              aria-label="Message options"
            >
              <Icon name="more" size={22} />
            </button>
          </div>

          {mobileInboxMenuOpen && (
            <div className="dm-mobile-inbox-menu">
              <button
                type="button"
                onClick={() => {
                  setMobileInboxMenuOpen(false);
                  setNewMessageOpen(true);
                }}
              >
                <Icon name="edit" size={17} />
                New message
              </button>
              <Link href="/messages/groups">
                <Icon name="messages" size={17} />
                Groups
              </Link>
              <Link href="/channels">
                <Icon name="activity" size={17} />
                Channels
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileInboxMenuOpen(false);
                  openOwnNote();
                }}
              >
                <Icon name="edit" size={17} />
                Your note
              </button>
            </div>
          )}
        </div>

        <div
          className={
            "dm-mobile-search" + (mobileSearchOpen ? " open" : "")
          }
          style={{ display: "none" }}
        >
          <Icon name="search" size={18} />
          <input
            aria-label="Search conversations"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tab === "requests" ? "Search requests" : "Search chats"}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
            >
              <Icon name="close" size={15} />
            </button>
          )}
        </div>

        <div
          className="dm-mobile-tabs"
          style={{ display: "none" }}
          role="tablist"
        >
          <button
            className={tab !== "requests" ? "active" : ""}
            onClick={() => {
              setTab("primary");
              setActive(null);
            }}
          >
            All Chats
          </button>
          <Link href="/messages/groups">Groups</Link>
          <button
            className={tab === "requests" ? "active" : ""}
            aria-pressed={tab === "requests"}
            onClick={() => {
              setTab("requests");
              setActive(null);
            }}
          >
            Requests
            {requests.length > 0 && <span>{requests.length}</span>}
          </button>
        </div>

        <div className="dm-channel-tabs" role="tablist" aria-label="Messaging spaces">
          <button type="button" role="tab" aria-selected="true" className="active"><span className="dm-channel-tab-icon"><Icon name="messagesModern" size={16} /></span>Direct</button>
          <Link role="tab" aria-selected="false" href="/messages/groups"><span className="dm-channel-tab-icon"><Icon name="messagesModern" size={16} /></span>Groups</Link>
          <Link role="tab" aria-selected="false" href="/channels"><span className="dm-channel-tab-icon"><Icon name="activity" size={16} /></span>Channels</Link>
          <Link role="tab" aria-selected="false" href="/messages/groups" title="Open group chats (Circle spaces are not implemented yet)"><span className="dm-channel-tab-icon"><Icon name="userModern" size={16} /></span>Circle</Link>
        </div>
        <div className="dm-sidebar-head">
          <div><h1>Messages</h1><p className="dm-account-label">@{currentUser.username}</p></div>
          <button type="button" className="icon-button dm-compose-button" onClick={() => setNewMessageOpen(true)} aria-label="New message"><Icon name="edit" size={23} /></button>
        </div>
        <nav className="dm-tools" aria-label="Messaging tools">
          <Link href="/messages/groups"><Icon name="messagesModern" size={18} />Groups</Link>
        </nav>
        <details className="dm-notes-disclosure"><summary>Notes <span>{visibleNotes.length ? visibleNotes.length + " active" : "Share a thought"}</span><Icon name="plus" size={16} /></summary>
        <div className="dm-notes-row" aria-label="Notes">
          <button
            type="button"
            className="dm-note-item own"
            onClick={openOwnNote}
            aria-label={ownNote ? "Edit your Note" : "Create a Note"}
          >
            <span className="dm-note-bubble">
              {ownNote ? ownNote.body : "Share a note…"}
            </span>
            <span className="dm-note-avatar-wrap">
              <AvatarImage
                src={avatarFor(currentUser)}
                alt={currentUser.display_name}
                size={96}
              />
              <i>+</i>
            </span>
            <small>Your note</small>
          </button>

          {visibleNotes
            .filter((note) => note.user_id !== currentUser.id)
            .map((note) => (
              <button
                type="button"
                className="dm-note-item"
                key={note.user_id}
                onClick={() => void openNoteConversation(note)}
                aria-label={"Open " + note.display_name + " note"}
              >
                <span className="dm-note-bubble">{note.body}</span>
                <span className="dm-note-avatar-wrap">
                  <AvatarImage
                    src={avatarFor({
                      id: note.user_id,
                      username: note.username,
                      display_name: note.display_name,
                      bio: "",
                      avatar_url: note.avatar_url,
                      verified: note.verified,
                    })}
                    alt={note.display_name}
                    size={96}
                  />
                </span>
                <small>{note.display_name}</small>
              </button>
            ))}
        </div>

        </details>
        <div className="dm-tabs" role="group" aria-label="Conversation folders">
          <button
            className={tab === "primary" ? "active" : ""}
            aria-pressed={tab === "primary"}
            onClick={() => {
              setTab("primary");
              setActive(null);
            }}
          >
            Primary {primaryUnreadCount > 0 && <span aria-label={primaryUnreadCount + " unread messages"}>{primaryUnreadCount > 99 ? "99+" : primaryUnreadCount}</span>}
          </button>
          <button
            className={tab === "general" ? "active" : ""}
            aria-pressed={tab === "general"}
            onClick={() => {
              setTab("general");
              setActive(null);
            }}
          >
            General {generalUnreadCount > 0 && <span aria-label={generalUnreadCount + " unread messages"}>{generalUnreadCount > 99 ? "99+" : generalUnreadCount}</span>}
          </button>
          <button
            className={tab === "requests" ? "active" : ""}
            aria-pressed={tab === "requests"}
            onClick={() => {
              setTab("requests");
              setActive(null);
            }}
          >
            Requests
            {requests.length > 0 && <span>{requests.length}</span>}
          </button>
        </div>

        <div className="dm-search">
          <Icon name="search" size={17} />
          <input
            ref={inboxSearchRef}
            aria-label="Search conversations"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Escape") setQuery(""); }}
            placeholder={tab === "requests" ? "Search requests" : tab === "general" ? "Search General" : "Search Primary"}
          />
          {query && <button type="button" className="dm-search-clear" aria-label="Clear conversation search" onClick={() => { setQuery(""); inboxSearchRef.current?.focus(); }}><Icon name="close" size={16} /></button>}
        </div>

        <div className="dm-inbox-filters" role="group" aria-label="Filter conversations">
          <button type="button" aria-pressed={!unreadOnly} className={!unreadOnly ? "active" : ""} onClick={() => setUnreadOnly(false)}>All</button>
          <button type="button" aria-pressed={unreadOnly} className={unreadOnly ? "active" : ""} onClick={() => setUnreadOnly(true)}>Unread {unreadConversationCount > 0 && <span>{unreadConversationCount}</span>}</button>
          {query.trim() && <small role="status">{shown.length} {shown.length === 1 ? "result" : "results"}</small>}
        </div>

        {!active && notice && (
          <div className="dm-inline-notice" role="status" aria-live="polite">
            <span>{notice}</span>
            <button onClick={() => setNotice("")} aria-label="Dismiss message">
              <Icon name="close" size={14} />
            </button>
          </div>
        )}

        <div
          className="dm-mobile-conversation-list"
          style={{ display: "none" }}
        >
          {loading ? (
            <MessagesSkeleton />
          ) : loadError ? (
            <div className="dm-empty-state dm-network-error" role="alert">
              <Icon name="messages" size={28} />
              <b>Could not load messages</b>
              <p>{loadError}</p>
              <button
                className="btn small"
                onClick={() => {
                  setLoading(true);
                  setLoadError("");
                  void Promise.all([loadLists(), loadPeople(), loadNotes()])
                    .then(() => setLoading(false))
                    .catch(() => {
                      setLoadError(
                        "Messages could not be loaded. Check your connection and try again."
                      );
                      setLoading(false);
                    });
                }}
              >
                Retry
              </button>
            </div>
          ) : mobileShown.length === 0 ? (
            <div className="dm-empty-state">
              <Icon name="messages" size={28} />
              <b>
                {query.trim() ? "No chats found" : unreadOnly ? "You’re all caught up" : tab === "requests"
                  ? "No message requests"
                  : query.trim()
                    ? "No chats found"
                    : "No chats yet"}
              </b>
              <p>
                {query.trim() ? "Try another name, username or message." : unreadOnly ? "No unread conversations match this view. Turn off the filter to see all chats." : tab === "requests"
                  ? "New requests from real AVENZO users will appear here."
                  : query.trim()
                    ? "Try another username or name."
                    : "Start a conversation with another AVENZO user."}
              </p>
              {tab !== "requests" && !query.trim() && (
                <button
                  className="btn small"
                  onClick={() => setNewMessageOpen(true)}
                >
                  New message
                </button>
              )}
            </div>
          ) : (
            mobileShown.map((item) => (
              <button
                key={"mobile-" + item.conversation_id}
                className={
                  "dm-mobile-conversation " +
                  (item.unread_count ? "unread " : "") +
                  (item.pinned ? "pinned" : "")
                }
                onClick={() => openConversation(item)}
              >
                <span className="dm-mobile-conversation-avatar">
                  <AvatarImage
                    src={avatarFor(profileFromInbox(item))}
                    alt={item.display_name}
                    size={88}
                  />
                </span>
                <span className="dm-mobile-conversation-copy">
                  <span className="dm-mobile-conversation-name">
                    <b>{item.username}</b>
                    {item.pinned && (
                      <span className="dm-mobile-pin" title="Pinned">
                        <Icon name="pin" size={15} />
                      </span>
                    )}
                  </span>
                  <small className="dm-conversation-username">@{item.username}</small>
                  <em>{item.last_message || "New conversation"}</em>
                </span>
                <span className="dm-mobile-conversation-meta">
                  <small>{inboxTime(item.last_message_at)}</small>
                  {item.unread_count > 0 && <i aria-label={item.unread_count + " unread messages"}>{item.unread_count > 99 ? "99+" : item.unread_count}</i>}
                </span>
              </button>
            ))
          )}
        </div>

        <button
          className="dm-mobile-compose-fab"
          style={{ display: "none" }}
          type="button"
          onClick={() => setNewMessageOpen(true)}
          aria-label="New message"
        >
          <Icon name="edit" size={23} />
        </button>

        <div className="dm-conversation-list">
          {loading ? (
            <MessagesSkeleton />
          ) : loadError ? (
            <div className="dm-empty-state dm-network-error" role="alert">
              <Icon name="messages" size={28} />
              <b>Could not load messages</b>
              <p>{loadError}</p>
              <button
                className="btn small"
                onClick={() => {
                  setLoading(true);
                  setLoadError("");
                  void Promise.all([loadLists(), loadPeople(), loadNotes()])
                    .then(() => {
                      setLoadError("");
                      setLoading(false);
                    })
                    .catch(() => {
                      setLoadError(
                        "Messages could not be loaded. Check your connection and try again."
                      );
                      setLoading(false);
                    });
                }}
              >
                Retry
              </button>
            </div>
          ) : shown.length === 0 ? (
            <div className="dm-empty-state">
              <Icon name="messages" size={28} />
              <b>
                {query.trim() ? "No chats found" : unreadOnly ? "You’re all caught up" : tab === "requests"
                  ? "No message requests"
                  : tab === "general"
                    ? "No General chats"
                    : "No messages yet"}
              </b>
              <p>
                {query.trim() ? "Try another name, username or message." : unreadOnly ? "No unread conversations match this view. Turn off the filter to see all chats." : tab === "requests"
                  ? "New requests from real users will appear here."
                  : tab === "general"
                    ? "Move lower-priority conversations here to keep Primary focused."
                    : "Start a conversation with another AVENZO user."}
              </p>
              {(query.trim() || unreadOnly) && <button type="button" className="btn small secondary" onClick={() => { setQuery(""); setUnreadOnly(false); }}>Clear filters</button>}
              {tab === "primary" && !query.trim() && !unreadOnly && (
                <button
                  className="btn small"
                  onClick={() => setNewMessageOpen(true)}
                >
                  Start a conversation
                </button>
              )}
            </div>
          ) : (
            shown.map((item) => (
              <button
                key={item.conversation_id}
                className={
                  "dm-conversation " +
                  (active?.conversation_id === item.conversation_id
                    ? "active "
                    : "") +
                  (item.unread_count ? "unread" : "")
                }
                onClick={() => openConversation(item)}
              >
                <AvatarImage
                  src={avatarFor(profileFromInbox(item))}
                  alt={item.display_name}
                  size={88}
                />
                <span className="dm-conversation-copy">
                  <span>
                    <b>{item.display_name || item.username}</b>
                  </span>
                  <em>{item.last_message || "New conversation"}</em>
                </span>
                <span className="dm-conversation-meta">
                  <small>{formatRelativeTime(item.last_message_at)}</small>
                  {item.unread_count > 0 && (
                    <i aria-label={item.unread_count + " unread messages"}>{item.unread_count > 99 ? "99+" : item.unread_count}</i>
                  )}
                  {item.pinned && (
                    <span className="dm-pinned-mark" title="Pinned">⌃</span>
                  )}
                  {item.muted && <span title="Muted">⌁</span>}
                </span>
              </button>
            ))
          )}
        </div>
      </section>

      <section
        className={
          "dm-chat " +
          (!active ? "dm-mobile-hidden " : "") +
          (active ? "dm-theme-" + (active.theme || "violet") : "")
        }
      >
        {!active || !activeProfile ? (
          <div className="dm-chat-empty">
            <span className="empty-mark"><BrandLogo size={48} /></span>
            <h2>Your messages</h2>
            <p>
              Private conversations with real AVENZO accounts appear here.
            </p>
            <button
              className="btn"
              onClick={() => setNewMessageOpen(true)}
            >
              Start a conversation
            </button>
          </div>
        ) : (
          <>
            <header className="dm-chat-head">
              <div className="dm-mobile-chat-head" style={{ display: "none" }}>
                <button
                  className="dm-mobile-chat-back"
                  type="button"
                  onClick={returnToInbox}
                  aria-label="Back to conversations"
                >
                  <Icon name="back" size={22} />
                </button>

                <button
                  type="button"
                  className="dm-mobile-chat-person"
                  onClick={() =>
                    router.push("/u/" + encodeURIComponent(active.username))
                  }
                  aria-label={"View @" + active.username + " profile"}
                >
                  <span className="dm-mobile-chat-avatar">
                    <AvatarImage
                      src={avatarFor(activeProfile)}
                      alt={activeProfile.display_name}
                      size={84}
                    />
                    {otherAllowsOnline && otherOnline && (
                      <i aria-label="Online" />
                    )}
                  </span>
                  <span className="dm-mobile-chat-copy">
                    <span >
                      <b>{active.username}</b>
                    </span>
                    <small>
                      {typing
                        ? "Typing…"
                        : otherAllowsOnline
                          ? otherOnline
                            ? "Online"
                            : "Offline"
                          : active.display_name}
                    </small>
                  </span>
                </button>

                <button
                  type="button"
                  className="dm-mobile-video-call"
                  onClick={startVideoCall}
                  aria-label="Start video call"
                >
                  <Icon name="video" size={21} />
                </button>
                <button
                  type="button"
                  className="dm-mobile-audio-call"
                  onClick={startAudioCall}
                  aria-label="Start audio call"
                >
                  <Icon name="phone" size={21} />
                </button>
                <button
                  type="button"
                  className="dm-mobile-more"
                  onClick={() => setMoreOpen((value) => !value)}
                  aria-label="Conversation options"
                >
                  <Icon name="more" size={21} />
                </button>
              </div>

              <button
                className="dm-back"
                onClick={() => setActive(null)}
                aria-label="Back to conversations"
              >
                <Icon name="back" size={20} />
              </button>
              <AvatarImage
                src={avatarFor(activeProfile)}
                alt={activeProfile.display_name}
                size={84}
              />
              <Link
                className="dm-head-identity"
                href={"/u/" + encodeURIComponent(active.username)}
              >
                <b>{active.display_name}</b>
                <small>
                  <span >@{active.username}</span>
                  {typing ? (
                    <span className="dm-head-typing"> · Typing…</span>
                  ) : (
                    otherAllowsOnline &&
                    (otherOnline ? " · Online" : " · Offline")
                  )}
                </small>
              </Link>
              <Link
                className="btn secondary small dm-view-profile"
                href={"/u/" + encodeURIComponent(active.username)}
              >
                View Profile
              </Link>
              <button
                type="button"
                className="icon-button dm-call-button"
                onClick={startAudioCall}
                aria-label="Start audio call"
                title="Audio call"
              >
                <Icon name="phone" size={20} />
              </button>
              <button
                type="button"
                className="icon-button dm-video-button"
                onClick={startVideoCall}
                aria-label="Start video call"
                title="Video call"
              >
                <Icon name="video" size={20} />
              </button>
              <button
                className="icon-button dm-head-search-button"
                onClick={() => setSearchOpen((value) => !value)}
                aria-label="Search messages"
              >
                <Icon name="search" size={19} />
              </button>
              <button
                className="icon-button dm-more-button"
                onClick={() => setMoreOpen((value) => !value)}
                aria-label="Conversation options"
              >
                <Icon name="more" size={20} />
              </button>
              <button
                type="button"
                className="icon-button dm-details-toggle"
                onClick={() => setDetailsOverride(!detailsOpen)}
                aria-label={detailsOpen ? "Hide chat details" : "Show chat details"}
                aria-expanded={detailsOpen}
                title={detailsOpen ? "Hide chat details" : "Chat details"}
              >
                <Icon name="info" size={19} />
              </button>

              {moreOpen && (
                <div className="dm-more-menu">
                  <button
                    onClick={() => {
                      setSearchOpen(true);
                      setMoreOpen(false);
                    }}
                  >
                    Search messages
                  </button>
                  <Link
                    href={"/u/" + encodeURIComponent(active.username)}
                    onClick={() => setMoreOpen(false)}
                  >
                    View profile
                  </Link>
                  <button
                    onClick={() => {
                      setThemeOpen((value) => !value);
                      setMoreOpen(false);
                    }}
                  >
                    Chat theme
                  </button>
                  {!active.request_incoming && (
                    <>
                      <button
                        onClick={() => void toggleConversationPinned()}
                      >
                        {active.pinned ? "Unpin chat" : "Pin chat"}
                      </button>
                      <button
                        onClick={() =>
                          void moveConversationFolder(
                            active.inbox_folder === "general"
                              ? "primary"
                              : "general"
                          )
                        }
                      >
                        {active.inbox_folder === "general"
                          ? "Move to Primary"
                          : "Move to General"}
                      </button>
                    </>
                  )}
                  <button onClick={() => void conversationAction("mute")}>
                    {active.muted ? "Unmute" : "Mute"}
                  </button>
                  <button onClick={() => void conversationAction("restrict")}>
                    Restrict
                  </button>
                  <button onClick={() => void conversationAction("report")}>
                    Report
                  </button>
                  <button onClick={() => void conversationAction("block")}>
                    Block
                  </button>
                  <button
                    className="danger"
                    onClick={() => void conversationAction("delete")}
                  >
                    Delete conversation
                  </button>
                </div>
              )}
            </header>

            {themeOpen && (
              <div className="dm-theme-panel" role="dialog" aria-label="Chat theme">
                <div className="dm-theme-panel-head">
                  <b>Chat theme</b>
                  <button
                    type="button"
                    onClick={() => setThemeOpen(false)}
                    aria-label="Close chat theme"
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>
                <div className="dm-theme-grid">
                  {CHAT_THEMES.map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      className={
                        "dm-theme-choice dm-theme-choice-" +
                        theme.id +
                        (active.theme === theme.id ? " active" : "")
                      }
                      onClick={() => void changeConversationTheme(theme.id)}
                    >
                      <span />
                      <b>{theme.label}</b>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {pinnedMessages.length > 0 && (
              <button
                type="button"
                className="dm-pinned-message-strip"
                onClick={() =>
                  document
                    .getElementById(
                      "message-" + pinnedMessages[0].message_id
                    )
                    ?.scrollIntoView({
                      behavior: "smooth",
                      block: "center",
                    })
                }
              >
                <span>PINNED</span>
                <b>
                  {pinnedMessages[0].body ||
                    (pinnedMessages[0].message_type === "audio"
                      ? "Voice message"
                      : pinnedMessages[0].message_type === "image"
                        ? "Photo"
                        : pinnedMessages[0].message_type === "video"
                          ? "Video"
                          : "Shared message")}
                </b>
                <small>{pinnedMessages.length}/3</small>
              </button>
            )}

            <div className={"dm-chat-tools " + (searchOpen ? "open" : "")}>
              <label>
                <Icon name="search" size={15} />
                <input
                  ref={messageSearchRef}
                  value={messageQuery}
                  onChange={(event) =>
                    setMessageQuery(event.target.value)
                  }
                  placeholder="Search in conversation"
                  aria-label="Search in conversation"
                />
              </label>
            </div>

            {active.request_incoming && (
              <div className="dm-request-banner">
                <div>
                  <b>Message request from @{active.username}</b>
                  <span>
                    Accept to move this conversation into your inbox.
                  </span>
                </div>
                <div>
                  <button className="btn small" onClick={() => void acceptRequest()}>
                    Accept
                  </button>
                  <button
                    className="btn secondary small"
                    onClick={() => void deleteRequest()}
                  >
                    Delete
                  </button>
                  <button
                    className="btn secondary small"
                    onClick={() => void conversationAction("block")}
                  >
                    Block
                  </button>
                  <button
                    className="btn secondary small"
                    onClick={() => void conversationAction("report")}
                  >
                    Report
                  </button>
                </div>
              </div>
            )}

            {pendingShare && !active.request_incoming && (
              <div className="dm-share-banner">
                <span>
                  Ready to share{" "}
                  {sharePostId
                    ? "a post"
                    : shareReelId
                      ? "a reel"
                      : "a profile"}{" "}
                  with @{active.username}.
                </span>
                <button className="btn small" onClick={() => void sendShare()}>
                  Share
                </button>
              </div>
            )}

            <div
              className="dm-message-area"
              ref={bodyRef}
              onScroll={handleMessageScroll}
            >
              {chatLoading ? (
                <div className="dm-chat-load-state" aria-live="polite">
                  <span className="dm-chat-loader" />
                  <b>Loading conversation…</b>
                </div>
              ) : chatError ? (
                <div className="dm-chat-load-state dm-network-error" role="alert">
                  <Icon name="messages" size={28} />
                  <b>Conversation unavailable</b>
                  <span>{chatError}</span>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => void loadConversation(active)}
                  >
                    Retry
                  </button>
                </div>
              ) : filteredMessages.length === 0 ? (
                <div className="conversation-start">
                  <AvatarImage
                    src={avatarFor(activeProfile)}
                    alt={activeProfile.display_name}
                    size={96}
                  />
                  <b>{active.display_name}</b>
                  <span >@{active.username}</span>
                  <p>
                    {active.request_incoming
                      ? "Review this message request."
                      : "No messages in this conversation yet."}
                  </p>
                </div>
              ) : (
                filteredMessages.map((message) => {
                  const own = message.sender_id === currentUser.id;
                  const nextDate = dateLabel(message.created_at);
                  const showDate = nextDate !== previousDate;
                  previousDate = nextDate;
                  const myReaction = message.reactions.find(
                    (reaction) => reaction.user_id === currentUser.id
                  );

                  return (
                    <div key={message.id}>
                      {showDate && (
                        <div className="dm-date-separator">
                          <span>{nextDate}</span>
                        </div>
                      )}
                      {message.id === unreadAnchorId && (
                        <div className="dm-unread-divider" role="separator">
                          <span>New messages</span>
                        </div>
                      )}
                      <div
                        id={"message-" + message.id}
                        className={"dm-message-row " + (own ? "me" : "them")}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          openMessageActions(message);
                        }}
                        onPointerDown={(event) =>
                          startMessageHold(message, event.clientX, event.clientY)
                        }
                        onPointerMove={(event) =>
                          moveMessageHold(event.clientX, event.clientY)
                        }
                        onPointerUp={clearMessageHold}
                        onPointerCancel={clearMessageHold}
                        onPointerLeave={clearMessageHold}
                      >
                        {!own && (
                          <span className="dm-message-avatar" aria-hidden="true">
                            <AvatarImage
                              src={avatarFor(activeProfile)}
                              alt=""
                              size={56}
                            />
                          </span>
                        )}
                        <div className="dm-message-stack">
                          {message.reply_to && (
                            <button
                              className="dm-reply-preview"
                              onClick={() =>
                                document
                                  .getElementById(
                                    "message-" + message.reply_to_id
                                  )
                                  ?.scrollIntoView({
                                    behavior: "smooth",
                                    block: "center",
                                  })
                              }
                            >
                              <b>
                                {message.reply_to.sender_id === currentUser.id
                                  ? "You"
                                  : active.display_name}
                              </b>
                              <span>
                                {message.reply_to.body ||
                                  "Shared content"}
                              </span>
                            </button>
                          )}

                          {message.deleted_for_everyone_at ? (
                            <div className="dm-bubble deleted">
                              Message deleted
                            </div>
                          ) : (
                            <>
                              {message.body && (
                                <div className="dm-bubble">
                                  {message.body}
                                  {message.edited_at && (
                                    <small className="dm-edited">
                                      edited
                                    </small>
                                  )}
                                </div>
                              )}

                              {message.attachments.map((attachment) => {
                                const url = supabase.storage
                                  .from("media")
                                  .getPublicUrl(attachment.storage_path)
                                  .data.publicUrl;

                                if (attachment.kind === "image") {
                                  return (
                                    <button
                                      className="dm-image-attachment"
                                      key={attachment.id}
                                      onClick={() => setViewer(url)}
                                    >
                                      <UserMediaImage
                                        src={url}
                                        alt={attachment.file_name || "Image"}
                                        className="dm-message-image"
                                        loading="lazy"
                                      />
                                    </button>
                                  );
                                }

                                if (attachment.kind === "video") {
                                  return (
                                    <video
                                      key={attachment.id}
                                      src={url}
                                      controls
                                      playsInline
                                      className="dm-video-attachment"
                                    />
                                  );
                                }

                                if (attachment.kind === "audio") {
                                  return (
                                    <audio
                                      key={attachment.id}
                                      src={url}
                                      controls
                                      preload="metadata"
                                      className="dm-audio-attachment"
                                    />
                                  );
                                }

                                return (
                                  <a
                                    key={attachment.id}
                                    className="dm-file-attachment"
                                    href={url}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    📎 {attachment.file_name || "File"}
                                  </a>
                                );
                              })}

                              {message.shared_post_id && (
                                <div className="dm-shared-card">
                                  <div className="dm-shared-copy">
                                    <b>
                                      {message.shared_post?.creator_username
                                        ? "@" + message.shared_post.creator_username
                                        : "Account unavailable"}
                                    </b>
                                    <span>
                                      {message.shared_post?.caption ||
                                        "Shared an AVENZO post"}
                                    </span>
                                  </div>

                                  {message.shared_post?.media_path &&
                                    (message.shared_post.media_type === "video" ? (
                                      <video
                                        src={
                                          supabase.storage
                                            .from("media")
                                            .getPublicUrl(
                                              message.shared_post.media_path
                                            ).data.publicUrl
                                        }
                                        muted
                                        controls
                                        playsInline
                                        preload="metadata"
                                        className="dm-shared-media"
                                      />
                                    ) : (
                                      <UserMediaImage
                                        src={
                                          supabase.storage
                                            .from("media")
                                            .getPublicUrl(
                                              message.shared_post.media_path
                                            ).data.publicUrl
                                        }
                                        alt={
                                          message.shared_post.caption ||
                                          "Shared AVENZO post"
                                        }
                                        className="dm-shared-media"
                                        loading="lazy"
                                      />
                                    ))}

                                  <Link
                                    href={"/p/" + message.shared_post_id}
                                    className="btn secondary small"
                                  >
                                    Open Post
                                  </Link>
                                </div>
                              )}

                              {message.shared_reel_id && (
                                <div className="dm-shared-card">
                                  <div className="dm-shared-copy">
                                    <b>
                                      {message.shared_reel?.creator_username
                                        ? "@" + message.shared_reel.creator_username
                                        : "Account unavailable"}
                                    </b>
                                    <span>
                                      {message.shared_reel?.caption ||
                                        "Shared an AVENZO reel"}
                                    </span>
                                  </div>

                                  {message.shared_reel?.media_path && (
                                    <video
                                      src={
                                        supabase.storage
                                          .from("media")
                                          .getPublicUrl(
                                            message.shared_reel.media_path
                                          ).data.publicUrl
                                      }
                                      muted
                                      controls
                                      playsInline
                                      preload="metadata"
                                      className="dm-shared-media"
                                    />
                                  )}

                                  <Link
                                    href={"/r/" + message.shared_reel_id}
                                    className="btn secondary small"
                                  >
                                    Open Reel
                                  </Link>
                                </div>
                              )}

                              {message.shared_profile_id && (
                                <div className="dm-shared-card dm-shared-profile">
                                  {message.shared_profile && (
                                    <AvatarImage
                                      src={avatarFor({
                                        id: message.shared_profile.id,
                                        username: message.shared_profile.username,
                                        display_name:
                                          message.shared_profile.display_name,
                                        bio: "",
                                        avatar_url:
                                          message.shared_profile.avatar_url,
                                      })}
                                      alt={message.shared_profile.display_name}
                                      size={84}
                                    />
                                  )}
                                  <div className="dm-shared-copy">
                                    <b>
                                      {message.shared_profile?.display_name ||
                                        "Shared profile"}
                                    </b>
                                    <span>
                                      {message.shared_profile?.username
                                        ? "@" + message.shared_profile.username
                                        : "Profile unavailable"}
                                    </span>
                                  </div>
                                  {message.shared_profile && (
                                    <Link
                                      href={
                                        "/u/" +
                                        encodeURIComponent(
                                          message.shared_profile.username
                                        )
                                      }
                                      className="btn secondary small"
                                    >
                                      Open Profile
                                    </Link>
                                  )}
                                </div>
                              )}
                            </>
                          )}

                          {message.reactions.length > 0 && (
                            <div className="dm-reactions">
                              {reactionGroups(message.reactions).map(
                                ([emoji, count]) => (
                                  <button
                                    key={emoji}
                                    className={
                                      myReaction?.emoji === emoji
                                        ? "mine"
                                        : ""
                                    }
                                    onClick={() =>
                                      void react(message, emoji)
                                    }
                                  >
                                    {emoji} {count}
                                  </button>
                                )
                              )}
                            </div>
                          )}

                          <div className="dm-message-meta">
                            <span>{messageTime(message.created_at)}</span>
                            {own && (
                              <span>{receipt(message, true)}</span>
                            )}
                          </div>

                          {!message.deleted_for_everyone_at && (
                            <button
                              type="button"
                              className="dm-message-menu-trigger"
                              onClick={() => openMessageActions(message)}
                              aria-label="Message options"
                              title="Message options"
                            >
                              •••
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {showJumpToLatest && (
              <button
                type="button"
                className="dm-jump-latest"
                onClick={() => {
                  stickToBottomRef.current = true;
                  setShowJumpToLatest(false);
                  scrollToLatest("smooth");
                }}
                aria-label="Jump to latest message"
              >
                <Icon name="chevronDown" size={16} />
                <span>Latest</span>
              </button>
            )}

            {typing && !active.request_incoming && (
              <div className="dm-live-typing" aria-live="polite">
                <AvatarImage
                  src={avatarFor(activeProfile)}
                  alt=""
                  size={40}
                />
                <span className="dm-typing-bubble">
                  <i />
                  <i />
                  <i />
                </span>
                <small>{active.display_name} is typing</small>
              </div>
            )}

            {notice && (
              <div className="dm-inline-notice dm-chat-notice" role="status" aria-live="polite">
                <span>{notice}</span>
                <button onClick={() => setNotice("")} aria-label="Dismiss message">
                  <Icon name="close" size={14} />
                </button>
              </div>
            )}

            {!active.request_incoming && !online && (
              <div className="dm-offline-banner" role="status">
                <span />
                You’re offline. Drafts stay saved on this device until you reconnect.
              </div>
            )}

            {!active.request_incoming && (
              <form
                className="dm-composer"
                onSubmit={send}
                aria-busy={sending}
              >
                {scheduledMessages.length > 0 && (
                  <button
                    type="button"
                    className="dm-scheduled-strip"
                    onClick={() => {
                      setScheduleAt(defaultScheduleValue());
                      setScheduleOpen(true);
                    }}
                  >
                    <Icon name="clock" size={15} />
                    <span>
                      {scheduledMessages.filter((item) => item.status === "pending").length} scheduled
                    </span>
                    <small>
                      {scheduledMessages[0]
                        ? new Date(
                            scheduledMessages[0].scheduled_for
                          ).toLocaleString()
                        : ""}
                    </small>
                  </button>
                )}
                {replyTo && (
                  <div className="dm-composer-reply">
                    <div>
                      <b>Replying to</b>
                      <span>
                        {replyTo.body ||
                          replyTo.message_type.replace("_", " ")}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                    >
                      ×
                    </button>
                  </div>
                )}

                {recording && (
                  <div className="dm-recording-status" role="status">
                    <span className="dm-recording-dot" />
                    <b>{recordingTime(recordingSeconds)}</b>
                    <span>Recording voice message</span>
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(false)}
                    >
                      Cancel
                    </button>
                  </div>
                )}

                <div className="dm-compose-row">
                  <button
                    type="button"
                    className="dm-compose-icon dm-camera-button dm-simple-plus"
                    onClick={() => fileRef.current?.click()}
                    aria-label="Add photo, video or file"
                  >
                    <Icon name="plus" size={20} />
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    hidden
                    accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime,audio/webm,audio/mpeg,audio/mp4,application/pdf,text/plain"
                    onChange={(event) => void attach(event)}
                  />
                  <textarea
                    ref={composerRef}
                    value={text}
                    rows={1}
                    onChange={(event) => updateTyping(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        void send();
                      }
                    }}
                    placeholder={recording ? "Recording…" : "Message…"}
                    aria-label="Message"
                    maxLength={5000}
                    disabled={recording || !online}
                  />
                  <button
                    type="button"
                    className="dm-compose-icon dm-emoji-button"
                    onClick={() => setText((value) => value + " ❤️")}
                    aria-label="Add emoji"
                  >
                    <Icon name="smile" size={19} />
                  </button>
                  <button
                    type="button"
                    className="dm-compose-icon dm-attach-button"
                    onClick={() => fileRef.current?.click()}
                    aria-label="Attach file"
                  >
                    <Icon name="paperclip" size={19} />
                  </button>
                  {text.trim() ? (
                    <>
                      <button
                        type="button"
                        className="dm-compose-icon dm-schedule-button"
                        onClick={openSchedule}
                        disabled={sending || recording || !online}
                        aria-label="Schedule message"
                        title="Schedule message"
                      >
                        <Icon name="clock" size={18} />
                      </button>
                      <button
                        className="send-button dm-send-button"
                      disabled={sending || recording || !online}
                      aria-label={sending ? "Sending message" : "Send message"}
                      title={sending ? "Sending…" : "Send"}
                    >
                      <Icon name="send" size={19} />
                    </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={
                        "dm-compose-icon dm-voice-button" +
                        (recording ? " recording" : "")
                      }
                      disabled={sending || !online}
                      onClick={() =>
                        recording
                          ? stopVoiceRecording(true)
                          : void startVoiceRecording()
                      }
                      aria-label={
                        recording
                          ? "Stop and send voice message"
                          : "Record voice message"
                      }
                      title={
                        recording
                          ? "Tap to send voice message"
                          : "Record voice message"
                      }
                    >
                      <Icon name="mic" size={19} />
                    </button>
                  )}
                </div>
                <div className="dm-composer-meta" aria-live="polite">
                  <span>
                    {text.trim()
                      ? "Draft saved automatically"
                      : sending
                        ? "Sending…"
                        : online
                          ? "Connected"
                          : "Waiting for connection"}
                  </span>
                  {text.length >= 4500 && <b>{5000 - text.length} left</b>}
                </div>
              </form>
            )}
          </>
        )}
      </section>

      {active && activeProfile && detailsOpen && (
        <>
          <button
            type="button"
            className="dm-details-scrim"
            onClick={() => setDetailsOverride(false)}
            aria-label="Close chat details"
          />
          <aside className="dm-details" aria-label="Chat details">
            <header className="dm-details-head">
              <h2>Chat details</h2>
              <button
                type="button"
                onClick={() => setDetailsOverride(false)}
                aria-label="Close chat details"
              >
                <Icon name="close" size={18} />
              </button>
            </header>

            <div className="dm-details-profile">
              <Link href={"/u/" + encodeURIComponent(active.username)} aria-label={"View @" + active.username + " profile"}>
                <AvatarImage
                  src={avatarFor(activeProfile)}
                  alt={activeProfile.display_name}
                  size={120}
                />
                {otherAllowsOnline && otherOnline && <i aria-label="Online" />}
              </Link>
              <b>{active.display_name || active.username}</b>
              <span>@{active.username}</span>
              <small>{typing ? "Typing…" : otherAllowsOnline && otherOnline ? "Online now" : "AVENZO member"}</small>
              <Link className="dm-details-profile-link" href={"/u/" + encodeURIComponent(active.username)}>
                View profile
              </Link>
            </div>

            <div className="dm-details-actions" aria-label="Conversation actions">
              <button
                type="button"
                onClick={() => {
                  setDetailsOverride(false);
                  setSearchOpen(true);
                  window.setTimeout(() => messageSearchRef.current?.focus(), 0);
                }}
                aria-label="Search messages"
              >
                <Icon name="search" size={18} /><span>Search</span>
              </button>
              <button type="button" onClick={startAudioCall} aria-label="Start audio call">
                <Icon name="phone" size={18} /><span>Call</span>
              </button>
              <button type="button" onClick={startVideoCall} aria-label="Start video call">
                <Icon name="video" size={18} /><span>Video</span>
              </button>
              <button
                type="button"
                className={active.muted ? "muted" : ""}
                onClick={() => void conversationAction("mute")}
                aria-label={active.muted ? "Unmute conversation" : "Mute conversation"}
              >
                <Icon name="mute" size={18} /><span>{active.muted ? "Unmute" : "Mute"}</span>
              </button>
            </div>

            <div className="dm-details-sections">
              <section className="dm-details-section">
                <h3><span>Shared media</span><small>{sharedMedia.length}</small></h3>
                {sharedMedia.length ? (
                  <div className="dm-details-media-grid">
                    {sharedMedia.slice(0, 9).map((item) => (
                      <button type="button" key={item.key} onClick={() => setViewer(item.src)} aria-label={"Open " + item.label}>
                        {item.kind === "video" ? (
                          <video src={item.src} muted playsInline preload="metadata" />
                        ) : (
                          <UserMediaImage src={item.src} alt={item.label} loading="lazy" />
                        )}
                        {item.kind === "video" && <i><Icon name="play" size={14} /></i>}
                      </button>
                    ))}
                  </div>
                ) : <p className="dm-details-empty">Photos and videos shared in this chat will appear here.</p>}
              </section>

              <section className="dm-details-section">
                <h3><span>Shared files</span><small>{sharedFiles.length}</small></h3>
                {sharedFiles.length ? (
                  <div className="dm-details-file-list">
                    {sharedFiles.slice(0, 6).map((item) => (
                      <a href={item.url} target="_blank" rel="noreferrer" key={item.id}>
                        <i><Icon name="paperclip" size={16} /></i>
                        <span><b>{item.file_name || "Shared file"}</b><small>{fileSizeLabel(item.size_bytes)}</small></span>
                      </a>
                    ))}
                  </div>
                ) : <p className="dm-details-empty">Files shared in this chat will appear here.</p>}
              </section>

              <section className="dm-details-section">
                <h3><span>Shared links</span><small>{sharedLinks.length}</small></h3>
                {sharedLinks.length ? (
                  <div className="dm-details-link-list">
                    {sharedLinks.slice(0, 6).map((url) => (
                      <a href={url} target="_blank" rel="noreferrer" key={url}>
                        <i><Icon name="link" size={16} /></i>
                        <span><b>{new URL(url).hostname}</b><small>{url}</small></span>
                      </a>
                    ))}
                  </div>
                ) : <p className="dm-details-empty">Links shared in this chat will appear here.</p>}
              </section>
            </div>
          </aside>
        </>
      )}

      {scheduleOpen && active && (
        <div
          className="modal dm-schedule-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Schedule message"
          onClick={() => setScheduleOpen(false)}
        >
          <div
            className="dm-schedule-sheet"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="dm-schedule-head">
              <div>
                <small>SEND LATER</small>
                <h3>Scheduled messages</h3>
              </div>
              <button
                type="button"
                onClick={() => setScheduleOpen(false)}
                aria-label="Close scheduled messages"
              >
                <Icon name="close" size={17} />
              </button>
            </div>

            {text.trim() && (
              <div className="dm-schedule-create">
                <div className="dm-schedule-preview">
                  <b>Message</b>
                  <p>{text.trim()}</p>
                </div>

                <label>
                  Send at
                  <input
                    type="datetime-local"
                    value={scheduleAt}
                    min={defaultScheduleValue()}
                    onChange={(event) => setScheduleAt(event.target.value)}
                  />
                </label>

                <button
                  type="button"
                  className="btn"
                  disabled={sending || !scheduleAt}
                  onClick={() => void scheduleCurrentMessage()}
                >
                  {sending ? "Scheduling…" : "Schedule"}
                </button>
              </div>
            )}

            <div className="dm-schedule-list">
              {scheduledMessages.length === 0 ? (
                <p>No scheduled messages in this conversation.</p>
              ) : (
                scheduledMessages.map((item) => (
                  <article key={item.id}>
                    <div>
                      <b>{item.body}</b>
                      <small>
                        {item.status === "failed"
                          ? "Failed · " + (item.last_error || "Delivery error")
                          : "Sends " +
                            new Date(item.scheduled_for).toLocaleString()}
                      </small>
                    </div>
                    {item.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => void cancelScheduled(item)}
                      >
                        Cancel
                      </button>
                    )}
                  </article>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {noteOpen && (
        <div
          className="modal dm-note-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Your Note"
          onClick={() => setNoteOpen(false)}
        >
          <div
            className="dm-note-sheet"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="dm-note-sheet-head">
              <div>
                <small>NOTE</small>
                <h3>{ownNote ? "Edit your Note" : "Share a Note"}</h3>
              </div>
              <button
                type="button"
                onClick={() => setNoteOpen(false)}
                aria-label="Close Note editor"
              >
                <Icon name="close" size={17} />
              </button>
            </div>

            <textarea
              value={noteBody}
              maxLength={80}
              rows={3}
              onChange={(event) => setNoteBody(event.target.value)}
              placeholder="Share a thought…"
              autoFocus
            />

            <div className="dm-note-sheet-meta">
              <span>{noteBody.length}/80</span>
              <label>
                Share with
                <select
                  value={noteAudience}
                  onChange={(event) =>
                    setNoteAudience(
                      event.target.value as MessageNote["audience"]
                    )
                  }
                >
                  <option value="followers">Followers</option>
                  <option value="close_friends">Close Friends</option>
                  <option value="everyone">Everyone</option>
                </select>
              </label>
            </div>

            <div className="dm-note-sheet-actions">
              {ownNote && (
                <button
                  type="button"
                  className="danger"
                  onClick={() => void removeNote()}
                >
                  Delete
                </button>
              )}
              <button
                type="button"
                className="primary"
                onClick={() => void saveNote()}
              >
                Share
              </button>
            </div>
          </div>
        </div>
      )}

      {actionMessage && (
        <div
          className="modal dm-message-action-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Message actions"
          onClick={() => setActionMessage(null)}
        >
          <div
            className="dm-message-action-sheet"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="dm-action-grabber" />
            <div className="dm-action-reactions" aria-label="React to message">
              {REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    const message = actionMessage;
                    setActionMessage(null);
                    void react(message, emoji);
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>

            <div className="dm-action-list">
              <button
                type="button"
                onClick={() => {
                  setReplyTo(actionMessage);
                  setActionMessage(null);
                }}
              >
                Reply
              </button>

              <button
                type="button"
                onClick={() => {
                  const message = actionMessage;
                  setActionMessage(null);
                  void toggleMessagePinned(message);
                }}
              >
                {pinnedMessages.some(
                  (item) => item.message_id === actionMessage.id
                )
                  ? "Unpin message"
                  : "Pin message"}
              </button>

              {actionMessage.body && (
                <button
                  type="button"
                  onClick={() => {
                    const message = actionMessage;
                    setActionMessage(null);
                    void messageAction("copy", message);
                  }}
                >
                  Copy
                </button>
              )}

              {actionMessage.sender_id === currentUser.id &&
                actionMessage.message_type === "text" && (
                  <button
                    type="button"
                    onClick={() => {
                      const message = actionMessage;
                      setActionMessage(null);
                      void messageAction("edit", message);
                    }}
                  >
                    Edit
                  </button>
                )}

              <button
                type="button"
                onClick={() => {
                  const message = actionMessage;
                  setActionMessage(null);
                  void messageAction("delete_me", message);
                }}
              >
                Delete for me
              </button>

              {actionMessage.sender_id === currentUser.id ? (
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    const message = actionMessage;
                    setActionMessage(null);
                    void messageAction("delete_everyone", message);
                  }}
                >
                  Delete for everyone
                </button>
              ) : (
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    const message = actionMessage;
                    setActionMessage(null);
                    void messageAction("report", message);
                  }}
                >
                  Report
                </button>
              )}
            </div>

            <button
              type="button"
              className="dm-action-cancel"
              onClick={() => setActionMessage(null)}
              aria-label="Close message actions"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {newMessageOpen && (
        <div className="modal" role="dialog" aria-modal="true">
          <div className="modal-box dm-new-message-modal">
            <div className="modal-header">
              <div>
                <div className="eyebrow">NEW MESSAGE</div>
                <h2>Start a conversation</h2>
              </div>
              <button
                className="icon-button"
                onClick={() => {
                  setNewMessageOpen(false);
                  setQuery("");
                }}
                aria-label="Close"
              >
                <Icon name="close" />
              </button>
            </div>

            <label className="dm-search">
              <Icon name="search" size={17} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search username or name"
                autoFocus
              />
            </label>

            <div className="dm-user-results">
              {people.map((person) => (
                <button
                  key={person.id}
                  onClick={() => void startConversation(person)}
                >
                  <AvatarImage
                    src={avatarFor(person)}
                    alt={person.display_name}
                    size={80}
                  />
                  <span>
                    <b>{person.display_name}</b>
                    <small >@{person.username}</small>
                  </span>
                </button>
              ))}
              {people.length === 0 && (
                <p>No registered users match this search.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {viewer && (
        <div
          className="modal dm-media-viewer"
          role="dialog"
          aria-modal="true"
          onClick={() => setViewer("")}
        >
          <button
            className="icon-button"
            onClick={() => setViewer("")}
            aria-label="Close image"
          >
            <Icon name="close" />
          </button>
          <UserMediaImage
            src={viewer}
            alt="Message attachment"
            className="dm-viewer-image"
            loading="eager"
          />
        </div>
      )}

    </div>
  );
}
