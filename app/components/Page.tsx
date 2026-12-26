import type { ReactNode } from "react";

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="mb-5 px-4 text-3xl font-extrabold tracking-tight md:px-0">{children}</h1>;
}

export function Loading() {
  return (
    <div role="status" className="animate-pulse px-4 md:px-0">
      <span className="sr-only">Loading</span>
      <div className="mb-3 flex items-center gap-3">
        <div className="size-10 rounded-full bg-wash" />
        <div className="h-4 w-36 rounded bg-wash" />
      </div>
      <div className="aspect-[4/3] rounded-lg bg-wash" />
    </div>
  );
}
