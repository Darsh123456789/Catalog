import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { WriteBack } from "@/app/(app)/reports/WriteBack";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { requireMember } from "@/lib/member";
import { downLine } from "@/lib/reports";

export const metadata: Metadata = { title: "Taken down" };

type Takedown = { id: string; kind: string; rule: string; at: string; reply: string | null; open: boolean };

/** For the person whose card came down. It lives at /taken-down, where nothing else about reports does. */
export default function TakenDownPage() {
  return (
    <Narrow>
      <PageTitle note="If you think we got it wrong, you can write back once about each one.">Taken down</PageTitle>
      <Suspense fallback={<Loading as="form" />}>
        <Mine />
      </Suspense>
      <p className="px-3 md:px-0">
        <Link href="/rules" className="link inline-flex min-h-11 items-center">
          Read the rules
        </Link>
      </p>
    </Narrow>
  );
}

async function Mine() {
  const { supabase } = await requireMember();
  const { data, error } = await supabase.rpc("my_takedowns");
  if (error) throw new Error(error.message);
  const items = data as Takedown[];
  if (!items.length) return <p className="px-3 text-muted md:px-0">Nothing of yours was taken down lately.</p>;
  return (
    <ul className="mb-4 divide-y divide-line border-t-2 border-tab">
      {items.map((item) => (
        <li key={item.id} className="px-3 py-5 md:px-0">
          <p>{downLine(`${item.kind}:${item.rule}`)}</p>
          <p className="text-muted">
            <PostTimestamp iso={item.at} />
          </p>
          {item.open ? (
            <WriteBack id={item.id} />
          ) : (
            <div className="mt-3 border-l-2 border-tab pl-3">
              <p className="text-muted">You wrote back:</p>
              <p className="whitespace-pre-line break-words">{item.reply}</p>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
