import Link from "next/link";
import type { ReactNode } from "react";
import { Tab } from "@/app/components/Tab";

/** The front card in the drawer. On log in and sign up, its tabs switch between the two. */
export function AuthCard({
  title,
  other,
  children,
}: {
  title: string;
  other?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section className="bg-paper">
      <div className="flex items-end gap-1 pl-2.5">
        <h1 className="flex">
          <Tab size="md">{title}</Tab>
        </h1>
        {other ? (
          <Link href={other.href} className="flex h-11 items-end transition-opacity duration-200 hover:opacity-70">
            <Tab size="md" tone="quiet">
              {other.label}
            </Tab>
          </Link>
        ) : null}
      </div>
      <div className="border-t-2 border-tab px-3 pt-6 md:px-5">{children}</div>
    </section>
  );
}
