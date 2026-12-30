"use client";

import { useActionState, useId } from "react";
import { answerTakedown } from "@/app/actions/reports";
import { keepValues } from "@/lib/forms";
import type { FormState } from "@/types/database";

export function WriteBack({ id }: { id: string }) {
  const [state, action, pending] = useActionState(answerTakedown, {} as FormState);
  const field = useId();
  return (
    <form action={action} onSubmit={keepValues(action)} className="mt-3 flex flex-col items-start gap-2">
      <input type="hidden" name="id" value={id} />
      <label htmlFor={field} className="font-medium">
        Write back
      </label>
      <textarea id={field} name="words" rows={3} maxLength={1000} required className="field" placeholder="What should we know?" />
      {state.error ? (
        <p role="alert" className="text-alert">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-main">
        Send
      </button>
    </form>
  );
}
