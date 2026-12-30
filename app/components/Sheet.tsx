"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { Tab } from "@/app/components/Tab";

/** Moves the sheet with a finger, or hands it back to its own transition. */
function slide(dialog: HTMLElement, distance: number | null) {
  dialog.style.transition = distance === null ? "" : "none";
  dialog.style.transform = distance === null ? "" : `translateY(${Math.max(0, distance)}px)`;
}

/** A panel that rises from the bottom, under its own tab. Drag it down, tap outside or press Escape to close it. */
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
  const grab = useRef<number | null>(null);
  // Next.js keeps a page alive after you leave it. A sheet left open there would
  // block every tap on the next page, so close it on the way out.
  useLayoutEffect(() => {
    const dialog = sheet.current;
    return () => dialog?.close();
  }, [sheet]);

  // Going from one view to the next takes away the button that was pressed, and a screen
  // reader would be left with nothing. This puts it at the start of the new view.
  useEffect(() => {
    if (sheet.current?.open && document.activeElement === document.body) sheet.current.focus();
  });

  // Drag the tab down to put a sheet away, or tap it. Let go early and it springs back.
  function release(end: number | null) {
    const dialog = sheet.current;
    const start = grab.current;
    grab.current = null;
    if (!dialog || start === null) return;
    slide(dialog, null);
    const moved = end === null ? null : end - start;
    if (moved !== null && (moved > 80 || Math.abs(moved) < 4)) dialog.close();
  }

  return (
    <dialog
      ref={sheet}
      tabIndex={-1}
      aria-label={label}
      onClose={onClose}
      onClick={(event) => {
        const target = event.target as Element;
        if (target === event.currentTarget || target.closest("a")) event.currentTarget.close();
      }}
      className="sheet outline-none"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <div
          className="flex touch-none cursor-grab pl-2.5 active:cursor-grabbing"
          onPointerDown={(event) => {
            grab.current = event.clientY;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const dialog = sheet.current;
            if (grab.current === null || !dialog) return;
            slide(dialog, event.clientY - grab.current);
          }}
          onPointerUp={(event) => release(event.clientY)}
          onPointerCancel={() => release(null)}
        >
          <Tab size="md" tone="paper">
            {label}
          </Tab>
        </div>
        <div className="flex min-h-0 flex-col bg-paper pb-[env(safe-area-inset-bottom)]">
          {children}
          {/* Dragging and tapping outside don't work with a screen reader. Phones have no Escape key either. */}
          <button
            type="button"
            onClick={() => sheet.current?.close()}
            className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:right-2 focus-visible:top-0 focus-visible:h-8 focus-visible:bg-paper focus-visible:px-3 focus-visible:-outline-offset-2"
          >
            Close
          </button>
        </div>
      </div>
    </dialog>
  );
}
