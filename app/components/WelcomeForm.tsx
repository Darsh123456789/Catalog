"use client";

import { useActionState } from "react";
import { finishSetup } from "@/app/actions/account";
import { keepValues } from "@/lib/forms";

export function WelcomeForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState(finishSetup, {});
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="font-bold">Name</span>
        <input name="name" defaultValue={name} required maxLength={60} autoComplete="name" className="field" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="font-bold">Birthday</span>
        <input name="birthDate" type="date" min="1900-01-01" required autoComplete="bday" className="field" />
        <span className="text-sm text-muted">
          Never shown to anyone. It sets the right protections for your age, and you can&apos;t change
          it later.
        </span>
      </label>
      <p className="rounded-lg bg-wash p-3 text-sm">
        If you&apos;re 18 or older, other adults may see a few photos from your latest post in Explore
        New Friends. You can turn that off in Settings. If you&apos;re under 18, only friends see your
        posts.
      </p>
      {state.error ? (
        <p role="alert" className="text-alert">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-main min-h-12 text-lg">
        Continue
      </button>
    </form>
  );
}
