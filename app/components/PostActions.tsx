"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { setBlocked } from "@/app/actions/people";
import { deletePost, reportPost, setLike, vote } from "@/app/actions/posts";
import { Icon } from "@/app/components/Icon";
import type { Poll as PollData } from "@/types/database";

export function LikeButton({
  postId,
  liked,
  likes,
}: {
  postId: string;
  liked: boolean;
  likes: number;
}) {
  const [state, setState] = useOptimistic({ liked, likes });
  const [, start] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={state.liked}
      aria-label={`Like, ${state.likes} so far`}
      onClick={() =>
        start(async () => {
          const next = !state.liked;
          setState({ liked: next, likes: state.likes + (next ? 1 : -1) });
          await setLike(postId, next);
        })
      }
      className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-semibold tabular-nums hover:bg-wash"
    >
      <Icon name="heart" filled={state.liked} className={`size-6 ${state.liked ? "text-alert" : ""}`} />
      {state.likes || ""}
    </button>
  );
}

export function Poll({ postId, poll }: { postId: string; poll: PollData }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const total = poll.options.reduce((sum, option) => sum + option.votes, 0);
  return (
    <div className="px-4 pt-3 md:px-0">
      <ul className="flex flex-col gap-2">
        {poll.options.map((option) => {
          const mine = option.id === poll.myVote;
          const share = total ? Math.round((option.votes / total) * 100) : 0;
          return (
            <li key={option.id}>
              <button
                type="button"
                disabled={pending || mine}
                aria-pressed={mine}
                onClick={() =>
                  start(async () => setError((await vote(postId, option.id)).error))
                }
                className={`relative flex min-h-12 w-full items-center justify-between gap-3 overflow-hidden rounded-lg border px-3 text-left ${
                  mine ? "border-ink font-bold" : "border-line hover:border-ink"
                }`}
              >
                {poll.myVote ? (
                  <span
                    className={`absolute inset-y-0 left-0 ${mine ? "bg-tab" : "bg-wash"}`}
                    style={{ width: `${share}%` }}
                  />
                ) : null}
                <span className="relative min-w-0 break-words py-2">{option.label}</span>
                {poll.myVote ? <span className="relative tabular-nums">{share}%</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-sm text-muted">
        {total === 1 ? "1 vote" : `${total} votes`}
        {poll.myVote ? "" : ". Vote to see the results."}
      </p>
      {error ? <p className="text-sm text-alert">{error}</p> : null}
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
  const menu = useRef<HTMLDetailsElement>(null);
  const router = useRouter();
  const [confirm, setConfirm] = useState<"delete" | "block" | null>(null);
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();

  useEffect(() => {
    const close = (event: Event) => {
      const el = menu.current;
      if (!el?.open) return;
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !event.composedPath().includes(el))
        el.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  const row = "flex min-h-11 w-full items-center px-4 text-left hover:bg-wash";
  return (
    <details
      ref={menu}
      className="relative"
      onToggle={() => {
        setConfirm(null);
        setMessage(undefined);
      }}
    >
      <summary
        aria-label="Post options"
        className="grid size-11 list-none place-items-center rounded-lg hover:bg-wash [&::-webkit-details-marker]:hidden"
      >
        <Icon name="more" />
      </summary>
      <div className="absolute right-0 z-10 w-60 rounded-lg border border-ink bg-paper py-1">
        {message ? (
          <p className="px-4 py-2.5">{message}</p>
        ) : confirm ? (
          <div className="px-4 py-3">
            <p className="mb-3">
              {confirm === "delete"
                ? "Delete this post for good? This can't be undone."
                : `Block ${authorName}? You'll stop being friends and won't see each other.`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pending}
                className="btn bg-alert text-white"
                onClick={() =>
                  start(async () => {
                    const result =
                      confirm === "delete"
                        ? await deletePost(postId)
                        : await setBlocked(authorId, true);
                    if (result?.error) setMessage(result.error);
                    else if (confirm === "block") router.push("/");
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
            <Link
              href={`/post/${postId}/edit`}
              className={row}
              // Next.js keeps pages alive in the background, open menus included.
              onNavigate={() => menu.current?.removeAttribute("open")}
            >
              Edit post
            </Link>
            <button type="button" className={`${row} text-alert`} onClick={() => setConfirm("delete")}>
              Delete post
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
              Report post
            </button>
            <button type="button" className={`${row} text-alert`} onClick={() => setConfirm("block")}>
              Block {authorName}
            </button>
          </>
        )}
      </div>
    </details>
  );
}
