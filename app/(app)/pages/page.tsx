import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { PageGrid } from "@/app/components/PageGrid";
import { PersonLink } from "@/app/components/PersonRow";
import { requireMember } from "@/lib/member";
import { displayName, getFriends } from "@/lib/people";
import { signPhotos } from "@/lib/posts";
import type { MissingPage } from "@/types/database";

export const metadata: Metadata = { title: "Missing Pages" };

export default function MissingPages() {
  return (
    <Narrow>
      <PageTitle note="Twelve pages about you, every month. Only your regulars can fill them.">
        Missing Pages
      </PageTitle>
      <Suspense fallback={<Loading />}>
        <Mine />
      </Suspense>
    </Narrow>
  );
}

async function Mine() {
  const { supabase, userId } = await requireMember();
  const [{ data, error }, { data: credits }, friends] = await Promise.all([
    supabase.rpc("get_pages", { p_person: userId }),
    supabase.rpc("page_credits"),
    getFriends(supabase, userId),
  ]);
  if (error) throw new Error(error.message);
  const pages = data as MissingPage[];
  const [urls, { data: counts }] = await Promise.all([
    signPhotos(supabase, pages.flatMap((page) => page.path ?? []), { size: "m", viewer: userId }),
    supabase.rpc("pages_filled", { p_people: friends.map((friend) => friend.id) }),
  ]);
  const names = new Map(friends.map((friend) => [friend.id, displayName(friend)]));
  const filled = new Map(
    ((counts ?? []) as { person: string; filled: number }[]).map((row) => [row.person, row.filled]),
  );
  const ready = (credits as number | null) ?? 0;
  const sealed = pages.filter((page) => !page.is_open).length;

  return (
    <>
      <p className="px-3 pb-4 md:px-0">
        {pages.length === 0
          ? "Nobody has filled one yet. Fill a page for one of your regulars and they might return the favor."
          : sealed === 0
            ? "Every page so far is open."
            : ready > 0
              ? `You can open ${ready === 1 ? "one page" : `${Math.min(ready, sealed)} pages`}. Tap a sealed one.`
              : "Fill a page for any regular to open one of yours. The rest open when the month ends."}
      </p>
      <PageGrid
        pages={pages.map((page) => ({
          ...page,
          url: page.path ? (urls.get(page.path) ?? null) : null,
          from: names.get(page.author_id) ?? "Someone",
        }))}
        canOpen={ready > 0}
      />
      <section className="px-3 pt-8 md:px-0">
        <h2 className="subtitle">Fill one for a regular</h2>
        {friends.length ? (
          <ul>
            {friends.map((friend) => (
              <li key={friend.id}>
                <PersonLink
                  person={friend}
                  href={`/pages/${encodeURIComponent(friend.username)}`}
                  note={`${filled.get(friend.id) ?? 0} of 12 filled`}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-muted">Once you have some regulars, you can fill their pages.</p>
        )}
      </section>
    </>
  );
}
