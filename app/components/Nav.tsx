"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/app/components/Icon";
import { buzz } from "@/lib/haptics";

const items = [
  { href: "/", label: "Drawer", icon: "drawer" },
  { href: "/booth", label: "Booth", icon: "booth" },
  { href: "/create", label: "Post", icon: "add" },
  { href: "/friends", label: "Regulars", icon: "regulars" },
  { href: "/notifications", label: "Notifications", icon: "bell" },
  { href: "/me", label: "You", icon: "you" },
] as const;

type Dots = { booths?: ReactNode; requests?: ReactNode; unread?: ReactNode };

export function NavLinks(dots: Dots) {
  return <Links pathname={usePathname()} {...dots} />;
}

/** Lights up the moment you tap, before the page has arrived. */
function NavIcon({ name, current }: { name: IconName; current: boolean }) {
  const { pending } = useLinkStatus();
  const on = current || pending;
  return (
    <span className={`block transition-transform duration-200 ease-out group-active:scale-90 ${pending ? "-translate-y-0.5" : ""}`}>
      <Icon name={name} filled={on && name !== "add" && name !== "booth"} className="size-[25px]" />
    </span>
  );
}

export function Links({ pathname, requests, unread, booths }: { pathname?: string } & Dots) {
  const isAt = (href: string) =>
    pathname === href ||
    (href === "/me" && pathname === "/settings") ||
    (href === "/booth" && Boolean(pathname?.startsWith("/booth/")));
  const here = items.findIndex(({ href }) => isAt(href));
  return (
    <ul className="flex md:flex-col">
      {items.map(({ href, label, icon }, i) => {
        const current = isAt(href);
        return (
          // The bell sits in the top bar on phones.
          <li key={href} className={`flex-1 md:block md:flex-none ${icon === "bell" ? "hidden" : ""}`}>
            <Link
              href={href}
              aria-current={current ? "page" : undefined}
              transitionTypes={here < 0 || here === i ? undefined : [i > here ? "to-right" : "to-left"]}
              onClick={() => buzz()}
              className={`group flex h-[61px] flex-col items-center justify-center gap-px text-[11.5px] hover:bg-wash lg:h-[46px] lg:flex-row lg:justify-start lg:gap-3 lg:text-[15px] ${
                current ? "font-medium" : ""
              }`}
            >
              <span className="relative">
                <NavIcon name={icon} current={current} />
                {icon === "regulars" ? requests : icon === "bell" && !current ? unread : icon === "booth" ? booths : null}
              </span>
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
