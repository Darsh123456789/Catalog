"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CONTACT } from "@/lib/contact";
import { Tab } from "@/app/components/Tab";

const pages = [
  { href: "/rules", label: "Rules" },
  { href: "/privacy", label: "Privacy" },
  { href: "/support", label: "Support" },
  // The articles send people to Support, so they wait until there's someone to write to there.
  ...(CONTACT ? [{ href: "/help", label: "Help" }] : []),
];

export function InfoTabs() {
  const at = usePathname();
  return pages.map(({ href, label }) => (
    <Link key={href} href={href} aria-current={at.startsWith(href) ? "page" : undefined} className="flex h-11 items-end">
      <Tab size="md" tone={at.startsWith(href) ? "tab" : "quiet"}>
        {label}
      </Tab>
    </Link>
  ));
}
