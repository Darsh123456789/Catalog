import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { InstagramImport } from "@/app/components/InstagramImport";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { requireMember } from "@/lib/member";

export const metadata: Metadata = { title: "Import from Instagram" };

export default function ImportPage({ searchParams }: PageProps<"/import">) {
  return (
    <Narrow>
      <PageTitle>Bring your Instagram photos</PageTitle>
      <Suspense fallback={<Loading />}>
        <Importer searchParams={searchParams} />
      </Suspense>
    </Narrow>
  );
}

async function Importer({ searchParams }: { searchParams: PageProps<"/import">["searchParams"] }) {
  const { userId } = await requireMember();
  const isNew = (await searchParams).new === "1";
  return (
    <div className="px-3 md:px-0">
      <p>Your posts keep their dates and captions, and go into a catalog called Instagram.</p>
      <h2 className="mb-2 mt-6 subtitle">First, get your file from Instagram</h2>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 marker:font-bold">
        <li>
          Open{" "}
          <a href="https://accountscenter.instagram.com/info_and_permissions/" target="_blank" rel="noreferrer" className="link">
            Your information and permissions
          </a>{" "}
          and choose to export your information to your device.
        </li>
        <li>Include Posts, set the date range to All time and the format to JSON.</li>
        <li>Instagram emails you when it&apos;s ready. Download the ZIP file and leave it zipped.</li>
      </ol>
      <h2 className="mb-2 mt-6 subtitle">Then add it here</h2>
      <InstagramImport userId={userId} />
      {isNew ? (
        <p className="mt-8">
          <Link href="/friends" className="link">
            Skip for now
          </Link>{" "}
          <span className="text-muted">You can do this later in Settings.</span>
        </p>
      ) : null}
    </div>
  );
}
