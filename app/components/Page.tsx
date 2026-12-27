import type { ReactNode } from "react";

/** Keeps text pages to a readable width. The Drawer uses the full space instead. */
export const Narrow = ({ children }: { children: ReactNode }) => (
  <div className="mx-auto w-full max-w-2xl md:px-6 md:pt-6">{children}</div>
);

export function PageTitle({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <header className="px-3 pb-4 pt-4 md:px-0 md:pt-0">
      <h1 className="title">{children}</h1>
      {note ? <p className="mt-1 text-muted">{note}</p> : null}
    </header>
  );
}

export function Loading() {
  return (
    <div role="status" className="animate-pulse">
      <span className="sr-only">Loading</span>
      <div className="flex h-[50px] items-center gap-2.5 px-3">
        <div className="size-[30px] rounded-full bg-track" />
        <div className="h-3 w-28 bg-track" />
      </div>
      <div className="aspect-[4/5] bg-track md:aspect-[3/2]" />
    </div>
  );
}
