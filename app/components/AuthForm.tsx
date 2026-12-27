"use client";

import Link from "next/link";
import { useActionState } from "react";
import { PasswordField } from "@/app/components/PasswordField";
import { choosePassword, login, sendReset, signup, type AuthState } from "@/lib/auth";
import { keepValues } from "@/lib/forms";

const forms = {
  login: { action: login, button: "Log in" },
  signup: { action: signup, button: "Create account" },
  forgot: { action: sendReset, button: "Email me a link" },
  reset: { action: choosePassword, button: "Save and log in" },
};

export function AuthForm({ mode }: { mode: keyof typeof forms }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(forms[mode].action, {
    error: null,
    message: null,
  });

  if (state.message) {
    return (
      <p role="status" className="title pb-4">
        {state.message}
      </p>
    );
  }
  return (
    <form
      action={action}
      onSubmit={keepValues(action)}
      className="flex flex-col gap-5"
    >
      {mode === "signup" ? (
        <label className="flex flex-col gap-1.5">
          <span className="font-medium">Username</span>
          <input
            name="username"
            required
            minLength={3}
            maxLength={30}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="username"
            className="field"
          />
        </label>
      ) : null}
      {mode !== "reset" ? (
        <label className="flex flex-col gap-1.5">
          <span className="font-medium">Email</span>
          <input name="email" type="email" required autoComplete="email" className="field" />
        </label>
      ) : null}
      {mode !== "forgot" ? (
        <PasswordField label={mode === "reset" ? "New password" : undefined} isNew={mode !== "login"} />
      ) : null}
      {state.error ? (
        <p role="alert" className="text-alert">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-main min-h-12">
        {pending ? "One moment…" : forms[mode].button}
      </button>
      {mode === "login" ? (
        <Link href="/forgot" className="self-start text-muted hover:text-ink hover:underline">
          Forgot your password?
        </Link>
      ) : mode === "signup" ? (
        <p className="text-muted">You need to be 13 or older to use Catalog.</p>
      ) : null}
    </form>
  );
}
