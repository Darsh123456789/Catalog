import type { Metadata } from "next";
import { after } from "next/server";
import { Suspense } from "react";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { Pills } from "@/app/components/Pills";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { Reopen } from "@/app/(app)/reports/Tools";
import { getReports, moderator, ReportCard, ReportLine } from "@/app/(app)/reports/ReportCard";
import { runErrands } from "@/lib/kept";
import { displayName } from "@/lib/people";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage({ searchParams }: PageProps<"/reports">) {
  return (
    <Narrow>
      <PageTitle note="The most serious first, then the oldest. The people involved can't see this page.">Reports</PageTitle>
      <Suspense fallback={<Loading />}>
        <Reports searchParams={searchParams} />
      </Suspense>
    </Narrow>
  );
}

type ClosedAccount = { id: string; username: string; full_name: string | null; closed_at: string };

async function Reports({ searchParams }: Pick<PageProps<"/reports">, "searchParams">) {
  const supabase = await moderator();
  const closed = (await searchParams).show === "closed";
  const [reports, replies, { data: accounts }, { data: works }, { data: pass }] = await Promise.all([
    getReports(supabase, { show: closed ? "closed" : "open" }),
    closed ? [] : getReports(supabase, { show: "replies" }),
    supabase.rpc("closed_accounts"),
    supabase.rpc("closing_works"),
    supabase.rpc("start_errands"),
  ]);
  // Anything still waiting to be copied or erased gets another try.
  if (typeof pass === "string") after(() => runErrands(pass).catch(() => {}));
  const shut = (accounts ?? []) as ClosedAccount[];
  return (
    <>
      <Pills
        label="Which reports"
        items={[
          { href: "/reports", label: "Open", on: !closed },
          { href: "/reports?show=closed", label: "Closed", on: closed },
        ]}
      />
      {works === false ? (
        <p role="alert" className="mx-3 mb-4 bg-wash px-3 py-3 md:mx-0">
          Closing an account isn&apos;t switched on yet, so it wouldn&apos;t end their visit right away. Run
          the latest database script again in Supabase.
        </p>
      ) : null}
      {replies.length ? (
        <section className="mb-6">
          <h2 className="subtitle px-3 pb-1.5 md:px-0">Wrote back</h2>
          <ul className="divide-y divide-line border-t-2 border-tab">
            {replies.map((report) => (
              <li key={report.id} className="px-3 py-5 md:px-0">
                <ReportCard report={report} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {closed ? (
        reports.length ? (
          <ul className="border-t-2 border-tab">
            {reports.map((report) => (
              <li key={report.id}>
                <ReportLine report={report} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 text-muted md:px-0">None yet. Reports show up here once you&apos;ve answered them.</p>
        )
      ) : reports.length ? (
        <section>
          <h2 className={replies.length ? "subtitle px-3 pb-1.5 md:px-0" : "sr-only"}>To look at</h2>
          <ul className="divide-y divide-line border-t-2 border-tab">
            {reports.map((report) => (
              <li key={report.id} className="px-3 py-5 md:px-0">
                <ReportCard report={report} />
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="px-3 text-muted md:px-0">Nothing to look at. All clear.</p>
      )}
      {shut.length ? (
        <section className="mt-8">
          <h2 className="subtitle px-3 pb-1.5 md:px-0">Closed accounts</h2>
          <ul className="border-t-2 border-tab">
            {shut.map((person) => (
              <li key={person.id} className="flex min-h-[60px] flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-3 py-2 md:px-0">
                <span className="min-w-0 leading-snug">
                  <span className="block break-words font-medium">{displayName(person)}</span>
                  <span className="block text-muted">
                    @{person.username}, closed <PostTimestamp iso={person.closed_at} />
                  </span>
                </span>
                <Reopen id={person.id} name={displayName(person)} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
