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

/** Shaped like what's coming, so nothing jumps when it does. Waits a moment first: most pages are quicker than that. */
export function Loading({ as = "card" }: { as?: "card" | "rows" | "form" }) {
  return (
    <div role="status" className="loading">
      <span className="sr-only">Loading</span>
      <div className="animate-pulse">
        {as === "card" ? <CardShape /> : Array.from({ length: 5 }, (_, i) => (as === "rows" ? <RowShape key={i} /> : <FieldShape key={i} />))}
      </div>
    </div>
  );
}

const RowShape = () => (
  <div className="flex h-[66px] items-center gap-3 px-3">
    <div className="size-[42px] rounded-full bg-track" />
    <div className="flex flex-col gap-2">
      <div className="h-3 w-28 bg-track" />
      <div className="h-3 w-44 bg-track" />
    </div>
  </div>
);

const FieldShape = () => (
  <div className="px-3 pb-4 md:px-0">
    <div className="mb-2 h-3 w-20 bg-track" />
    <div className="h-11 bg-track" />
  </div>
);

function CardShape() {
  return (
    <div>
      <div className="flex h-[50px] items-center gap-2.5 px-3">
        <div className="size-[30px] rounded-full bg-track" />
        <div className="h-3 w-28 bg-track" />
      </div>
      <div className="aspect-[4/5] bg-track md:aspect-[3/2]" />
    </div>
  );
}
