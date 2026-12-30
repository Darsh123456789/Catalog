import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/app/components/Avatar";
import { Loading } from "@/app/components/Page";
import { PostGrid } from "@/app/components/PostGrid";
import { Tab } from "@/app/components/Tab";
import { requireMember } from "@/lib/member";
import { isMonth, monthIn, monthName, nextMonth } from "@/lib/months";
import { displayName } from "@/lib/people";
import { hydratePosts, POST_COLUMNS, PROFILE_COLUMNS, signPhotos } from "@/lib/posts";
import type { Issue, MissingPage, PostRow, Profile } from "@/types/database";

export const metadata: Metadata = { title: "Your monthly issue" };

const DAYS = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];

export default function IssuePage({ params }: PageProps<"/issue/[month]">) {
  return (
    <div className="mx-auto max-w-2xl pb-6 md:pt-3 lg:max-w-4xl">
      <Suspense fallback={<Loading />}>
        <IssueView params={params} />
      </Suspense>
    </div>
  );
}

function Figure({ value, children }: { value: number; children: React.ReactNode }) {
  return (
    <p className="border-b border-line px-3 py-4">
      <span className="block text-[64px] font-light leading-none tracking-[-0.04em] tabular-nums lg:text-[80px]">
        {value}
      </span>
      <span className="text-muted">{children}</span>
    </p>
  );
}

async function IssueView({ params }: { params: Promise<{ month: string }> }) {
  const { month } = await params;
  const { supabase, userId, settings } = await requireMember();
  if (!isMonth(month) || month > monthIn(settings!.time_zone)) notFound();
  const { data, error } = await supabase.rpc("get_issue", { p_month: `${month}-01` });
  if (error) throw new Error(error.message);
  const issue = data as Issue;
  const name = monthName(month);
  const heading = (
    <h1 className="flex border-b-2 border-tab pl-2.5 pt-3">
      <Tab size="lg">{monthName(month, true)}</Tab>
    </h1>
  );

  if (!issue.ready) {
    return (
      <>
        {heading}
        <div className="px-3 py-6">
          <p className="title">
            Your {name} issue comes out on {monthName(nextMonth(month))} 1.
          </p>
          <p className="mb-5 mt-2 text-muted">
            Everything you share this month goes in: your best photos, who turned up most and the pages
            regulars filled.
          </p>
          <ul className="border-t border-line">
            {[
              ["Cards", issue.cards],
              ["Photos", issue.photos],
              ["Pages filled about you", issue.pages],
              ["Best run", `${issue.streak} ${issue.streak === 1 ? "day" : "days"}`],
            ].map(([label, value]) => (
              <li key={label} className="flex min-h-11 items-center justify-between border-b border-line">
                {label}
                <span className="tabular-nums">{value}</span>
              </li>
            ))}
          </ul>
          <Link href="/create" className="btn btn-main mt-5">
            Add a card
          </Link>
        </div>
      </>
    );
  }

  if (!issue.cards && !issue.pages) {
    return (
      <>
        {heading}
        <div className="px-3 py-6">
          <p className="title">No issue for {name}.</p>
          <p className="mb-5 mt-2 text-muted">You didn&apos;t share any cards that month.</p>
          <Link href={`/issue/${monthIn(settings!.time_zone)}`} className="btn btn-main">
            See the one in progress
          </Link>
        </div>
      </>
    );
  }

  const [{ data: rows }, { data: closest }, { data: pageRows }] = await Promise.all([
    supabase.from("posts").select(POST_COLUMNS).in("id", issue.top),
    issue.closest
      ? supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", issue.closest).maybeSingle()
      : { data: null },
    supabase.rpc("get_pages", { p_person: userId, p_month: `${month}-01` }),
  ]);
  const top = (await hydratePosts(supabase, userId, (rows ?? []) as PostRow[], { size: "s" })).sort(
    (a, b) => issue.top.indexOf(a.id) - issue.top.indexOf(b.id),
  );
  const pages = (pageRows ?? []) as MissingPage[];
  const urls = await signPhotos(supabase, pages.flatMap((page) => page.path ?? []), { size: "m", viewer: userId });
  const friend = closest as Profile | null;

  return (
    <>
      {heading}
      <div className="grid sm:grid-cols-2">
        <Figure value={issue.cards}>
          {issue.cards === 1 ? "card" : "cards"} you shared, with {issue.photos}{" "}
          {issue.photos === 1 ? "photo" : "photos"}
        </Figure>
        <Figure value={issue.nods}>
          {issue.nods === 1 ? "reaction" : "reactions"} from people, and {issue.notes}{" "}
          {issue.notes === 1 ? "note" : "notes"}
        </Figure>
      </div>

      {top.length ? (
        <section className="pt-7">
          <h2 className="title px-3 pb-3">Your best of {name}</h2>
          <PostGrid posts={top} />
        </section>
      ) : null}

      {friend ? (
        <section className="mt-8 bg-tab px-3 py-7 text-on-tab">
          <h2>Turned up the most</h2>
          <Link href={`/u/${friend.username}`} className="mt-3 flex items-center gap-3.5 hover:underline">
            <Avatar person={friend} size="lg" />
            <span className="title min-w-0 break-words">{displayName(friend)}</span>
          </Link>
        </section>
      ) : null}

      <div className="grid sm:grid-cols-2">
        {issue.streak ? (
          <Figure value={issue.streak}>
            {issue.streak === 1 ? "day" : "days in a row"}, your best run
          </Figure>
        ) : null}
        {issue.filled ? (
          <Figure value={issue.filled}>
            {issue.filled === 1 ? "page" : "pages"} you filled for regulars
          </Figure>
        ) : null}
      </div>
      {issue.busiest ? (
        <p className="title px-3 pt-7">You mostly shared on {DAYS[issue.busiest - 1]}.</p>
      ) : null}

      {pages.length ? (
        <section className="pt-8">
          <h2 className="title px-3">Seen by regulars</h2>
          <p className="px-3 pb-3 text-muted">
            {pages.length} of your 12 Missing Pages were filled. The others stay blank.
          </p>
          <ul className="grid grid-cols-3 gap-0.5 lg:grid-cols-4">
            {pages.map((page) => (
              <li key={page.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={urls.get(page.path ?? "")}
                  alt={page.caption || "A photo someone took of you"}
                  loading="lazy"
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
