/** What Supabase keeps about your email. A new one waits in `next` until its link is opened. */
export type Address = { email: string | null; next: string | null; sentAt: string | null };

type FoundUser = { email?: string; new_email?: string; email_change_sent_at?: string };

export const addressOf = (user: FoundUser | null | undefined): Address => ({
  email: user?.email || null,
  next: user?.new_email || null,
  sentAt: user?.email_change_sent_at || null,
});
