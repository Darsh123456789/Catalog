import { Suspense } from "react";
import { Feed } from "@/app/components/Feed";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-8">
      <h1 className="sr-only">Friend feed</h1>
      <Suspense fallback={<FeedSkeleton />}>
        <Feed />
      </Suspense>
    </main>
  );
}

function FeedSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <div className="h-[28rem] animate-pulse rounded-2xl bg-stone-200/70" />
      <div className="h-[28rem] animate-pulse rounded-2xl bg-stone-200/70" />
    </div>
  );
}
