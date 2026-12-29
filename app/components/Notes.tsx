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
import { errorText, uploadPhotos } from "@/lib/photos";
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
      className={`-ml-1 flex min-h-9 items-center gap-1 pr-1 tabular-nums hover:text-ink ${liked ? "text-ink" : ""}`}
    >
      {/* Keyed, so it dips again on every like. */}
      <span key={String(liked)} className={liked ? "like-in" : ""}>
        <ReactionIcon kind="love" muted={!liked} className="size-5" />
      </span>
      {count || "Like"}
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
        <div className="flex gap-4 text-[13px] text-muted">
          <LikeNote note={note} open={likes} />
          {onReply && !post.repliesOff && post.canWrite ? (
            <button type="button" className="min-h-9 hover:text-ink hover:underline" onClick={() => onReply(note)}>
              Reply
            </button>
          ) : null}
          {note.canDelete ? (
            <form action={deleteNote.bind(null, note.id)}>
              <button type="submit" className="min-h-9 hover:text-alert hover:underline">
                Delete
              </button>
            </form>
          ) : null}
          {note.isMine ? null : <ReportButton kind="note" id={note.id} />}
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
          <button type="button" aria-label="Don't reply to this" onClick={onDone} className="grid size-9 place-items-center hover:bg-wash">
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
            className="absolute right-0 top-0 grid size-8 place-items-center bg-paper hover:bg-wash"
          >
            <Icon name="close" className="size-4" />
          </button>
        </div>
      ) : null}
      <div className="flex items-center gap-1">
        <PhotoButton
          onChoose={(chosen) => {
            drop();
            setPhoto(chosen);
          }}
          onError={setError}
        />
        <input
          ref={box}
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label={replyTo ? "Write a reply" : "Add a note"}
          placeholder={photo ? "Say something about it" : replyTo ? "Write a reply" : "Add a note"}
          maxLength={1000}
          autoComplete="off"
          enterKeyHint="send"
          className="bare h-11 min-w-0 flex-1 lg:h-12"
        />
        <button type="submit" disabled={pending} className="h-11 px-3 font-medium hover:underline">
          {pending ? "Sending…" : "Send"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="pb-2 text-alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

/** Every note with its replies under it, and the box to add one. */
export function NotesPanel({ post, className = "" }: { post: FeedPost; className?: string }) {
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
                    <ul className="ml-[15px] mt-1 flex flex-col gap-2 border-l border-line pl-6">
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
          <p className="text-muted">No notes yet.</p>
        )}
      </div>
      <div className="border-t border-line pb-2 pl-3 pr-1.5 pt-1.5">
        <NoteForm post={post} replyTo={replyTo} onDone={() => setReplyTo(null)} />
      </div>
    </>
  );
}

/** The newest two notes, in a line each. Larger screens only: phones have the count. */
export function LatestNotes({ post }: { post: FeedPost }) {
  const latest = post.notes.slice(-2);
  if (!latest.length) return null;
  return (
    <ul className="mx-3 mb-1.5 hidden flex-col gap-1 border-t border-line pt-2.5 md:flex">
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
        onClick={() => sheet.current?.showModal()}
        className="flex h-11 shrink-0 items-center gap-[5px] px-[7px] tabular-nums hover:bg-wash"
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
