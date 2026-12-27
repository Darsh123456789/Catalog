"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { setBlocked } from "@/app/actions/people";
import { deletePost, reportPost, setLike, settle, vote } from "@/app/actions/posts";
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

/** A question with choices. Each vote is a hand. A prediction also gets settled. */
export function Hands({
  postId,
  poll,
  isMine,
}: {
  postId: string;
  poll: Poll;
  isMine: boolean;
}) {
  const [mine, setMine] = useOptimistic(poll.myVote);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const sheet = useRef<HTMLDialogElement>(null);
  const answer = poll.prediction?.answer ?? null;
  const counts = poll.options.map(
    (option) =>
      option.votes - (option.id === poll.myVote ? 1 : 0) + (option.id === mine ? 1 : 0),
  );
  const total = counts.reduce((sum, count) => sum + count, 0);
  const verdict = !poll.prediction
    ? null
    : !answer
      ? "A prediction. Not settled yet."
      : !mine || isMine
        ? "Settled."
        : mine === answer
          ? "Settled. You called it."
          : "Settled. Not this time.";
  return (
    <div>
      <ul>
        {poll.options.map((option, i) => {
          const on = option.id === mine;
          const right = option.id === answer;
          return (
            <li key={option.id}>
              <button
                type="button"
                aria-pressed={on}
                disabled={answer !== null}
                onClick={() => {
                  if (on) return;
                  start(async () => {
                    setMine(option.id);
                    setError((await vote(postId, option.id)).error);
                  });
                }}
                className={`flex min-h-11 w-full flex-col justify-center gap-1.5 py-1.5 text-left lg:min-h-12 ${
                  on || right ? "font-medium" : ""
                } ${answer && !right ? "text-muted" : ""}`}
              >
                <span className="flex justify-between gap-3 leading-tight">
                  <span className="flex min-w-0 items-center gap-1.5 break-words">
                    {option.label}
                    {right ? (
                      <>
                        <Icon name="check" className="size-4" />
                        <span className="sr-only">Right answer</span>
                      </>
                    ) : null}
                  </span>
                  <span className="tabular-nums">{counts[i]}</span>
                </span>
                <span className="h-[5px] bg-track">
                  <span
                    className={`block h-[5px] transition-all duration-[420ms] ease-drawer ${
                      (answer ? right : on) ? "bg-tab" : "bg-bar"
                    }`}
                    style={{ width: `${total ? (counts[i] / total) * 100 : 0}%` }}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {verdict ? (
        <p className="flex min-h-9 items-center justify-between gap-3 text-muted">
          {verdict}
          {isMine && !answer ? (
            <button
              type="button"
              className="min-h-11 font-medium text-ink hover:underline"
              onClick={() => sheet.current?.showModal()}
            >
              Settle it
            </button>
          ) : null}
        </p>
      ) : null}
      {error ? <p className="text-alert">{error}</p> : null}
      {isMine && poll.prediction && !answer ? (
        <Sheet label="What happened?" sheet={sheet}>
          <p className="px-3 pb-1 pt-4 text-muted">
            Everyone who voted finds out. This closes voting and can&apos;t be changed.
          </p>
          {poll.options.map((option) => (
            <button
              key={option.id}
              type="button"
              disabled={pending}
              className="flex min-h-12 items-center border-b border-line px-3 text-left last:border-0 hover:bg-wash"
              onClick={() =>
                start(async () => {
                  setError((await settle(postId, option.id)).error);
                  sheet.current?.close();
                })
              }
            >
              {option.label}
            </button>
          ))}
        </Sheet>
      ) : null}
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
