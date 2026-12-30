import Link from "next/link";
import { Icon } from "@/app/components/Icon";
import { monthName, nextMonth } from "@/lib/months";
import type { Catalog } from "@/types/database";

/** The things you make with friends, on your own profile. */
export function Together({
  pages,
  month,
  lastMonth,
}: {
  pages: number;
  month: string;
  lastMonth: string;
}) {
  const row = "flex min-h-14 items-center gap-3 border-b border-line px-3 py-2 hover:bg-wash";
  return (
    <section aria-label="With regulars" className="mt-4 border-t border-line">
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
      <Link href="/kept" className={row}>
        <Icon name="keep" />
        <span className="flex-1 font-medium">Kept cards</span>
        <span className="text-muted">Only you see these</span>
      </Link>
    </section>
  );
}

/** Friendship pages, apart from the rest: each is a place you share with someone. */
export function FriendshipPages({ pages }: { pages: Catalog[] }) {
  return (
    <section aria-labelledby="friendship-pages" className="mt-6 px-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="friendship-pages" className="subtitle">
          Friendship pages
        </h2>
        <Link href="/friendship/new" className="link relative before:absolute before:-inset-3 before:content-['']">
          Start one
        </Link>
      </div>
      {pages.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {pages.map((page) => (
            <li key={page.id}>
              <Link href={`/catalog/${page.id}`} className="flex min-h-12 items-center gap-3 py-2 hover:bg-wash">
                <Icon name="pair" filled />
                <span className="min-w-0 flex-1 truncate font-medium">{page.title}</span>
                <Icon name="right" className="size-5 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">A page you and one of your regulars fill together, about the two of you.</p>
      )}
    </section>
  );
}
