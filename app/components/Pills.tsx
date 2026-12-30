import Link from "next/link";

/** Ways to narrow down a page. They scroll sideways when they don't fit. */
export function Pills({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string; on: boolean; count?: number }[];
}) {
  return (
    <nav aria-label={label} className="mb-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] md:px-0">
      {items.map(({ href, label, on, count }) => (
        <Link
          key={href}
          href={href}
          scroll={false}
          aria-current={on ? "page" : undefined}
          className={`flex h-11 shrink-0 items-center gap-1.5 px-3.5 transition-colors duration-200 ${
            on ? "bg-tab font-medium text-on-tab" : "bg-track hover:bg-line"
          }`}
        >
          {label}
          {count ? <span className="tabular-nums">{count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
