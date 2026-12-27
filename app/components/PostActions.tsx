"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { setBlocked } from "@/app/actions/people";
import { deletePost, reportPost, setLike, vote } from "@/app/actions/posts";
import { Icon } from "@/app/components/Icon";
import { Sheet } from "@/app/components/Sheet";
import type { Poll } from "@/types/database";

/** "I saw this and liked it." The tab dips forward and comes back up filled. */
export function NodButton({
  postId,
  liked,
  likes,
  words = false,
}: {
  postId: string;
  liked: boolean;
  likes: number;
  words?: boolean;
}) {
  const [state, setState] = useOptimistic({ liked, likes });
  const [dipped, setDipped] = useState(false);
  const [, start] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={state.liked}
      aria-label={`Nod, ${state.likes} so far`}
      onClick={() => {
        setDipped(true);
        setTimeout(() => setDipped(false), 190);
        start(async () => {
          const next = !state.liked;
          setState({ liked: next, likes: state.likes + (next ? 1 : -1) });
          await setLike(postId, next);
        });
      }}
      className="flex h-11 shrink-0 items-center gap-[5px] px-[7px] tabular-nums hover:bg-wash"
    >
      <span
        className="origin-[50%_85%] transition-transform duration-[180ms] ease-out"
        style={{ transform: `perspective(50px) rotateX(${dipped ? -58 : 0}deg)` }}
      >
        <Icon name="nod" filled={state.liked} />
      </span>
      {words ? `${state.likes} ${state.likes === 1 ? "nod" : "nods"}` : state.likes || ""}
    </button>
  );
}

/** A question with choices. Each vote is a hand. */
export function Hands({ postId, poll }: { postId: string; poll: Poll }) {
  const [mine, setMine] = useOptimistic(poll.myVote);
  const [, start] = useTransition();
  const [error, setError] = useState<string>();
  const counts = poll.options.map(
    (option) =>
      option.votes - (option.id === poll.myVote ? 1 : 0) + (option.id === mine ? 1 : 0),
  );
  const total = counts.reduce((sum, count) => sum + count, 0);
  return (
    <div>
      <ul>
        {poll.options.map((option, i) => {
          const on = option.id === mine;
          return (
            <li key={option.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => {
                  if (on) return;
                  start(async () => {
                    setMine(option.id);
                    setError((await vote(postId, option.id)).error);
                  });
                }}
                className={`flex min-h-11 w-full flex-col justify-center gap-1.5 py-1.5 text-left lg:min-h-12 ${on ? "font-medium" : ""}`}
              >
                <span className="flex justify-between gap-3 leading-tight">
                  <span className="min-w-0 break-words">{option.label}</span>
                  <span className="tabular-nums">{counts[i]}</span>
                </span>
                <span className="h-[5px] bg-track">
                  <span
                    className={`block h-[5px] transition-all duration-[420ms] ease-drawer ${on ? "bg-tab" : "bg-bar"}`}
                    style={{ width: `${total ? (counts[i] / total) * 100 : 0}%` }}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {error ? <p className="text-alert">{error}</p> : null}
    </div>
  );
}

export function PostMenu({
  postId,
  authorId,
  authorName,
  isMine,
}: {
  postId: string;
  authorId: string;
  authorName: string;
  isMine: boolean;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [confirm, setConfirm] = useState<"delete" | "block" | null>(null);
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();
  const row = "flex min-h-12 w-full items-center border-b border-line px-3 text-left last:border-0 hover:bg-wash";

  return (
    <>
      <button
        type="button"
        aria-label="Card options"
        onClick={() => sheet.current?.showModal()}
        className="grid h-11 w-9 shrink-0 place-items-center hover:bg-wash"
      >
        <Icon name="more" className="size-5" />
      </button>
      <Sheet
        label="This card"
        sheet={sheet}
        onClose={() => {
          setConfirm(null);
          setMessage(undefined);
        }}
      >
        {message ? (
          <p role="status" className="px-3 py-5">
            {message}
          </p>
        ) : confirm ? (
          <div className="px-3 py-5">
            <p className="mb-4">
              {confirm === "delete"
                ? "Delete this card for good? This can't be undone."
                : `Block ${authorName}? You'll stop being friends and won't see each other.`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pending}
                className="btn bg-alert text-paper"
                onClick={() =>
                  start(async () => {
                    const result =
                      confirm === "delete" ? await deletePost(postId) : await setBlocked(authorId, true);
                    if (result?.error) setMessage(result.error);
                    else {
                      sheet.current?.close();
                      if (confirm === "block") router.push("/");
                    }
                  })
                }
              >
                {confirm === "delete" ? "Delete" : "Block"}
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setConfirm(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : isMine ? (
          <>
            <Link href={`/post/${postId}/edit`} className={row}>
              Edit card, or change who sees it
            </Link>
            <button type="button" className={`${row} text-alert`} onClick={() => setConfirm("delete")}>
              Delete card
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={row}
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const result = await reportPost(postId);
                  setMessage(result.error ?? "Reported. Thanks for telling us.");
                })
              }
            >
              Report card
            </button>
            <button type="button" className={`${row} text-alert`} onClick={() => setConfirm("block")}>
              Block {authorName}
            </button>
          </>
        )}
      </Sheet>
    </>
  );
}
