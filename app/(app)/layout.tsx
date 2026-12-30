import Link from "next/link";
import { Suspense } from "react";
import { BoothDot } from "@/app/components/BoothDot";
import { Fresh } from "@/app/components/Fresh";
import { HideUndo } from "@/app/components/HideUndo";
import { Icon } from "@/app/components/Icon";
import { Logo } from "@/app/components/Logo";
import { Links, NavLinks } from "@/app/components/Nav";
import { Phone } from "@/app/components/Phone";
import { StreakTabs } from "@/app/components/StreakTabs";
import { Wordmark } from "@/app/components/Wordmark";
import { YoungCard } from "@/app/components/young/YoungCard";
import { getFrame, getMember } from "@/lib/member";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const requests = (
    <Suspense>
      <RequestDot />
    </Suspense>
  );
  const unread = (
    <Suspense>
      <UnreadDot />
    </Suspense>
  );
  return (
    <div className="md:grid md:grid-cols-[88px_minmax(0,1fr)] lg:grid-cols-[200px_minmax(0,1fr)]">
      <Suspense>
        <Fresh />
      </Suspense>
      <Suspense>
        <OnThePhone />
      </Suspense>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:bg-paper focus:p-3"
      >
        Skip to content
      </a>
      <header className="site-header flex h-[46px] items-end border-b border-line pl-2.5 pr-1.5 md:sticky md:top-0 md:h-dvh md:flex-col md:items-stretch md:border-b-0 md:border-r md:px-0 md:pt-[18px] lg:border-r-0 lg:pl-5">
        <Link href="/" aria-label="Catalogs, go to the Drawer" className="-mb-px flex h-11 items-end md:mb-0 md:h-auto md:self-center lg:self-start">
          <span className="flex items-center gap-2 md:flex-col lg:flex-row">
            <Logo className="size-[26px] md:size-9 lg:size-[30px]" />
            <Wordmark />
          </span>
        </Link>
        <div className="ml-auto flex items-center self-center md:hidden">
          <Suspense>
            <StreakTabs />
          </Suspense>
          <Link href="/notifications" className="grid size-11 place-items-center">
            <span className="relative">
              <Icon name="bell" />
              {unread}
            </span>
            <span className="sr-only">Notifications</span>
          </Link>
        </div>
        <nav
          aria-label="Main"
          className="site-nav fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] md:static md:mt-6 md:border-0 md:pb-0"
        >
          <Suspense fallback={<Links />}>
            <NavLinks
              requests={requests}
              unread={unread}
              booths={
                <Suspense>
                  <Booths />
                </Suspense>
              }
            />
          </Suspense>
        </nav>
        <div className="mt-4 hidden justify-center md:flex lg:justify-start">
          <Suspense>
            <span className="lg:hidden">
              <StreakTabs />
            </span>
            <span className="hidden lg:block">
              <StreakTabs words />
            </span>
          </Suspense>
        </div>
      </header>
      <main id="main" className="min-w-0 pb-24 md:pb-16">
        <Suspense>
          <YoungCard />
        </Suspense>
        {children}
      </main>
      <HideUndo />
    </div>
  );
}

async function OnThePhone() {
  const member = await getMember();
  return member?.settings ? <Phone userId={member.userId} /> : null;
}

async function Booths() {
  const frame = await getFrame();
  return frame ? <BoothDot start={frame.booths} me={frame.userId} /> : null;
}

async function RequestDot() {
  const count = (await getFrame())?.requests ?? 0;
  return <Dot count={count} label={count === 1 ? "request" : "requests"} />;
}

async function UnreadDot() {
  return <Dot count={(await getFrame())?.unread ?? 0} label="new" />;
}

function Dot({ count, label }: { count: number; label: string }) {
  if (!count) return null;
  return (
    <span data-count={count} className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border border-ink bg-tab">
      <span className="sr-only">
        , {count} {label}
      </span>
    </span>
  );
}
