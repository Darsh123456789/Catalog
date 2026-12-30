import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getReports, moderator, ReportCard } from "@/app/(app)/reports/ReportCard";
import { Icon } from "@/app/components/Icon";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { isUuid } from "@/lib/ids";

export const metadata: Metadata = { title: "Report" };

export default function ReportPage({ params }: PageProps<"/reports/[id]">) {
  return (
    <Narrow>
      <PageTitle>Report</PageTitle>
      <div className="px-3 md:px-0">
        <Suspense fallback={<Loading />}>
          <OneReport params={params} />
        </Suspense>
        <Link href="/reports?show=closed" className="mt-4 flex min-h-11 w-fit items-center gap-1 text-muted hover:underline">
          <Icon name="left" className="size-4" />
          All closed reports
        </Link>
      </div>
    </Narrow>
  );
}

async function OneReport({ params }: Pick<PageProps<"/reports/[id]">, "params">) {
  const { id } = await params;
  const supabase = await moderator();
  if (!isUuid(id)) notFound();
  const [report] = await getReports(supabase, { id });
  if (!report) notFound();
  return <ReportCard report={report} />;
}
