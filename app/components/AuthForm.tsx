"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { PasswordField } from "@/app/components/PasswordField";
import { choosePassword, enterCode, login, phoneAllowed, sendReset, signup, type AuthState } from "@/lib/auth";
import { keepValues } from "@/lib/forms";

const forms = {
  login: { action: login, button: "Log in" },
  signup: { action: signup, button: "Create account" },
  forgot: { action: sendReset, button: "Send it" },
  reset: { action: choosePassword, button: "Save and log in" },
};

export function AuthForm({ mode }: { mode: keyof typeof forms }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(forms[mode].action, {
    error: null,
    message: null,
  });
  const [phones, setPhones] = useState(false);
  useEffect(() => {
    let gone = false;
    void phoneAllowed().then((yes) => !gone && setPhones(yes));
    return () => {
      gone = true;
    };
  }, []);

  if (state.codeFor) return <CodeForm phone={state.codeFor} reset={mode === "forgot"} />;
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
          <span className="font-medium">{phones ? "Email or phone number" : "Email"}</span>
          <input
            name="email"
            type={phones ? "text" : "email"}
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            autoComplete={mode === "login" ? "username" : "email"}
            className="field"
          />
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
        <Link href="/forgot" className="-my-2 flex min-h-11 items-center self-start text-muted hover:text-ink hover:underline">
          Forgot your password?
        </Link>
      ) : mode === "signup" ? (
        <p className="text-muted">
          You need to be 13 or older to use Catalogs. By signing up you agree to the{" "}
          <Link href="/rules" className="underline hover:text-ink">Rules</Link> and{" "}
          <Link href="/privacy" className="underline hover:text-ink">Privacy</Link> page.
        </p>
      ) : null}
    </form>
  );
}

function CodeForm({ phone, reset }: { phone: string; reset: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const code = String(new FormData(event.currentTarget).get("code") ?? "");
        start(async () => setError(await enterCode(phone, code, reset)));
      }}
    >
      <p>
        {reset ? `If ${phone} has an account, a code is on its way.` : `We texted a code to ${phone}.`}
      </p>
      <label className="flex flex-col gap-1.5">
        <span className="font-medium">Code</span>
        <input
          name="code"
          required
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={8}
          className="field text-2xl tracking-[0.2em]"
        />
      </label>
      {error ? (
        <p role="alert" className="text-alert">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-main min-h-12">
        {pending ? "One moment…" : "Continue"}
      </button>
    </form>
  );
}
