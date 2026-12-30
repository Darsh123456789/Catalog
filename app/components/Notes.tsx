"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { addNote, deleteNote, likeNote } from "@/app/actions/posts";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { PhotoButton, type Chosen } from "@/app/components/PhotoField";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { ReactionIcon } from "@/app/components/ReactionIcon";
import { ReportButton } from "@/app/components/Report";
import { Sheet } from "@/app/components/Sheet";
import { buzz } from "@/lib/haptics";
import { displayName } from "@/lib/people";
import { errorText, prepareGif, preparePhoto, uploadPhotos } from "@/lib/photos";
import { useKept } from "@/lib/useKept";
import type { FeedPost, Note } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

const nameOf = (note: Note) => (note.author ? displayName(note.author) : "Someone");

function LikeNote({ note, open }: { note: Note; open: boolean }) {
  const [liked, setLiked] = useKept(note.liked);
  const [, start] = useTransition();
  const count = note.likes - (note.liked ? 1 : 0) + (liked ? 1 : 0);
  if (!open && !count) return null;
  return (
    <button
      type="button"
      aria-pressed={liked}
      disabled={!open}
      aria-label={`${liked ? "Unlike" : "Like"} ${nameOf(note)}'s note, ${count} so far`}
      onClick={() => {
        const next = !liked;
        buzz();
        setLiked(next);
        start(async () => {
          if ((await likeNote(note.id, next)).error) setLiked(!next);
        });
      }}
      title={liked ? "Unlike" : "Like"}
      className={`-ml-2 flex h-8 min-w-8 pointer-coarse:h-11 pointer-coarse:min-w-11 items-center justify-center gap-1 px-1.5 tabular-nums hover:text-ink ${liked ? "text-ink" : ""}`}
    >
      {/* Keyed, so it dips again on every like. */}
      <span key={String(liked)} className={liked ? "like-in" : ""}>
        <ReactionIcon kind="love" muted={!liked} className="size-[17px]" />
      </span>
      {count || null}
    </button>
  );
}

function NoteItem({ note, post, onReply }: { note: Note; post: FeedPost; onReply?: (note: Note) => void }) {
  const likes = !post.noteLikesOff && (post.canWrite || post.isMine || !post.notesOff);
  return (
    <div className="flex gap-2.5">
      <Avatar person={note.author ?? { full_name: null, username: "?", avatar_url: null }} />
      <div className="min-w-0 flex-1">
        <p>
          {note.author ? (
            <Link href={`/u/${note.author.username}`} className="font-medium hover:underline">
              {nameOf(note)}
            </Link>
          ) : (
            <span className="font-medium">Someone</span>
          )}{" "}
          <span className="text-[12.5px] text-muted lg:text-[13.5px]">
            <PostTimestamp iso={note.createdAt} />
          </span>
        </p>
        {note.body ? <p className="read whitespace-pre-line break-words">{note.body}</p> : null}
        {note.photo ? (
          <a href={note.photo.url} target="_blank" rel="noreferrer" className="mt-1.5 block w-fit">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={note.photo.url}
              width={note.photo.width ?? undefined}
              height={note.photo.height ?? undefined}
              alt={`Photo from ${nameOf(note)}`}
              loading="lazy"
              className="h-auto max-h-64 w-auto max-w-full bg-wash"
            />
          </a>
        ) : null}
        <div className="flex text-[12.5px] pointer-coarse:-my-1 text-muted">
          <LikeNote note={note} open={likes} />
          {onReply && !post.repliesOff && post.canWrite ? (
            <button type="button" aria-label={`Reply to ${nameOf(note)}`} title="Reply" className="grid size-8 pointer-coarse:size-11 place-items-center hover:text-ink" onClick={() => onReply(note)}>
              <Icon name="reply" className="size-[15px]" />
            </button>
          ) : null}
          {note.canDelete ? (
            <form action={deleteNote.bind(null, note.id)}>
              <button type="submit" aria-label="Delete this note" title="Delete" className="grid size-8 pointer-coarse:size-11 place-items-center hover:text-alert">
                <Icon name="trash" className="size-[15px]" />
              </button>
            </form>
          ) : null}
          {note.isMine ? null : <ReportButton kind="note" id={note.id} small />}
        </div>
      </div>
    </div>
  );
}

function NoteForm({
  post,
  replyTo,
  onDone,
}: {
  post: FeedPost;
  replyTo: Note | null;
  onDone: () => void;
}) {
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<Chosen | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (replyTo) box.current?.focus();
  }, [replyTo]);
  if (!post.canWrite) {
    return (
      <p className="py-3 text-muted">
        {post.isMine ? "Notes are off. Turn them back on from the dots on this card." : "Notes aren't open on this card."}
      </p>
    );
  }

  async function add(file: File | undefined) {
    if (!file) return;
    setError(undefined);
    try {
      const ready = file.type === "image/gif" ? await prepareGif(file) : await preparePhoto(file);
      drop();
      setPhoto({ ...ready, preview: URL.createObjectURL(ready.blob) });
      box.current?.focus();
    } catch (caught) {
      setError((caught as Error).message);
    }
  }
  function drop() {
    if (photo) URL.revokeObjectURL(photo.preview);
    setPhoto(null);
  }
  function send(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() && !photo) return;
    buzz("sent");
    // Replies sit one level deep, so answering a reply answers the note it's under.
    const parent = replyTo ? (replyTo.parentId ?? replyTo.id) : null;
    start(async () => {
      try {
        const { error: failed } = photo
          ? await uploadPhotos(createClient(), post.viewer, [photo], async ([saved]) => {
              const result = await addNote(post.id, text, saved, parent);
              if (result.error) throw new Error(result.error);
              return result;
            })
          : await addNote(post.id, text, null, parent);
        if (failed) return setError(failed);
        setText("");
        drop();
        setError(undefined);
        onDone();
      } catch (caught) {
        setError(errorText(caught, "Your note didn't save. Try again."));
      }
    });
  }

  return (
    <form onSubmit={send}>
      {replyTo ? (
        <p className="flex items-center gap-2 pt-1 text-muted">
          <Icon name="reply" className="size-4" />
          <span className="min-w-0 flex-1 truncate">Replying to {nameOf(replyTo)}</span>
          <button type="button" aria-label="Don't reply to this" onClick={onDone} className="grid size-11 place-items-center hover:bg-wash">
            <Icon name="close" className="size-4" />
          </button>
        </p>
      ) : null}
      {photo ? (
        <div className="relative mt-2 w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.preview} alt="The photo you're adding" className="h-24 w-auto" />
          <button
            type="button"
            aria-label="Remove photo"
            onClick={drop}
            className="absolute right-0 top-0 grid size-11 place-items-center bg-paper hover:bg-wash"
          >
            <Icon name="close" className="size-4" />
          </button>
        </div>
      ) : null}
      <div className="flex items-center border border-edge bg-paper pl-3 focus-within:border-ink">
        <input
          ref={box}
          data-talk=""
          value={text}
          onChange={(event) => setText(event.target.value)}
          onPaste={(event) => {
            const picture = [...event.clipboardData.files].find((file) => file.type.startsWith("image/"));
            if (!picture) return;
            event.preventDefault();
            void add(picture);
          }}
          aria-label={replyTo ? "Write a reply" : "Add a note"}
          placeholder={photo ? "Say something about it" : replyTo ? "Write a reply" : "Talk here…"}
          maxLength={1000}
          autoComplete="off"
          enterKeyHint="send"
          className="bare h-11 min-w-0 flex-1"
        />
        <PhotoButton
          onChoose={(chosen) => {
            drop();
            setPhoto(chosen);
          }}
          onError={setError}
        />
        <label title="Add a GIF" className="grid h-11 w-10 shrink-0 cursor-pointer place-items-center hover:bg-wash focus-within:outline-2 focus-within:outline-ink">
          <span className="sr-only">Add a GIF</span>
          <span aria-hidden="true" className="border border-current px-[3px] text-[10.5px] font-medium leading-[15px]">
            GIF
          </span>
          <input
            type="file"
            accept="image/gif"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void add(file);
            }}
          />
        </label>
        <button
          type="submit"
          aria-label={pending ? "Sending" : "Send"}
          disabled={pending || (!text.trim() && !photo)}
          className="grid size-11 shrink-0 place-items-center bg-tab text-on-tab transition-colors hover:bg-tab-deep disabled:bg-transparent disabled:text-muted"
        >
          <Icon name="send" className={`size-5 ${pending ? "animate-pulse" : ""}`} />
        </button>
      </div>
      {error ? (
        <p role="alert" className="pt-1.5 text-alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

/** Every note with its replies under it, and the box to add one. */
export function NotesPanel({ post, className = "", quiet = false }: { post: FeedPost; className?: string; quiet?: boolean }) {
  const [replyTo, setReplyTo] = useState<Note | null>(null);
  const ids = new Set(post.notes.map((note) => note.id));
  // If a note is gone or can't be shown to you, its replies stand on their own.
  const top = post.notes.filter((note) => !note.parentId || !ids.has(note.parentId));
  return (
    <>
      <div className={`px-3 py-3 ${className}`}>
        {top.length ? (
          <ul className="flex flex-col gap-3">
            {top.map((note) => {
              const replies = post.notes.filter((reply) => reply.parentId === note.id);
              return (
                <li key={note.id}>
                  <NoteItem note={note} post={post} onReply={setReplyTo} />
                  {replies.length ? (
                    <ul className="ml-[15px] mt-1 flex flex-col gap-2 border-l border-line pl-4">
                      {replies.map((reply) => (
                        <li key={reply.id}>
                          <NoteItem note={reply} post={post} onReply={setReplyTo} />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted">{quiet && post.canWrite ? "Nobody has said anything yet. Go first." : "No notes yet."}</p>
        )}
      </div>
      <div className="px-3 pb-3 pt-1">
        <NoteForm post={post} replyTo={replyTo} onDone={() => setReplyTo(null)} />
      </div>
    </>
  );
}

/** The newest two notes, in a line each. Larger screens only: phones have the count. */
export function LatestNotes({ post, beside = false }: { post: FeedPost; beside?: boolean }) {
  const latest = post.notes.slice(-2);
  if (!latest.length) return null;
  return (
    <ul className={`mx-3 mb-1.5 hidden flex-col gap-1 border-t border-line pt-2.5 md:flex ${beside ? "xl:!hidden" : ""}`}>
      {latest.map((note) => (
        <li key={note.id} className="truncate">
          <span className="font-medium">{nameOf(note)}</span> {note.body || "Added a photo"}
        </li>
      ))}
    </ul>
  );
}

/** The note count on a card. Opens every note in a sheet. */
export function NotesButton({ post }: { post: FeedPost }) {
  const { notes } = post;
  const sheet = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        aria-label={`Notes, ${notes.length} so far`}
        onClick={(event) => {
          // On a laptop the notes are already open beside the card.
          const talk = event.currentTarget.closest("li")?.querySelector<HTMLElement>("[data-beside] [data-talk]");
          if (talk?.checkVisibility()) talk.focus();
          else sheet.current?.showModal();
        }}
        className="flex h-11 min-w-11 shrink-0 justify-center items-center gap-[5px] px-[7px] tabular-nums hover:bg-wash"
      >
        <Icon name="note" className="size-[22px]" />
        {notes.length || ""}
      </button>
      <Sheet label="Notes" sheet={sheet}>
        <NotesPanel post={post} className="min-h-52 overflow-y-auto" />
      </Sheet>
    </>
  );
}

const KEY = "catalog-notes";
const [NARROWEST, WIDEST] = [240, 900];

/** Every card shares one width, kept on this device. CSS stops it at the edge of the screen. */
function setWidth(width: number | null) {
  const root = document.documentElement;
  if (width === null) root.style.removeProperty("--notes");
  else root.style.setProperty("--notes", `${Math.round(Math.min(WIDEST, Math.max(NARROWEST, width)))}px`);
}
function keepWidth(width: number | null) {
  try {
    if (width === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(Math.round(width)));
  } catch {}
}

/** The notes in the space next to a card. Drag the outer edge to widen them, double-click it to undo that. */
export function NotesBeside({ post }: { post: FeedPost }) {
  const box = useRef<HTMLElement>(null);
  const grab = useRef<{ x: number; width: number } | null>(null);
  const width = () => box.current?.getBoundingClientRect().width ?? 0;
  const nudge = (by: number) => {
    setWidth(width() + by);
    keepWidth(width());
  };
  return (
    <section ref={box} data-beside="" aria-label={`Notes on ${displayName(post.author)}'s card`} className="notes-beside -ml-px border border-line">
      <NotesPanel post={post} quiet className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]" />
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Width of the notes"
        aria-valuemin={NARROWEST}
        aria-valuemax={WIDEST}
        aria-valuenow={320}
        title="Drag to resize. Double-click to reset."
        tabIndex={0}
        className="notes-edge"
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          grab.current = { x: event.clientX, width: width() };
        }}
        onPointerMove={(event) => {
          if (grab.current) setWidth(grab.current.width + event.clientX - grab.current.x);
        }}
        onPointerUp={() => {
          if (grab.current) keepWidth(width());
          grab.current = null;
        }}
        onPointerCancel={() => (grab.current = null)}
        onDoubleClick={() => {
          setWidth(null);
          keepWidth(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") nudge(24);
          else if (event.key === "ArrowLeft") nudge(-24);
          else if (event.key === "Home") {
            setWidth(null);
            keepWidth(null);
          } else return;
          event.preventDefault();
        }}
      />
    </section>
  );
}
