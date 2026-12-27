"use client";

import { useLayoutEffect, type ReactNode, type RefObject } from "react";
import { Tab } from "@/app/components/Tab";

/** A panel that rises from the bottom, under its own tab. Escape or a tap outside closes it. */
export function Sheet({
  label,
  sheet,
  onClose,
  children,
}: {
  label: string;
  sheet: RefObject<HTMLDialogElement | null>;
  onClose?: () => void;
  children: ReactNode;
}) {
  // Next.js keeps a page alive after you leave it. A sheet left open there would
  // block every tap on the next page, so close it on the way out.
  useLayoutEffect(() => {
    const dialog = sheet.current;
    return () => dialog?.close();
  }, [sheet]);

  return (
    <dialog
      ref={sheet}
      aria-label={label}
      onClose={onClose}
      onClick={(event) => {
        const target = event.target as Element;
        if (target === event.currentTarget || target.closest("a")) event.currentTarget.close();
      }}
      className="sheet"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <div className="flex justify-between pl-2.5" onClick={() => sheet.current?.close()}>
          <Tab size="md" tone="paper">
            {label}
          </Tab>
        </div>
        <div className="flex min-h-0 flex-col bg-paper pb-[env(safe-area-inset-bottom)]">{children}</div>
      </div>
    </dialog>
  );
}
