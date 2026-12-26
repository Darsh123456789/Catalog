"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, signup, type AuthState } from "@/app/actions/auth";
import { keepValues } from "@/lib/forms";

const initialState: AuthState = { error: null, message: null };

type AuthFormProps = {
  mode: "login" | "signup";
};

export function AuthForm({ mode }: AuthFormProps) {
  const action = mode === "login" ? login : signup;
  const [state, formAction, pending] = useActionState(action, initialState);
  const isSignup = mode === "signup";

  return (
    <form action={formAction} onSubmit={keepValues(formAction)} className="flex flex-col gap-4">
      {isSignup ? (
        <label className="flex flex-col gap-1.5">
          <span className="font-bold">Username</span>
          <input
            name="username"
            required
            minLength={3}
            maxLength={30}
            autoCapitalize="none"
            autoComplete="username"
            className="field"
          />
        </label>
      ) : null}
      <label className="flex flex-col gap-1.5">
        <span className="font-bold">Email</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          className="field"
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="font-bold">Password</span>
        <input
          name="password"
          type="password"
          required
          minLength={6}
          autoComplete={isSignup ? "new-password" : "current-password"}
          className="field"
        />
      </label>
      {state.error ? (
        <p className="text-alert">{state.error}</p>
      ) : null}
      {state.message ? (
        <p className="rounded-lg bg-wash p-3">{state.message}</p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-main mt-1 min-h-12 text-lg"
      >
        {pending ? "Please wait…" : isSignup ? "Create account" : "Log in"}
      </button>
      <p className="text-muted">
        {isSignup ? (
          <>
            Already have an account?{" "}
            <Link href="/login" className="link">
              Log in
            </Link>
          </>
        ) : (
          <>
            New here?{" "}
            <Link href="/signup" className="link">
              Sign up
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
