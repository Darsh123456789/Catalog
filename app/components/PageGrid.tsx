"use client";

import { useRef, useState, useTransition } from "react";
import { openPage, removePage, sharePage } from "@/app/actions/pages";
import { Icon } from "@/app/components/Icon";
import { Sheet } from "@/app/components/Sheet";
import type { FormState, MissingPage } from "@/types/database";

type Page = MissingPage & { url: string | null; from: string };

export function PageGrid({ pages, canOpen }: { pages: Page[]; canOpen: boolean }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<string>();
  const [justOpened, setJustOpened] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const page = pages.find((item) => item.id === chosen);
  const blanks = Math.max(0, 12 - pages.length);

  const run = (action: () => Promise<FormState>, close = false) =>
    start(async () => {
      const result = await action();
      setError(result.error);
      if (close && !result.error) sheet.current?.close();
    });

  function tap(item: Page) {
    setError(undefined);
    setChosen(item.id);
    if (item.is_open || !canOpen) {
      sheet.current?.showModal();
      return;
    }
    setJustOpened(item.id);
    run(() => openPage(item.id));
  }

  return (
    <>
      <ul className="grid grid-cols-3 gap-0.5 sm:grid-cols-4">
        {pages.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              disabled={pending}
              onClick={() => tap(item)}
              className={`relative block aspect-[4/5] w-full overflow-hidden text-left ${
                item.url ? "bg-wash" : "bg-seal text-white"
              }`}
            >
              {item.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.url}
                  alt={item.caption || `Photo from ${item.from}`}
                  className={`size-full object-cover ${justOpened === item.id ? "unseal" : ""}`}
                />
              ) : (
                <span className="flex size-full flex-col justify-between p-2.5">
                  <Icon name="lock" className="size-6 text-tab" />
                  <span>
                    <span className="sr-only">Sealed page </span>
                    From {item.from}
                  </span>
                </span>
              )}
              {item.shared ? (
                <span className="absolute right-0 top-0 bg-tab px-1.5 text-[12.5px] text-on-tab">Shared</span>
              ) : null}
            </button>
          </li>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <li
            key={i}
            aria-hidden="true"
            className="grid aspect-[4/5] place-items-center border border-dashed border-line text-[25px] font-light text-muted"
          >
            {pages.length + i + 1}
          </li>
        ))}
      </ul>
      {blanks ? <p className="sr-only">{blanks} pages are still blank.</p> : null}
      {error && !page ? (
        <p role="alert" className="px-3 pt-3 text-alert">
          {error}
        </p>
      ) : null}

      <Sheet label={page?.is_open ? "This page" : "Sealed"} sheet={sheet}>
        {page?.is_open ? (
          <>
            {page.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={page.url}
                alt={page.caption || `Photo from ${page.from}`}
                className="max-h-[50dvh] w-full bg-wash object-contain"
              />
            ) : null}
            <p className="whitespace-pre-line break-words px-3 py-3">
              {page.caption ? `${page.caption} ` : ""}
              <span className="text-muted">From {page.from}</span>
            </p>
            <button
              type="button"
              disabled={pending}
              className="min-h-12 border-t border-line px-3 text-left hover:bg-wash"
              onClick={() => run(() => sharePage(page.id, !page.shared))}
            >
              {page.shared ? "Stop showing it to regulars" : "Show it to my regulars"}
            </button>
          </>
        ) : page ? (
          <p className="px-3 py-5">
            {page.from} filled this one. Fill a page for any regular to open it, or wait for the end of
            the month.
          </p>
        ) : null}
        {page ? (
          <button
            type="button"
            disabled={pending}
            className="min-h-12 border-t border-line px-3 text-left text-alert hover:bg-wash"
            onClick={() => run(() => removePage(page.id), true)}
          >
            Remove this page for good
          </button>
        ) : null}
        {error ? (
          <p role="alert" className="px-3 pb-3 text-alert">
            {error}
          </p>
        ) : null}
      </Sheet>
    </>
  );
}
