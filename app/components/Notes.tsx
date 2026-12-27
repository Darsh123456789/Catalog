"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { addNote, deleteNote } from "@/app/actions/posts";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { PhotoButton, type Chosen } from "@/app/components/PhotoField";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { ReportButton } from "@/app/components/Report";
import { Sheet } from "@/app/components/Sheet";
import { buzz } from "@/lib/haptics";
import { displayName } from "@/lib/people";
import { errorText, uploadPhotos } from "@/lib/photos";
import type { FeedPost, Note } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

const plural = (n: number) => `${n} ${n === 1 ? "note" : "notes"}`;

export function NoteList({ notes }: { notes: Note[] }) {
  return (
    <ul className="flex flex-col gap-3.5 lg:gap-4">
      {notes.map((note) => (
        <li key={note.id} className="flex gap-2.5">
          <Avatar person={note.author ?? { full_name: null, username: "?", avatar_url: null }} />
          <div className="min-w-0 flex-1">
            <p>
              {note.author ? (
                <Link href={`/u/${note.author.username}`} className="font-medium hover:underline">
                  {displayName(note.author)}
                </Link>
              ) : (
                <span className="font-medium">Someone</span>
              )}{" "}
              <span className="text-[12.5px] text-muted lg:text-[13.5px]">
                <PostTimestamp iso={note.createdAt} />
              </span>
            </p>
            {note.body ? <p className="whitespace-pre-line break-words">{note.body}</p> : null}
            {note.photo ? (
              <a href={note.photo.url} target="_blank" rel="noreferrer" className="mt-1.5 block w-fit">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={note.photo.url}
                  width={note.photo.width ?? undefined}
                  height={note.photo.height ?? undefined}
                  alt={`Photo from ${note.author ? displayName(note.author) : "someone"}`}
                  loading="lazy"
                  className="h-auto max-h-64 w-auto max-w-full bg-wash"
                />
              </a>
            ) : null}
            <div className="flex gap-3 text-[12.5px] text-muted">
              {note.canDelete ? (
                <form action={deleteNote.bind(null, note.id)}>
                  <button type="submit" className="min-h-7 hover:text-alert hover:underline">
                    Delete
                  </button>
                </form>
              ) : null}
              {note.isMine ? null : <ReportButton kind="note" id={note.id} />}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function NoteForm({ post }: { post: FeedPost }) {
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<Chosen | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  if (post.notesOff) return <p className="py-3 text-muted">Notes are turned off for this card.</p>;

  function drop() {
    if (photo) URL.revokeObjectURL(photo.preview);
    setPhoto(null);
  }
  function send(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() && !photo) return;
    buzz("sent");
    start(async () => {
      try {
        const { error: failed } = photo
          ? await uploadPhotos(createClient(), post.viewer, [photo], async ([saved]) => {
              const result = await addNote(post.id, text, saved);
              if (result.error) throw new Error(result.error);
              return result;
            })
          : await addNote(post.id, text, null);
        if (failed) return setError(failed);
        setText("");
        drop();
        setError(undefined);
      } catch (caught) {
        setError(errorText(caught, "Your note didn't save. Try again."));
      }
    });
  }

  return (
    <form onSubmit={send}>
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
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label="Add a note"
          placeholder={photo ? "Say something about it" : "Add a note"}
          maxLength={1000}
          autoComplete="off"
          enterKeyHint="send"
          className="bare h-11 min-w-0 flex-1 lg:h-12"
        />
        <button type="submit" disabled={pending} className="h-11 px-3 font-medium hover:underline lg:px-1.5">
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

/** The note count on a card. Opens every note in a sheet. */
export function NotesButton({
  post,
  words = false,
}: {
  post: FeedPost;
  words?: boolean;
}) {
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
        {words ? plural(notes.length) : notes.length || ""}
      </button>
      <Sheet label="Notes" sheet={sheet}>
        <div className="min-h-52 overflow-y-auto px-3 py-2.5">
          {notes.length ? <NoteList notes={notes} /> : <p className="text-muted">No notes yet.</p>}
        </div>
        <div className="border-t border-line pb-2 pl-3 pr-1.5 pt-1.5">
          <NoteForm post={post} />
        </div>
      </Sheet>
    </>
  );
}
