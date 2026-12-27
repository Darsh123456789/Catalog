"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Icon } from "@/app/components/Icon";

const items = [
  { href: "/", label: "Drawer", icon: "drawer" },
  { href: "/booth", label: "Booth", icon: "booth" },
  { href: "/create", label: "Add", icon: "add" },
  { href: "/friends", label: "Regulars", icon: "regulars" },
  { href: "/notifications", label: "Notifications", icon: "bell" },
  { href: "/me", label: "You", icon: "you" },
] as const;

type Dots = { booths?: ReactNode; requests?: ReactNode; unread?: ReactNode };

export function NavLinks(dots: Dots) {
  return <Links pathname={usePathname()} {...dots} />;
}

export function Links({ pathname, requests, unread, booths }: { pathname?: string } & Dots) {
  return (
    <ul className="flex md:flex-col">
      {items.map(({ href, label, icon }) => {
        const current = pathname === href || (href === "/me" && pathname === "/settings") || (href === "/booth" && pathname?.startsWith("/booth/"));
        return (
          // The bell sits in the top bar on phones.
          <li key={href} className={`flex-1 md:block md:flex-none ${icon === "bell" ? "hidden" : ""}`}>
            <Link
              href={href}
              aria-current={current ? "page" : undefined}
              className={`flex h-[61px] flex-col items-center justify-center gap-px text-[11.5px] hover:bg-wash lg:h-[46px] lg:flex-row lg:justify-start lg:gap-3 lg:text-[15px] ${
                current ? "font-medium" : ""
              }`}
            >
              <span className="relative">
                <Icon name={icon} filled={current && icon !== "add" && icon !== "booth"} className="size-[25px]" />
                {icon === "regulars" ? requests : icon === "bell" ? unread : icon === "booth" ? booths : null}
              </span>
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
