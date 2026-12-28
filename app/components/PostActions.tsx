"use client";

import { useRef, useState, useTransition } from "react";
import { react, settle, vote } from "@/app/actions/posts";
import { Icon } from "@/app/components/Icon";
import { ReactButton, ReactionCount } from "@/app/components/Reactions";
import { Sheet } from "@/app/components/Sheet";
import { useKept } from "@/lib/useKept";
import type { FeedPost, Poll } from "@/types/database";

/** The reaction button and how many there are so far. */
export function React({ post, words = false }: { post: FeedPost; words?: boolean }) {
  const [mine, setMine] = useKept(post.myReaction);
  const [, start] = useTransition();
  // Yours changes at once, before the server has answered.
  const me = post.reactions.find((reaction) => reaction.person?.id === post.viewer);
  const others = post.reactions.filter((reaction) => reaction !== me);
  const reactions = mine ? [{ kind: mine, person: me?.person ?? null }, ...others] : others;
  return (
    <div className="flex shrink-0">
      <ReactButton
        mine={mine}
        onReact={(kind) =>
          start(async () => {
            const before = mine;
            setMine(kind);
            if ((await react(post.id, kind)).error) setMine(before);
          })
        }
      />
      <ReactionCount reactions={reactions} words={words} />
    </div>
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
  const [mine, setMine] = useKept(poll.myVote);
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
                    const before = mine;
                    setMine(option.id);
                    const result = await vote(postId, option.id);
                    setError(result.error);
                    if (result.error) setMine(before);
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
