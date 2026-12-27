import Link from "next/link";
import { Icon } from "@/app/components/Icon";
import { monthName, nextMonth } from "@/lib/months";
import type { Catalog } from "@/types/database";

/** The things you make with friends, on your own profile. */
export function Together({
  pages,
  month,
  lastMonth,
  friendships,
}: {
  pages: number;
  month: string;
  lastMonth: string;
  friendships: Catalog[];
}) {
  const row = "flex min-h-14 items-center gap-3 border-b border-line px-3 py-2 hover:bg-wash";
  return (
    <section aria-label="With friends" className="mt-4 border-t border-line">
      <Link href="/pages" className={row}>
        <Icon name="page" />
        <span className="flex-1 font-medium">Missing Pages</span>
        <span className="text-muted">{pages} of 12 filled</span>
      </Link>
      <Link href={`/issue/${month}`} className={row}>
        <Icon name="issue" />
        <span className="flex-1 font-medium">{monthName(month)} issue</span>
        <span className="text-muted">Out {monthName(nextMonth(month))} 1</span>
      </Link>
      <Link href={`/issue/${lastMonth}`} className={row}>
        <Icon name="issue" filled />
        <span className="flex-1 font-medium">{monthName(lastMonth)} issue</span>
        <span className="text-muted">Out now</span>
      </Link>
      {friendships.map((page) => (
        <Link key={page.id} href={`/catalog/${page.id}`} className={row}>
          <Icon name="pair" filled />
          <span className="min-w-0 flex-1 truncate font-medium">{page.title}</span>
          <span className="text-muted">Friendship page</span>
        </Link>
      ))}
      <Link href="/kept" className={row}>
        <Icon name="keep" />
        <span className="flex-1 font-medium">Kept cards</span>
        <span className="text-muted">Only you see these</span>
      </Link>
      <Link href="/friendship/new" className={row}>
        <Icon name="pair" />
        <span className="flex-1">Start a friendship page</span>
      </Link>
    </section>
  );
}
