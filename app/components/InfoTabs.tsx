"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Tab } from "@/app/components/Tab";

const pages = [
  { href: "/rules", label: "Rules" },
  { href: "/privacy", label: "Privacy" },
  { href: "/support", label: "Support" },
];

export function InfoTabs() {
  const at = usePathname();
  return pages.map(({ href, label }) => (
    <Link key={href} href={href} aria-current={at === href ? "page" : undefined} className="flex h-11 items-end">
      <Tab size="md" tone={at === href ? "tab" : "quiet"}>
        {label}
      </Tab>
    </Link>
  ));
}
