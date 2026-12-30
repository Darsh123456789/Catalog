import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { FillPageForm } from "@/app/components/FillPageForm";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { requireMember } from "@/lib/member";
import { displayName } from "@/lib/people";
import { PROFILE_COLUMNS, signPhotos } from "@/lib/posts";
import type { MissingPage, Profile } from "@/types/database";

export const metadata: Metadata = { title: "Fill a page" };

export default function FillPage({ params }: PageProps<"/pages/[username]">) {
  return (
    <Narrow>
      <Suspense fallback={<Loading />}>
        <Fill params={params} />
      </Suspense>
    </Narrow>
  );
}

async function Fill({ params }: { params: Promise<{ username: string }> }) {
  const username = decodeURIComponent((await params).username);
  const { supabase, userId } = await requireMember();
  const { data } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("username", username)
    .maybeSingle();
  if (!data) notFound();
  const person = data as Profile;
  if (person.id === userId) redirect("/pages");
  const [{ data: counts }, { data: visible }] = await Promise.all([
    supabase.rpc("pages_filled", { p_people: [person.id] }),
    supabase.rpc("get_pages", { p_person: person.id }),
  ]);
  const count = (counts as { filled: number; mine: number }[] | null)?.[0];
  if (!count) notFound(); // not friends
  const pages = (visible ?? []) as MissingPage[];
  const urls = await signPhotos(supabase, pages.flatMap((page) => page.path ?? []), { size: "m", viewer: userId });
  const name = displayName(person);

  return (
    <>
      <PageTitle note={`${count.filled} of 12 filled this month, ${count.mine} by you.`}>
        A page about {name}
      </PageTitle>
      <div className="px-3 md:px-0">
        {count.filled >= 12 ? (
          <p>All 12 pages are filled. New ones appear next month.</p>
        ) : count.mine >= 4 ? (
          <p>You&apos;ve filled four, which is the most for one friend in a month. Thank you.</p>
        ) : (
          <FillPageForm userId={userId} personId={person.id} name={name} />
        )}
      </div>
      {pages.length ? (
        <section className="pt-8">
          <h2 className="subtitle mb-2 px-3 md:px-0">Pages you can see</h2>
          <ul className="grid grid-cols-3 gap-0.5 sm:grid-cols-4">
            {pages.map((page) => (
              <li key={page.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={urls.get(page.path ?? "")}
                  alt={page.caption || `Photo of ${name}`}
                  className="aspect-[4/5] w-full bg-wash object-cover"
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
