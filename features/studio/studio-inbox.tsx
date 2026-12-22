"use client";

import Link from "next/link";
import {
  ArrowLeft, ArrowUp, ArrowUpRight, Layers, ChevronDown, CircleAlert, Inbox, LoaderCircle, LockKeyhole, MessageCircle,
  RefreshCw, Search, SquarePen, UserRound, X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Avatar, studioGet, studioSend, useRefresh } from "./studio-parts";
import AvenzoRibbon from "./avenzo-ribbon";
import { sharedPostPath } from "./contract";
import type { Card, Message, Snapshot } from "./contract";
import "../../app/avenzo-studio-inbox.css";

const inboxUrl = "/home?view=messages";
const messageUrl = (id: string) => inboxUrl + "&person=" + encodeURIComponent(id);
const profileUrl = (id: string) => "/home?view=profile&person=" + encodeURIComponent(id);
const name = (person: Card) => person.display_name || person.username;
const dateKey = (stamp: string) => new Date(stamp).toDateString();
const dayLabel = (stamp: string) => new Date(stamp).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const clock = (stamp: string) => new Date(stamp).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const previewTime = (stamp: string) => dateKey(stamp) === new Date().toDateString()
  ? clock(stamp) : new Date(stamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
type InboxPage = Pick<Snapshot, "messages" | "cards" | "nextBefore" | "nextBeforeId">;
type Cursor = { nextBefore?: string | null; nextBeforeId?: string | null };
const makeQuery = (person?: string, cursor?: Cursor) => {
  const q = new URLSearchParams({ view: "messages" });
  if (person) q.set("person", person);
  if (cursor?.nextBefore) q.set("before", cursor.nextBefore);
  if (cursor?.nextBefore && cursor.nextBeforeId) q.set("beforeId", cursor.nextBeforeId);
  return q.toString();
};
function distinctMessages(messages: Message[]) {
  return [...new Map(messages.map(message => [message.id, message])).values()];
}
function InboxState({ icon: Icon = MessageCircle, title, children, busy = false, alert = false }:
  { icon?: typeof Inbox; title: string; children?: ReactNode; busy?: boolean; alert?: boolean }) {
  return <div className="st-im-state" role={busy ? "status" : alert ? "alert" : undefined}>
    <span className="st-im-state-icon"><Icon size={23} className={busy ? "st-im-spin" : undefined} aria-hidden="true"/></span>
    <strong>{title}</strong>{children}
  </div>;
}

export default function StudioInbox({ data, error, person, onChanged }:
  { data?: Snapshot; error?: string; person?: string; onChanged: () => void }) {
  const [filter, setFilter] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [history, setHistory] = useState<InboxPage[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const cursor = history.length ? history.at(-1) : data;
  const cards = new Map([...(data?.cards ?? []), ...history.flatMap(page => page.cards ?? [])].map(card => [card.id, card]));
  const seen = new Set<string>();
  const items = [...(data?.messages ?? []), ...history.flatMap(page => page.messages ?? [])].flatMap(message => {
    const partner = message.sender_id === data?.viewer.id ? message.recipient_id : message.sender_id;
    const card = cards.get(partner);
    if (!card || seen.has(partner)) return [];
    seen.add(partner);
    return [{ card, message }];
  });
  const term = filter.trim().replace(/^@/, "").toLowerCase();
  const results = items.filter(({ card }) => !term || name(card).toLowerCase().includes(term) || card.username.toLowerCase().includes(term));
  async function more() {
    if (!cursor?.nextBefore || loadingMore) return;
    setLoadingMore(true);
    setHistoryError("");
    try {
      const page = await studioGet(makeQuery(undefined, cursor));
      setHistory(old => [...old, page]);
    } catch (e) {
      setHistoryError((e as Error).message);
    } finally {
      setLoadingMore(false);
    }
  }
  return <section className="st-im" data-thread={person ? "true" : "false"} aria-label="Messages workspace">
    <section className="st-im-list" aria-label="Inbox">
      <header className="st-im-list-head">
        <div><div className="st-im-kicker"><LockKeyhole size={12} aria-hidden="true"/> AVENZO DIRECT</div><h1>Messages</h1></div>
        <button className="st-im-icon st-im-new" type="button" onClick={() => setNewOpen(true)} aria-label="New message" title="New message"><SquarePen size={18}/></button>
      </header>
      <div className="st-im-find">
        <Search size={16} aria-hidden="true"/>
        <input type="search" aria-label="Search loaded conversations" placeholder="Search conversations" value={filter} maxLength={64} onChange={e => setFilter(e.target.value)}/>
      </div>
      <div className="st-im-list-label"><h2>Inbox</h2><button type="button" className="st-im-icon st-im-reload-list" aria-label="Refresh inbox" title="Refresh inbox" onClick={onChanged}><RefreshCw size={15}/></button></div>
      <div className="st-im-rows">
        {results.map(({ card, message }) =>
          <Link className="st-im-row" aria-current={person === card.id ? "page" : undefined} key={card.id} href={messageUrl(card.id)}>
            <Avatar person={card}/>
            <span className="st-im-row-text"><strong>{name(card)}</strong><small>{message.sender_id === data?.viewer.id ? "You: " : ""}{sharedPostPath(message.body) ? "Shared a post" : message.body}</small></span>
            <time dateTime={message.created_at} suppressHydrationWarning>{previewTime(message.created_at)}</time>
          </Link>
        )}
        {error ? <InboxState icon={CircleAlert} alert title="Couldn't load your inbox"><p>{error}</p><button className="st-im-plain" onClick={onChanged}>Try again</button></InboxState>
          : !data ? <InboxState icon={LoaderCircle} busy title="Loading your inbox"/>
          : !results.length ? <InboxState icon={term ? Search : Inbox} title={term ? "No matching conversations" : "Your inbox is empty"}>
            <p>{term ? "Try a different name or search for someone new." : "Start a conversation with someone on AVENZO."}</p>
            <button className="st-im-plain" onClick={() => setNewOpen(true)}>{term ? "Find people" : "New message"}</button>
          </InboxState> : null}
        {cursor?.nextBefore && <button type="button" className="st-im-plain st-im-more" disabled={loadingMore} onClick={more}>{loadingMore ? "Loading…" : "Show older conversations"}<ChevronDown size={14}/></button>}
        {historyError && <p role="alert" className="st-im-error">{historyError}</p>}
      </div>
    </section>
    {person ? <Thread key={person} person={person} onChanged={onChanged}/> :
      <section className="st-im-thread st-im-welcome" aria-label="Conversation">
        <AvenzoRibbon/>
        <InboxState icon={MessageCircle} title="Your conversations">
          <p>Choose a chat or start a new one.</p>
          <button type="button" className="st-im-action" onClick={() => setNewOpen(true)}><SquarePen size={16}/> New message</button>
        </InboxState>
      </section>}
    {newOpen && <FindRecipient viewer={data?.viewer.id} close={() => setNewOpen(false)}/>}
  </section>;
}

function Thread({ person, onChanged }: { person: string; onChanged: () => void }) {
  const [latest, setLatest] = useState<Snapshot>();
  const [older, setOlder] = useState<Message[]>([]);
  const [olderCursor, setOlderCursor] = useState<Cursor>();
  const loadedEarlier = useRef(false);
  const [problem, setProblem] = useState("");
  const [sendProblem, setSendProblem] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [paging, setPaging] = useState(false);
  const [revision, refresh] = useRefresh();
  const timeline = useRef<HTMLDivElement>(null);
  const scroll = useRef<{ mode: "bottom" | "preserve"; height?: number } | null>({ mode: "bottom" });
  const other = latest?.cards?.find(card => card.id === person && card.id !== latest.viewer.id);
  const archiveCursor = olderCursor ?? latest;
  const messages = distinctMessages([...older, ...(latest?.messages ?? [])]);
  const sharedDialog=useRef<HTMLDialogElement>(null);
  const sharedItems=messages.flatMap(message=>{
    const path=sharedPostPath(message.body);
    return path?[{path,message}]:[];
  }).reverse();
  const finalId = messages.at(-1)?.id;

  useEffect(() => {
    const controller = new AbortController();
    studioGet(makeQuery(person), controller.signal).then(page => {
      if (controller.signal.aborted) return;
      const box = timeline.current;
      if (!box || box.scrollHeight - box.scrollTop - box.clientHeight < 96) scroll.current = { mode: "bottom" };
      const keepEarlier = loadedEarlier.current;
      setLatest(previous => {
        if (!keepEarlier || !page.nextBefore || !previous?.messages?.length || !page.messages?.length) return page;
        const firstId = page.messages[0].id;
        const join = previous.messages.findIndex(message => message.id === firstId);
        if (join < 1) return page;
        return { ...page, messages: [...previous.messages.slice(0, join), ...page.messages] };
      });
      setProblem("");
    }).catch((e: Error) => {
      if (!controller.signal.aborted) setProblem(e.message);
    });
    return () => controller.abort();
  }, [person, revision]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine) { refresh(); onChanged(); }
    }, 20000);
    return () => window.clearInterval(timer);
  }, [onChanged, refresh]);

  useLayoutEffect(() => {
    const box = timeline.current;
    if (!box || !scroll.current) return;
    if (scroll.current.mode === "preserve") box.scrollTop += box.scrollHeight - (scroll.current.height ?? box.scrollHeight);
    else box.scrollTop = box.scrollHeight;
    scroll.current = null;
  }, [messages.length, finalId]);

  async function previous() {
    if (!archiveCursor?.nextBefore || paging) return;
    setPaging(true);
    setProblem("");
    try {
      const page = await studioGet(makeQuery(person, archiveCursor));
      scroll.current = { mode: "preserve", height: timeline.current?.scrollHeight };
      setOlder(old => distinctMessages([...(page.messages ?? []), ...old]));
      loadedEarlier.current = true;
      setOlderCursor({ nextBefore: page.nextBefore, nextBeforeId: page.nextBeforeId });
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setPaging(false);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim() || sending || !other) return;
    setSending(true);
    setSendProblem("");
    try {
      await studioSend({ action: "message", person, body: draft });
      setDraft("");
      scroll.current = { mode: "bottom" };
      refresh();
      onChanged();
    } catch (e) {
      setSendProblem((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  return <section className="st-im-thread" aria-label={other ? "Conversation with " + name(other) : "Conversation"}>
    <header className="st-im-thread-head">
      <Link className="st-im-icon st-im-back" href={inboxUrl} aria-label="Back to inbox"><ArrowLeft size={19}/></Link>
      {other ? <Link className="st-im-peer" href={profileUrl(other.id)}><Avatar person={other}/><span><strong>{name(other)}</strong><small>@{other.username}</small></span></Link> : <strong>Conversation</strong>}
      <div className="st-im-thread-tools">
        {other&&<button className="st-im-icon" type="button" aria-haspopup="dialog" aria-label="Shared posts" title="Shared posts" onClick={()=>sharedDialog.current?.showModal()}><Layers size={19}/></button>}
        <button type="button" className="st-im-icon" aria-label="Refresh conversation" title="Refresh conversation" onClick={() => { refresh(); onChanged(); }}><RefreshCw size={16}/></button>
        {other && <Link className="st-im-icon st-im-profile" href={profileUrl(other.id)} aria-label="View profile" title="View profile"><UserRound size={18}/></Link>}
      </div>
    </header>
    <AvenzoRibbon seed={person}/>
    <dialog className="az-shared st-im-dialog" ref={sharedDialog} aria-label="Shared posts">
      <header><h2>Shared posts</h2><button type="button" className="st-im-icon" aria-label="Close shared posts" onClick={()=>sharedDialog.current?.close()}><X size={19}/></button></header>
      <p className="st-im-dialog-note">{sharedItems.length?"From the messages loaded in this chat.":"No posts in the messages loaded so far."}</p>
      {sharedItems.map(({path,message})=><Link key={message.id} href={path} onClick={()=>sharedDialog.current?.close()}>
        <Layers size={20}/><span>{message.sender_id===latest?.viewer.id?"You":other?name(other):"Member"} shared a post<small>{dayLabel(message.created_at)} · {clock(message.created_at)}</small></span><ArrowUpRight size={18}/>
      </Link>)}
    </dialog>
    {!latest ? <div className="st-im-thread-body">
      {problem ? <InboxState icon={CircleAlert} alert title="Couldn't open this conversation"><p>{problem}</p><button className="st-im-plain" onClick={refresh}>Try again</button></InboxState>
        : <InboxState busy icon={LoaderCircle} title="Opening conversation"/>}
    </div> : !other ? <div className="st-im-thread-body"><InboxState icon={CircleAlert} title="Conversation unavailable"><p>This profile may no longer be accessible.</p><Link href={inboxUrl} className="st-im-plain">Back to messages</Link></InboxState></div> : <>
      <div className="st-im-timeline" ref={timeline} tabIndex={0} aria-label="Conversation history">
        {archiveCursor?.nextBefore && <button type="button" className="st-im-plain st-im-more" disabled={paging} onClick={previous}>{paging ? "Loading…" : "Load earlier messages"}</button>}
        {!messages.length ? <InboxState title="Say hello"><p>Send the first message to {name(other)}.</p></InboxState> :
          <ol className="st-im-log" aria-label="Messages">
            {messages.map((message, index) => {
              const shared = sharedPostPath(message.body);
              const self = message.sender_id === latest.viewer.id;
              const prev = messages[index - 1];
              const next = messages[index + 1];
              const newDay = !prev || dateKey(prev.created_at) !== dateKey(message.created_at);
              const sameRun = next && next.sender_id === message.sender_id && dateKey(next.created_at) === dateKey(message.created_at)
                && Date.parse(next.created_at) - Date.parse(message.created_at) < 5 * 60000;
              return <li key={message.id} className={self ? "st-im-mine" : "st-im-theirs"}>
                {newDay && <div className="st-im-day"><time dateTime={message.created_at}>{dayLabel(message.created_at)}</time></div>}
                <div className="st-im-packet">
                  {!self && <div className="st-im-peer-slot">{!sameRun && <Avatar person={other} compact/>}</div>}
                  <div className="st-im-message">
                    <span className="st-im-sr">{self ? "You" : name(other)}: </span><p>{shared ? <Link className="st-shared-link" href={shared}><Layers size={17} aria-hidden="true"/> Shared post <ArrowUpRight size={16} aria-hidden="true"/></Link> : message.body}</p>
                    {!sameRun && <time dateTime={message.created_at}>{clock(message.created_at)}</time>}
                  </div>
                </div>
              </li>;
            })}
          </ol>}
      </div>
      {problem && <p role="alert" className="st-im-error">{problem}</p>}
      {sendProblem && <p role="alert" className="st-im-error">{sendProblem} Your draft is still here.</p>}
      <form onSubmit={send} className="st-im-form">
        <textarea value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }} aria-label="Write a message" placeholder="Write a message…" maxLength={2000} rows={1} disabled={sending}/>
        <button type="submit" className="st-im-action st-im-send" aria-label="Send message" disabled={sending || !draft.trim()}>{sending ? <LoaderCircle size={19} className="st-im-spin"/> : <ArrowUp size={21}/>}</button>
      </form>
    </>}
  </section>;
}

export function FindRecipient({ viewer, close, post }: { viewer?: string; close: () => void; post?: string }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Card|null>(null);
  const [problem, setProblem] = useState("");
  async function sendTo(person: Card) {
    if (!post || busy || sent) return;
    setBusy(true);
    setProblem("");
    try {
      await studioSend({ action:"share", person:person.id, post });
      setSent(person);
    } catch (error) {
      setProblem((error as Error).message);
    } finally { setBusy(false); }
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState<{ key: string; people?: Card[]; error?: string }>({ key: "" });
  const query = term.trim().replace(/^@/, "");
  useEffect(() => {
    dialog.current?.showModal();
    field.current?.focus();
  }, []);
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ view: "discover", q: query });
      studioGet(params.toString(), controller.signal)
        .then(page => { if (!controller.signal.aborted) setSearch({ key: query, people: (page.people ?? []).filter(user => user.id !== (viewer ?? page.viewer.id)) }); })
        .catch((e: Error) => { if (!controller.signal.aborted) setSearch({ key: query, error: e.message }); });
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, viewer]);
  const visible = query && query === search.key ? search : undefined;
  return <dialog className="st-im-dialog" ref={dialog} aria-labelledby="st-im-recipient-title" onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <header><h2 id="st-im-recipient-title">{post?"Send in chat":"New message"}</h2><button type="button" disabled={busy} className="st-im-icon" aria-label="Close new message" onClick={close}><X size={20}/></button></header>
    {sent ? <div className="st-share-sent">
      <strong role="status">Sent to @{sent.username}</strong>
      <Link className="st-button st-primary" href={messageUrl(sent.id)} onClick={close}>Open chat</Link>
    </div> : <>
    {post && <p className="st-share-note">Only people with access can open this post.</p>}
    {problem && <p className="st-im-error" role="alert">{problem}</p>}
    <label className="st-im-find"><Search size={16} aria-hidden="true"/>
      <input value={term} disabled={busy} onChange={e => {setTerm(e.target.value);setProblem("");}} type="search" aria-label="Find a person" placeholder="Enter a name or @username" ref={field} maxLength={64}/>
    </label>
    <div className="st-im-rows">
      {!query ? <p className="st-im-dialog-note">Search to find someone on AVENZO.</p>
        : !visible ? <InboxState icon={LoaderCircle} busy title="Searching…"/>
        : visible.error ? <InboxState icon={CircleAlert} alert title="Search unavailable"><p>{visible.error}</p></InboxState>
        : visible.people?.length ? visible.people.map(person => {
            const label = <><Avatar person={person} compact/><span className="st-im-row-text"><strong>{name(person)}</strong><small>@{person.username}</small></span></>;
            return post
              ? <button type="button" className="st-im-row st-share-row" key={person.id} disabled={busy} onClick={()=>sendTo(person)}>{label}<span>Send</span></button>
              : <Link className="st-im-row" key={person.id} href={messageUrl(person.id)} onClick={close}>{label}</Link>;
          })
        : <InboxState icon={Search} title="No people found"><p>Try a different name or username.</p></InboxState>}
    </div>
    </>}
  </dialog>;
}
