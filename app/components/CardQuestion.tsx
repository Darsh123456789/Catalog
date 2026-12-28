"use client";

import { useState, useTransition } from "react";
import { answerWith, decide } from "@/app/actions/posts";
import { buzz } from "@/lib/haptics";
import { displayName } from "@/lib/people";
import type { FeedPost, FormState } from "@/types/database";

/** Something a card is waiting on you for: being put on it, or deciding who sees it. */
export function CardQuestion({ post }: { post: FeedPost }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const asked = post.onIt === "asked";
  if (!asked && !post.returnedFrom) return null;
  const button = (label: string, action: () => Promise<FormState>, tone = "btn-quiet bg-paper") => (
    <button
      type="button"
      disabled={pending}
      className={`btn ${tone}`}
      onClick={() => {
        buzz();
        start(async () => setError((await action()).error));
      }}
    >
      {label}
    </button>
  );
  return (
    <div className="mb-2 bg-wash px-3 py-3">
      <p className="mb-2.5">
        {asked
          ? `${displayName(post.author)} put you on this card. If you say yes, your name shows on it and your regulars see it too.`
          : `This came back to you when ${post.returnedFrom} was deleted. Only you can see it until you decide.`}
      </p>
      <div className="flex flex-wrap gap-2">
        {asked ? (
          <>
            {button("Yes, add me", () => answerWith(post.id, true), "btn-main")}
            {button("No thanks", () => answerWith(post.id, false))}
          </>
        ) : (
          <>
            {button("Show my regulars", () => decide([post.id], "everyone"), "btn-main")}
            {button("Keep it to me", () => decide([post.id], "me"))}
          </>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
