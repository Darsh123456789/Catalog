"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon, type IconName } from "@/app/components/Icon";

/** One line in Settings: what it's for, in plain words. It opens in place. */
export function Fold({ id, icon, title, about, children }: { id: string; icon: IconName; title: string; about: string; children: ReactNode }) {
  const fold = useRef<HTMLDetailsElement>(null);
  // A link such as /settings#streak opens its own line.
  useEffect(() => {
    const look = () => {
      if (location.hash !== `#${id}` || !fold.current) return;
      fold.current.open = true;
      fold.current.scrollIntoView({ block: "start" });
    };
    look();
    addEventListener("hashchange", look);
    return () => removeEventListener("hashchange", look);
  }, [id]);
  return (
    <details ref={fold} id={id} className="fold group/fold scroll-mt-[calc(var(--above-page)+0.5rem)] border-b border-line">
      <summary className="flex min-h-[68px] cursor-pointer list-none items-center gap-3.5 px-3 py-2.5 hover:bg-wash md:px-2">
        <Icon name={icon} className="size-[22px]" />
        <span className="min-w-0 flex-1 leading-snug">
          <span className="block font-medium">{title}</span>
          <span className="block text-[14px] text-muted">{about}</span>
        </span>
        <Icon name="down" className="size-[18px] text-muted transition-transform duration-200 group-open/fold:rotate-180" />
      </summary>
      <div className="px-3 pb-7 pt-3 md:pl-[46px] md:pr-2">{children}</div>
    </details>
  );
}
