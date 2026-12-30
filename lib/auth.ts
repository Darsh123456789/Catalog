import { arrive } from "@/lib/arrival";
import { createClient } from "@/utils/supabase/client";

export type AuthState = {
  error: string | null;
  message: string | null;
  /** A code was texted to this number, and the form should ask for it. */
  codeFor?: string;
};

/** Texting costs money, so phone numbers only work once a text service is connected in Supabase. */
export async function phoneAllowed() {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
    });
    return ((await response.json()) as { external?: { phone?: boolean } }).external?.phone === true;
  } catch {
    return false;
  }
}

/** What someone typed, as an email or a phone number. Ten digits alone means a US or Canadian one. */
export function readContact(typed: string): { email: string } | { phone: string } | null {
  const text = typed.trim();
  if (text.includes("@")) return { email: text };
  if (!/^[+\d\s().-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  if (text.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? { phone: `+${digits}` } : null;
  if (digits.length === 10) return { phone: `+1${digits}` };
  return digits.length === 11 && digits.startsWith("1") ? { phone: `+${digits}` } : null;
}
const NOT_A_CONTACT = "Check that email or phone number. Outside the US and Canada, start with + and your country code.";

const fail = (error: string): AuthState => ({ error, message: null });
const field = (form: FormData, name: string) => String(form.get(name) ?? "");

// These run in the browser on purpose. Supabase limits guesses per internet address,
// and through our server everyone would share one address.

/** Supabase's messages, in plainer words where we have them. */
export function explain(error: { code?: string; message: string }) {
  switch (error.code) {
    case "invalid_credentials":
      return "Those don't match. Check for typos and try again.";
    case "user_banned":
      return "This account is closed.";
    case "email_not_confirmed":
      return "Confirm your email first. The link is in your inbox.";
    case "user_already_exists":
    case "email_exists":
      return "There's already an account with that email. Try logging in.";
    case "phone_exists":
      return "There's already an account with that number. Try logging in.";
    case "phone_not_confirmed":
      return "That number was never confirmed. Sign up with it again to get a new code.";
    case "otp_expired":
      return "That code is wrong or has expired.";
    case "sms_send_failed":
      return "We couldn't text that number. Check it, or use your email.";
    case "phone_provider_disabled":
      return "Phone numbers don't work yet. Use your email.";
    case "over_sms_send_rate_limit":
      return "Too many texts. Wait a few minutes, then try again.";
    case "weak_password":
      return "Pick a stronger password, with at least 8 characters.";
    case "same_password":
      return "That's already your password. Choose a different one.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many tries. Wait a few minutes, then try again.";
    case "unexpected_failure":
      return "That username is taken. Try another.";
    default:
      return "That didn't work. Check your connection and try again.";
  }
}

/**
 * Whether a password is in a public list of stolen ones. Only the first five
 * characters of its fingerprint leave the phone, which can't be turned back into it.
 */
async function isStolen(password: string) {
  try {
    const bytes = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password));
    const hash = [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    const response = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      headers: { "Add-Padding": "true" },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return false;
    return (await response.text())
      .split("\n")
      .some((line) => line.startsWith(hash.slice(5)) && Number(line.split(":")[1]) > 0);
  } catch {
    return false; // Never locks anyone out because a list was unreachable.
  }
}

export async function checkPassword(password: string) {
  if (password.length < 8) return "Use at least 8 characters for your password.";
  if (password.length > 72) return "Keep your password to 72 characters or fewer.";
  if (await isStolen(password)) return "That password has turned up in a data leak. Pick another one.";
  return null;
}

export async function login(_: AuthState, form: FormData): Promise<AuthState> {
  const contact = readContact(field(form, "email"));
  if (!contact) return fail(NOT_A_CONTACT);
  const { error } = await createClient().auth.signInWithPassword({
    ...contact,
    password: field(form, "password"),
  });
  if (error) return fail(explain(error));
  await arrive();
  location.replace("/");
  return { error: null, message: null };
}

export async function signup(_: AuthState, form: FormData): Promise<AuthState> {
  const username = field(form, "username").trim().toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(username)) {
    return fail("Usernames are 3 to 30 letters, numbers, dots or underscores.");
  }
  const password = field(form, "password");
  const problem = await checkPassword(password);
  if (problem) return fail(problem);
  const contact = readContact(field(form, "email"));
  if (!contact) return fail(NOT_A_CONTACT);
  if ("phone" in contact) {
    const { data, error } = await createClient().auth.signUp({ ...contact, password, options: { data: { username } } });
    if (error) return fail(explain(error));
    if (!data.session) return { error: null, message: null, codeFor: contact.phone };
    await arrive();
    location.replace("/");
    return { error: null, message: null };
  }
  const { data, error } = await createClient().auth.signUp({
    ...contact,
    password,
    options: { data: { username }, emailRedirectTo: `${location.origin}/auth/callback` },
  });
  if (error) return fail(explain(error));
  // The profile row is created by the on_auth_user_created database trigger.
  if (!data.session) return { error: null, message: "Almost there. Open the link we just emailed you." };
  await arrive();
  location.replace("/");
  return { error: null, message: null };
}

export async function sendReset(_: AuthState, form: FormData): Promise<AuthState> {
  const contact = readContact(field(form, "email"));
  if (!contact) return fail(NOT_A_CONTACT);
  if ("phone" in contact) {
    const { error } = await createClient().auth.signInWithOtp({ ...contact, options: { shouldCreateUser: false } });
    // An unknown number gets the same answer, so this can't be used to check who has an account.
    if (error && error.code !== "otp_disabled" && error.code !== "user_not_found") return fail(explain(error));
    return { error: null, message: null, codeFor: contact.phone };
  }
  const { error } = await createClient().auth.resetPasswordForEmail(contact.email, {
    redirectTo: `${location.origin}/auth/callback?next=reset`,
  });
  if (error) return fail(explain(error));
  // The same answer either way, so this can't be used to check who has an account.
  return { error: null, message: "If that email has an account, a link is on its way." };
}

/** The six digits from a text. After signing up they open the app; after a reset, the new password page. */
export async function enterCode(phone: string, code: string, reset: boolean): Promise<string | null> {
  const { error } = await createClient().auth.verifyOtp({ phone, token: code.replace(/\D/g, ""), type: "sms" });
  if (error) return explain(error);
  if (!reset) await arrive();
  location.replace(reset ? "/reset" : "/");
  return null;
}

/**
 * Opens a link from one of our emails. It waits for a tap, because mail apps open links
 * ahead of time to scan them, which would use up a link that worked on its own. The
 * token stands alone, so it doesn't matter which phone or browser asked for it.
 */
export async function openEmailLink(token: string, reset: boolean) {
  const { auth } = createClient();
  // Otherwise someone could send you their own link and have you post into their account.
  if (!reset && (await auth.getSession()).data.session) {
    return "You're already logged in on this device. Log out first if this link is for another account.";
  }
  const { error } = await auth.verifyOtp({
    token_hash: token,
    type: reset ? "recovery" : "email",
  });
  if (error) {
    return reset
      ? "That link has expired or was already used."
      : "That link has expired or was already used. If you've confirmed before, just log in.";
  }
  if (!reset) await arrive();
  location.replace(reset ? "/reset" : "/");
  return null;
}

export async function choosePassword(_: AuthState, form: FormData): Promise<AuthState> {
  const password = field(form, "password");
  const problem = await checkPassword(password);
  if (problem) return fail(problem);
  const { auth } = createClient();
  const { data } = await auth.getSession();
  if (!data.session) return fail("That link has expired. Ask for a new one from the log in page.");
  // This page is only for people who came from the email. Anyone else has to know the old
  // password, so a borrowed phone that's logged in can't be used to take the account.
  const { data: claims } = await auth.getClaims();
  const ways = (claims?.claims.amr ?? []) as { method: string; timestamp: number }[];
  const latest = ways.toSorted((a, b) => b.timestamp - a.timestamp)[0];
  if (!latest || latest.method === "password") {
    return fail("To change your password while logged in, go to Settings. You'll need your current password.");
  }
  const { error } = await auth.updateUser({ password });
  if (error) return fail(explain(error));
  // Whoever knew the old password is out.
  await auth.signOut({ scope: "others" });
  await arrive();
  location.replace("/");
  return { error: null, message: null };
}

/** Changing it while signed in takes the old one too, so a borrowed phone can't. */
export async function changePassword(_: AuthState, form: FormData): Promise<AuthState> {
  const password = field(form, "password");
  const problem = await checkPassword(password);
  if (problem) return fail(problem);
  const proven = await provePassword(field(form, "current"));
  if (proven) return fail(proven);
  const { auth } = createClient();
  const { error } = await auth.updateUser({ password });
  if (error) return fail(explain(error));
  await auth.signOut({ scope: "others" });
  return { error: null, message: "Password changed. Your other devices are signed out." };
}

/** Signs in again with the password, which also marks the session as fresh. */
export async function provePassword(password: string) {
  const { auth } = createClient();
  const { data } = await auth.getUser();
  const user = data.user;
  if (!user?.email && !user?.phone) return "Log in again first.";
  const { error } = await auth.signInWithPassword(
    user.email ? { email: user.email, password } : { phone: `+${user.phone!.replace(/^\+/, "")}`, password },
  );
  return error ? (error.code === "invalid_credentials" ? "That isn't your current password." : explain(error)) : null;
}
