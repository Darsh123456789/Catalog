"use client";

import { useActionState, useEffect, useRef } from "react";
import { addComment } from "@/app/actions/posts";
import { keepValues } from "@/lib/forms";

export function CommentForm({ postId }: { postId: string }) {
  const [state, action, pending] = useActionState(addComment, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.saved) form.current?.reset();
  }, [state]);
  return (
    <form ref={form} action={action} onSubmit={keepValues(action)}>
      <input type="hidden" name="postId" value={postId} />
      <div className="flex gap-2">
        <input
          name="body"
          aria-label="Add a comment"
          placeholder="Add a comment"
          maxLength={1000}
          required
          autoComplete="off"
          className="field"
        />
        <button type="submit" disabled={pending} className="btn btn-main">
          Send
        </button>
      </div>
      {state.error ? (
        <p role="alert" className="mt-2 text-alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
