"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { addComment, deleteComment } from "@/app/actions/posts";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { Sheet } from "@/app/components/Sheet";
import { keepValues } from "@/lib/forms";
import { displayName } from "@/lib/people";
import type { Note } from "@/types/database";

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
            <p className="whitespace-pre-line break-words">{note.body}</p>
            {note.canDelete ? (
              <form action={deleteComment.bind(null, note.id)}>
                <button
                  type="submit"
                  className="min-h-7 text-[12.5px] text-muted hover:text-alert hover:underline"
                >
                  Delete
                </button>
              </form>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function NoteForm({ postId }: { postId: string }) {
  const [state, action, pending] = useActionState(addComment, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.saved) form.current?.reset();
  }, [state]);
  return (
    <form ref={form} action={action} onSubmit={keepValues(action)}>
      <input type="hidden" name="postId" value={postId} />
      <div className="flex items-center gap-2">
        <input
          name="body"
          aria-label="Add a note"
          placeholder="Add a note"
          maxLength={1000}
          required
          autoComplete="off"
          className="bare h-11 min-w-0 flex-1 lg:h-12"
        />
        <button type="submit" disabled={pending} className="h-11 px-3 font-medium hover:underline lg:px-1.5">
          Send
        </button>
      </div>
      {state.error ? (
        <p role="alert" className="pb-2 text-alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

/** The note count on a card. Opens every note in a sheet. */
export function NotesButton({
  postId,
  notes,
  words = false,
}: {
  postId: string;
  notes: Note[];
  words?: boolean;
}) {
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
          <NoteForm postId={postId} />
        </div>
      </Sheet>
    </>
  );
}
