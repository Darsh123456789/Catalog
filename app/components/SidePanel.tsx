"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon } from "@/app/components/Icon";

/** The button in the corner of the Drawer, and what slides in from that side. */
export function SidePanel({ label, waiting, children }: { label: string; waiting: number; children: ReactNode }) {
  const panel = useRef<HTMLDialogElement>(null);
  // Next.js keeps a page alive after you leave it, so close this on the way out.
  useLayoutEffect(() => {
    const dialog = panel.current;
    return () => dialog?.close();
  }, []);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={waiting ? `${label}, ${waiting} waiting for you` : label}
        title={label}
        onClick={() => panel.current?.showModal()}
        className="absolute right-0 top-0 z-10 grid size-12 place-items-center bg-paper hover:bg-wash xl:fixed xl:right-3 xl:top-3"
      >
        <span className="relative">
          <Icon name="panel" className="size-6" />
          {waiting ? (
            <span className="absolute -right-2 -top-2 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-ink px-1 text-[11px] font-medium leading-none text-paper">
              {waiting}
            </span>
          ) : null}
        </span>
      </button>
      <dialog
        ref={panel}
        aria-label={label}
        className="side"
        onClick={(event) => {
          const target = event.target as Element;
          if (target === event.currentTarget || target.closest("a")) event.currentTarget.close();
        }}
      >
        <div className="flex h-full flex-col gap-8 overflow-y-auto px-5 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(1.1rem+env(safe-area-inset-top))]">
          <button type="button" aria-label="Close" onClick={() => panel.current?.close()} className="absolute right-3 top-[calc(0.6rem+env(safe-area-inset-top))] z-10 grid size-11 place-items-center bg-paper hover:bg-wash">
            <Icon name="close" className="size-5" />
          </button>
          {children}
        </div>
      </dialog>
    </>
  );
}
