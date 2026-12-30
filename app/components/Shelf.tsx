"use client";

import Link from "next/link";
import { useState } from "react";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import type { Color } from "@/lib/look";
import { Tab } from "@/app/components/Tab";

export type ShelfItem = {
  id: string;
  title: string;
  meta: string;
  cover: string | null;
  sealedUntil: string | null;
  color: Color | null;
};

/** Catalogs in a drawer. Pull one and its cover slides open while the last one closes. */
export function Shelf({ items }: { items: ShelfItem[] }) {
  const [pulled, setPulled] = useState(() => items.find((item) => item.cover)?.id ?? null);
  return (
    <ul>
      {items.map((item, i) => {
        const open = pulled === item.id;
        const sealed = item.sealedUntil !== null;
        return (
          <li key={item.id} data-accent={item.color ?? undefined} className="relative">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setPulled(open ? null : item.id)}
              className="block w-full text-left"
            >
              <span
                className="flex h-8 items-end pr-2.5 lg:h-9"
                // Tabs step across the drawer, like the cut tabs of real dividers.
                style={{ paddingLeft: `calc(10px + ${i % 4} * 19%)` }}
              >
                <Tab tone={sealed ? "seal" : "tab"}>{item.title}</Tab>
              </span>
              <span
                className={`block overflow-hidden border-t-2 transition-[height] duration-[420ms] ease-drawer ${
                  sealed ? "border-seal bg-seal" : "border-tab bg-track"
                } ${open ? "h-[232px] md:h-80" : "h-12"}`}
              >
                {item.cover && !sealed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.cover} alt="" className="h-[230px] w-full object-cover md:h-80" />
                ) : null}
              </span>
            </button>
            <Link
              href={`/catalog/${item.id}`}
              className="absolute bottom-0 left-0 flex min-h-8 before:absolute before:inset-x-0 before:-top-3 before:bottom-0 before:content-[''] items-center gap-2 bg-paper pl-3 pr-2.5 text-[12.5px] hover:underline lg:text-[13.5px]"
            >
              {sealed ? (
                <span>
                  Sealed until <PostTimestamp iso={item.sealedUntil!} style="day" />
                </span>
              ) : (
                item.meta
              )}
              {open ? <span className="font-medium">Open</span> : null}
              <span className="sr-only">, {item.title}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
