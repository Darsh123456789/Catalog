import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BoothList } from "@/app/components/BoothList";
import { Icon } from "@/app/components/Icon";
import { Loading, Narrow } from "@/app/components/Page";
import { PushAsk } from "@/app/components/PushSwitch";
import { BoothAsks } from "@/app/components/young/BoothAsks";
import { getBooths } from "@/lib/booth";
import { startMember } from "@/lib/member";

export const metadata: Metadata = { title: "The Booth" };

export default function BoothPage() {
  return (
    <Narrow>
      <header className="flex items-center justify-between gap-3 px-3 pb-2 pt-4 md:pt-0">
        <h1 className="title">The Booth</h1>
        <Link href="/booth/new" className="btn btn-main">
          <Icon name="add" className="size-5" />
          New
        </Link>
      </header>
      <PushAsk />
      <Suspense>
        <BoothAsks />
      </Suspense>
      <Suspense fallback={<Loading as="rows" />}>
        <Booths />
      </Suspense>
    </Narrow>
  );
}

async function Booths() {
  const { supabase, userId, ready } = await startMember();
  const [booths] = await Promise.all([getBooths(supabase), ready]);
  if (booths.length) return <BoothList booths={booths} me={userId} />;
  return (
    <div className="px-3 pt-2">
      <p className="mb-4">
        Where the regulars sit and talk. Slide in with one of them, or fill it with up to twelve. Pass
        slips, photo strips and voice notes, or give someone a call.
      </p>
      <Link href="/booth/new" className="btn btn-ink">
        Sit down with someone
      </Link>
    </div>
  );
}
