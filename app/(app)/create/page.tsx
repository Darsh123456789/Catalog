import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Composer } from "@/app/components/Composer";
import { Icon } from "@/app/components/Icon";
import { Loading } from "@/app/components/Page";
import { getMyCatalogs } from "@/lib/catalogs";
import { requireMember } from "@/lib/member";
import { getMyPasses, yourMove } from "@/lib/passes";
import { getFriends } from "@/lib/people";

export const metadata: Metadata = { title: "Post" };

export default function CreatePage({ searchParams }: PageProps<"/create">) {
  return (
    <>
      <h1 className="sr-only">Post a card</h1>
      <Suspense fallback={<Loading />}>
        <ComposerLoader searchParams={searchParams} />
        <PassSection />
      </Suspense>
    </>
  );
}

async function ComposerLoader({
  searchParams,
}: {
  searchParams: PageProps<"/create">["searchParams"];
}) {
  const { catalog } = await searchParams;
  const { supabase, userId } = await requireMember();
  const [{ mine, joined }, friends] = await Promise.all([
    getMyCatalogs(supabase, userId),
    getFriends(supabase, userId),
  ]);
  const catalogs = [...mine, ...joined];
  const startIn = catalogs.find((item) => item.id === catalog)?.id ?? "";
  return (
    <Composer
      key={startIn}
      userId={userId}
      initialCatalogs={catalogs}
      friends={friends}
      startIn={startIn}
    />
  );
}

/** Not a way to share a card, so it sits apart from the form. */
async function PassSection() {
  const { supabase, userId } = await requireMember();
  const waiting = (await getMyPasses(supabase)).filter((pass) => yourMove(pass, userId));
  return (
    <section aria-labelledby="pass" className="mx-auto mb-6 mt-10 max-w-2xl bg-seal px-4 py-5 text-white">
      <div className="flex items-start gap-3.5">
        <Icon name="camera" className="size-8 text-tab" />
        <div className="min-w-0 flex-1">
          <h2 id="pass" className="subtitle">
            Pass the Camera
          </h2>
          <p className="mt-1 text-white/75">
            Take one photo, then hand the camera to one of your regulars. They get 24 hours to add theirs and pass it on.
          </p>
        </div>
      </div>
      {waiting.map((pass) => (
        <Link
          key={pass.catalog_id}
          href={`/pass/${pass.catalog_id}`}
          className="mt-3 flex min-h-12 items-center gap-3 border-t border-white/20 pt-3 hover:underline"
        >
          <span className="min-w-0 flex-1 truncate font-medium">Your turn in {pass.title}</span>
          <Icon name="right" className="size-5" />
        </Link>
      ))}
      <Link href="/pass/new" className="btn btn-main mt-4">
        Start a pass
      </Link>
    </section>
  );
}
