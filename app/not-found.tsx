import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/app/components/Logo";
import { Wordmark } from "@/app/components/Wordmark";

export const metadata: Metadata = { title: "Nothing to see here" };

/** An address that never existed. Works for people who aren't logged in, too. */
export default function NotFound() {
  return (
    <main className="mx-auto max-w-2xl">
      <div className="flex h-[46px] items-end gap-2 border-b border-line pl-2.5">
        <Logo className="size-[26px]" />
        <Wordmark />
      </div>
      <div className="px-3 py-10">
        <h1 className="title">Nothing to see here</h1>
        <p className="mb-5 mt-1 text-muted">There&apos;s no page at this address. The link may be missing a piece.</p>
        <Link href="/" className="btn btn-main">
          Go home
        </Link>
      </div>
    </main>
  );
}
