"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Icon } from "@/app/components/Icon";

const items = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/create", label: "Post", icon: "post" },
  { href: "/friends", label: "Friends", icon: "friends" },
  { href: "/notifications", label: "Notifications", icon: "bell" },
  { href: "/me", label: "You", icon: "you" },
] as const;

type Badges = { requests?: ReactNode; unread?: ReactNode };

export function NavLinks(badges: Badges) {
  return <Links pathname={usePathname()} {...badges} />;
}

export function Links({ pathname, requests, unread }: { pathname?: string } & Badges) {
  return (
    <ul className="flex md:flex-col md:gap-1">
      {items.map(({ href, label, icon }) => {
        const current = pathname === href;
        const isPost = icon === "post";
        return (
          <li key={href} className={`flex-1 md:block md:flex-none ${icon === "bell" ? "hidden" : ""}`}>
            <Link
              href={href}
              aria-current={current ? "page" : undefined}
              className={`flex h-16 flex-col items-center justify-center gap-0.5 text-xs md:rounded-lg lg:h-12 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-base ${
                current ? "font-bold" : "font-medium"
              } ${isPost ? "md:bg-tab md:font-semibold md:hover:bg-tab-deep" : "md:hover:bg-wash"}`}
            >
              <span
                className={`relative ${isPost ? "rounded-lg bg-tab px-3 py-0.5 md:bg-transparent md:p-0" : ""}`}
              >
                <Icon name={icon} filled={current && !isPost} />
                {icon === "friends" ? requests : icon === "bell" ? unread : null}
              </span>
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
