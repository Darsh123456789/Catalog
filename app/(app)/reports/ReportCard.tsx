import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountTool, Answer, Around, Files, KeepYear, NoteBox, PutBack, type Shown } from "@/app/(app)/reports/Tools";
import type { ReportKind } from "@/app/actions/reports";
import { Icon } from "@/app/components/Icon";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { openFiles, type KeptFile } from "@/lib/kept";
import { requireMember, type Supabase } from "@/lib/member";
import { displayName } from "@/lib/people";
import { CYBERTIP, REASONS, type Reason } from "@/lib/reports";

type Person = {
  username: string;
  full_name: string | null;
  adult: boolean | null;
  /** How many times they've been reported, ever. */
  reports: number;
  left: boolean;
  closed: boolean;
} | null;

export type Report = {
  id: string;
  kind: ReportKind;
  reason: Reason | null;
  details: string | null;
  said: string | null;
  created_at: string;
  person: Person;
  reporter: Person;
  files: KeptFile[];
  gone: boolean;
  note: string | null;
  closed_at: string | null;
  decision: "up" | "down" | "back" | null;
  keep_until: string | null;
  cleared: boolean;
  kept: boolean;
  looked_at: string | null;
  down: {
    rule: Reason;
    at: string;
    told: boolean;
    reply: string | null;
    replied_at: string | null;
    waiting: boolean;
    back_at: string | null;
    erased_at: string | null;
  } | null;
  /** The files, with links to open them. */
  shown: Shown[];
};

/** The page only exists for moderators. The database checks again in everything it answers. */
export async function moderator() {
  const { supabase } = await requireMember();
  const { data } = await supabase.rpc("is_moderator");
  if (data !== true) notFound();
  return supabase;
}

export async function getReports(
  supabase: Supabase,
  { show = "open", id }: { show?: "open" | "closed" | "replies"; id?: string },
): Promise<Report[]> {
  const { data, error } = await supabase.rpc("open_reports", { p_show: show, p_id: id ?? null });
  if (error) throw new Error(error.message);
  const reports = data as Report[];
  // The list of closed ones is only words.
  if (show === "closed" && !id) return reports;
  return Promise.all(
    reports.map(async (report) => {
      const urls = await openFiles(supabase, report.files);
      const shown = report.files.flatMap((file): Shown[] => {
        const url = urls.get(file.path);
        // A still is what shows before its video plays, not a picture of its own.
        if (!url || file.kind === "still") return [];
        const still = report.files.find((other) => other.kind === "still" && other.position === file.position);
        return [{ kind: file.kind, url, poster: still && urls.get(still.path) }];
      });
      return { ...report, shown };
    }),
  );
}

const what = { card: "a card", note: "a note", slip: "a slip in a booth", person: "a profile", sticky: "a sticky" };
const nameOf = (person: Person) => (person ? displayName(person) : "Someone who left");

function About({ person }: { person: Person }) {
  if (!person) return null;
  return (
    <span className="text-muted">
      {" "}
      ({person.adult === null ? null : <>{person.adult ? "Adult" : <span className="font-medium text-ink">Under 18</span>}, </>}
      {person.reports === 0 ? "never reported" : person.reports === 1 ? "reported once" : `reported ${person.reports} times`}
      {person.left ? ", deleted their account" : person.closed ? ", account closed" : ""})
    </span>
  );
}

/** One line in the list of closed reports. */
export function ReportLine({ report }: { report: Report }) {
  return (
    <Link href={`/reports/${report.id}`} className="flex min-h-[60px] items-center gap-3 border-b border-line px-3 py-2.5 hover:bg-wash md:px-2">
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block font-medium">{report.reason ? REASONS[report.reason] : "No reason given"}</span>
        <span className="block break-words text-muted">
          {what[report.kind][0].toUpperCase() + what[report.kind].slice(1)} by {nameOf(report.person)}. {decided(report)}
          {report.note ? ` Your note: ${report.note}` : ""}
        </span>
      </span>
      <Icon name="right" className="size-[18px] text-muted" />
    </Link>
  );
}

const decided = ({ kind, decision, down }: Report) =>
  decision === "down"
    ? down?.erased_at ? "Taken down and erased." : "Taken down."
    : decision === "back" ? "Taken down, then put back." : kind === "person" ? "Handled." : "Left up.";

export function ReportCard({ report }: { report: Report }) {
  const { person, down } = report;
  const open = !report.closed_at;
  const child = report.reason === "minor" || report.reason === "nudity" || (person?.adult === false && report.reason === "unsafe");
  return (
    <article>
      <h3 className="font-medium">{report.reason ? REASONS[report.reason] : "No reason given"}</h3>
      <p>
        {nameOf(report.reporter)}
        <About person={report.reporter} /> reported {what[report.kind]} by{" "}
        {person && !person.left ? (
          <Link href={`/u/${person.username}`} className="underline">
            {nameOf(person)}
          </Link>
        ) : (
          nameOf(person)
        )}
        <About person={person} />, <PostTimestamp iso={report.created_at} />
      </p>

      {report.reason === "minor" || report.reason === "nudity" ? (
        <div className="mt-3 border-l-2 border-alert bg-wash px-3 py-3">
          <p>
            If this shows a child being sexually exploited, don&apos;t copy it, don&apos;t send it to anyone, and
            don&apos;t keep looking at it. Report it first, then press Keep for a year, then take it down.
          </p>
          <a href={CYBERTIP} target="_blank" rel="noreferrer" className="btn btn-main mt-3">
            Go to report.cybertip.org
          </a>
          {report.reason === "nudity" && open ? (
            <p className="mt-3">
              If it&apos;s a private picture shared without that person&apos;s okay, US law says it has to come down
              within 48 hours of being asked: by{" "}
              <PostTimestamp iso={new Date(Date.parse(report.created_at) + 48 * 3600_000).toISOString()} style="full" />.
            </p>
          ) : null}
        </div>
      ) : null}

      {report.details ? <p className="mt-2 break-words">They added: {report.details}</p> : null}
      {report.said ? (
        <blockquote className="mt-2 whitespace-pre-line break-words border-l-2 border-tab pl-3">{report.said}</blockquote>
      ) : null}
      <Files files={report.shown} covered={child} />
      {report.kind === "slip" && open && report.kept ? <Around id={report.id} lookedAt={report.looked_at} /> : null}

      {report.cleared ? (
        <p className="mt-2 text-muted">The copy that was set aside has been cleared.</p>
      ) : (
        <>
          {report.gone && !down ? (
            <p className="mt-2 text-muted">They&apos;ve deleted it since. What you see here is the copy that was set aside.</p>
          ) : null}
          {!report.kept ? (
            <p className="mt-2 text-muted">It was gone before a copy could be set aside.</p>
          ) : report.files.some((file) => !file.copied && !file.missing) ? (
            <p className="mt-2 text-muted">Its files are still being copied. Look again in a minute.</p>
          ) : null}
        </>
      )}

      {open ? (
        <Answer id={report.id} canTakeDown={report.kind !== "person" && !report.gone} reason={report.reason} />
      ) : (
        <p className="mt-3">
          {decided(report)} <PostTimestamp iso={report.closed_at!} />
        </p>
      )}
      {down?.reply ? (
        <div className="mt-3 border-l-2 border-tab pl-3">
          <p className="text-muted">{nameOf(person)} wrote back:</p>
          <p className="whitespace-pre-line break-words">{down.reply}</p>
        </div>
      ) : null}
      {down && !down.back_at && !down.erased_at ? (
        <PutBack id={report.id} waiting={down.waiting} at={down.at} held={Boolean(report.keep_until)} told={down.told} />
      ) : null}

      <div className="mt-3 flex flex-wrap items-start gap-2">
        {person && !person.left && !person.closed ? <AccountTool id={report.id} name={nameOf(person)} /> : null}
        {report.kept && !report.cleared ? <KeepYear id={report.id} until={report.keep_until} /> : null}
      </div>
      <NoteBox id={report.id} note={report.note} />
    </article>
  );
}
