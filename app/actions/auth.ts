"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

export type AuthState = {
  error: string | null;
  message: string | null;
};

/** Supabase's messages, in plainer words where we have them. */
function explain(error: { code?: string; message: string }) {
  switch (error.code) {
    case "invalid_credentials":
      return "That email and password don't match.";
    case "email_not_confirmed":
      return "Confirm your email first. The link is in your inbox.";
    case "user_already_exists":
    case "email_exists":
      return "There's already an account with that email. Try logging in.";
    case "weak_password":
      return "Pick a stronger password, with at least 8 characters.";
    case "same_password":
      return "That's already your password. Choose a different one.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many tries. Wait a few minutes, then try again.";
    default:
      return error.message;
  }
}

async function callbackUrl(next?: string) {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host");
  const protocol = list.get("x-forwarded-proto") ?? "http";
  return `${protocol}://${host}/auth/callback${next ? `?next=${next}` : ""}`;
}

export async function login(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Enter your email and password.", message: null };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: explain(error), message: null };
  }

  redirect("/");
}

export async function signup(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const username = String(formData.get("username") ?? "").trim().toLowerCase();

  if (!email || !password || !username) {
    return {
      error: "Fill in all three to sign up.",
      message: null,
    };
  }

  if (!/^[a-z0-9._]{3,30}$/.test(username)) {
    return {
      error: "Usernames are 3 to 30 letters, numbers, dots or underscores.",
      message: null,
    };
  }

  if (password.length < 8) {
    return { error: "Use at least 8 characters for your password.", message: null };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { username },
      emailRedirectTo: await callbackUrl(),
    },
  });

  if (error) {
    return { error: explain(error), message: null };
  }

  // The profile row is created by the on_auth_user_created database trigger.

  if (!data.session) {
    return {
      error: null,
      message: "Almost there. Open the link we just emailed you.",
    };
  }

  redirect("/");
}

export async function sendReset(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return { error: "Enter your email.", message: null };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: await callbackUrl("reset"),
  });
  if (error) return { error: explain(error), message: null };
  // The same answer either way, so this can't be used to check who has an account.
  return { error: null, message: "If that email has an account, a link is on its way." };
}

export async function choosePassword(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) {
    return { error: "Use at least 8 characters for your password.", message: null };
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    return { error: "That link has expired. Ask for a new one from the log in page.", message: null };
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: explain(error), message: null };
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
