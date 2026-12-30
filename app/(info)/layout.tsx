import Link from "next/link";
import { InfoTabs } from "@/app/components/InfoTabs";
import { Logo } from "@/app/components/Logo";
import { Wordmark } from "@/app/components/Wordmark";

/** Pages anyone can read without an account. App stores and new people both need them. */
export default function InfoLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh max-w-2xl pb-[calc(4rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] [:root[data-app]_&]:pt-0 md:px-6">
      <header className="flex h-[46px] items-end border-b border-line pl-2.5 md:mt-6">
        <Link href="/" aria-label="Catalogs, go to the front page" className="-mb-px flex h-11 items-end gap-2">
          <Logo className="size-[26px]" />
          <Wordmark />
        </Link>
      </header>
      <nav aria-label="About Catalogs" className="mt-8 flex items-end gap-1 pl-2.5">
        <InfoTabs />
      </nav>
      <main className="info border-t-2 border-tab px-3 pt-6 md:px-5">{children}</main>
    </div>
  );
}
