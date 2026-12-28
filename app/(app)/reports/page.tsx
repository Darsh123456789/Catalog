import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { ReportAnswer } from "@/app/components/ReportAnswer";
import { requireMember } from "@/lib/member";
import { displayName } from "@/lib/people";
import { signPhotos } from "@/lib/posts";
import { REASONS } from "@/lib/reports";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <Narrow>
      <PageTitle note="Oldest first. The people involved can't see this page.">Reports</PageTitle>
      <Suspense fallback={<Loading />}>
        <Reports />
      </Suspense>
    </Narrow>
  );
}

type Person = { username: string; full_name: string | null } | null;
type Report = {
  id: string;
  kind: "card" | "note" | "slip" | "person" | "sticky";
  reason: keyof typeof REASONS | null;
  details: string | null;
  said: string | null;
  created_at: string;
  person: Person;
  reporter: Person;
  photos: string[];
  voice: string | null;
  gone: boolean;
};

const what = { card: "a card", note: "a note", slip: "a slip in a booth", person: "a profile", sticky: "a sticky" };
const nameOf = (person: Person) => (person ? displayName(person) : "Someone who left");

async function Reports() {
  const { supabase } = await requireMember();
  // The database checks too. This only decides whether the page exists for you.
  const { data: allowed } = await supabase.rpc("is_moderator");
  if (!allowed) notFound();
  const { data, error } = await supabase.rpc("open_reports");
  if (error) throw new Error(error.message);
  const reports = data as Report[];
  if (!reports.length) return <p className="px-3 text-muted md:px-0">Nothing to look at. All clear.</p>;
  const urls = await signPhotos(supabase, reports.flatMap((report) => report.photos));
  const voices = await Promise.all(
    reports.map(async ({ voice }) =>
      voice ? (await supabase.storage.from("voice").createSignedUrl(voice, 3600)).data?.signedUrl : undefined,
    ),
  );
  return (
    <ul className="divide-y divide-line">
      {reports.map((report, i) => (
        <li key={report.id} className="px-3 py-5 md:px-0">
          <h2 className="font-medium">{report.reason ? REASONS[report.reason] : "No reason given"}</h2>
          <p className="text-muted">
            {nameOf(report.reporter)} reported {what[report.kind]} by{" "}
            {report.person ? (
              <Link href={`/u/${report.person.username}`} className="underline">
                {nameOf(report.person)}
              </Link>
            ) : (
              nameOf(null)
            )}
            , <PostTimestamp iso={report.created_at} />
          </p>
          {report.details ? <p className="mt-2 break-words">They added: {report.details}</p> : null}
          {report.said ? (
            <blockquote className="mt-2 whitespace-pre-line break-words border-l-2 border-tab pl-3">{report.said}</blockquote>
          ) : null}
          {report.photos.length ? (
            <div className="mt-2 flex gap-1.5 overflow-x-auto">
              {report.photos.map((path) =>
                urls.has(path) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={path} src={urls.get(path)} alt="Reported photo" className="h-52 w-auto bg-wash" />
                ) : null,
              )}
            </div>
          ) : null}
          {voices[i] ? <audio controls preload="none" src={voices[i]} className="mt-2" /> : null}
          {report.gone ? <p className="mt-2 text-muted">It has already been deleted.</p> : null}
          {report.reason === "minor" ? (
            <p className="mt-2">
              If this shows a child being sexually exploited, don&apos;t copy or share it. Report it at{" "}
              <a href="https://report.cybertip.org" target="_blank" rel="noreferrer" className="link">
                report.cybertip.org
              </a>{" "}
              before you take it down.
            </p>
          ) : null}
          <ReportAnswer id={report.id} canTakeDown={report.kind !== "person" && !report.gone} />
        </li>
      ))}
    </ul>
  );
}
