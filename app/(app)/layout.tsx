import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Icon } from "@/app/components/Icon";
import { Links, NavLinks } from "@/app/components/Nav";
import { Wordmark } from "@/app/components/Wordmark";
import { createClient } from "@/utils/supabase/server";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="md:grid md:grid-cols-[5.5rem_minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:bg-paper focus:p-3"
      >
        Skip to content
      </a>
      <header className="flex h-14 items-end border-b border-line px-4 md:sticky md:top-0 md:h-dvh md:flex-col md:items-stretch md:gap-6 md:border-b-0 md:border-r md:px-2 md:pt-6 lg:px-5">
        <Link href="/" className="-mb-px leading-none md:mb-0 md:self-center lg:self-start">
          <Wordmark className="md:px-1.5 md:text-base lg:px-3 lg:text-2xl" />
        </Link>
        <Link
          href="/notifications"
          className="relative ml-auto grid size-11 place-items-center self-center rounded-lg md:hidden"
        >
          <span className="relative">
            <Icon name="bell" />
            <Suspense>
              <UnreadCount />
            </Suspense>
          </span>
          <span className="sr-only">Notifications</span>
        </Link>
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] md:static md:border-0 md:pb-0"
        >
          <Suspense fallback={<Links />}>
            <NavLinks
              requests={
                <Suspense>
                  <RequestCount />
                </Suspense>
              }
              unread={
                <Suspense>
                  <UnreadCount />
                </Suspense>
              }
            />
          </Suspense>
        </nav>
      </header>
      <main id="main" className="mx-auto w-full max-w-2xl pb-28 pt-5 md:px-8 md:pb-16 md:pt-8">
        {children}
      </main>
    </div>
  );
}

async function RequestCount() {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return null;
  const { count } = await supabase
    .from("connections")
    .select("requester_id", { count: "exact", head: true })
    .eq("addressee_id", data.claims.sub)
    .eq("status", "pending");
  return <Badge count={count} label="friend requests" />;
}

async function UnreadCount() {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return null;
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  return <Badge count={count} label="unread" />;
}

function Badge({ count, label }: { count: number | null; label: string }) {
  if (!count) return null;
  return (
    <span className="absolute -right-2.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-alert px-1 text-xs font-bold text-white">
      {count > 99 ? "99+" : count}
      <span className="sr-only"> {label}</span>
    </span>
  );
}
