import Link from "next/link";
import { Icon } from "@/app/components/Icon";
import { isSealed } from "@/lib/catalog";
import type { Catalog } from "@/types/database";

export function CatalogTabs({ catalogs }: { catalogs: Catalog[] }) {
  return (
    <ul className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
      {catalogs.map((catalog) => {
        const sealed = isSealed(catalog);
        return (
          <li key={catalog.id}>
            <Link
              href={`/catalog/${catalog.id}`}
              className={`group flex border-b-2 ${sealed ? "border-ink" : "border-tab"}`}
            >
              <span
                className={`divider-tab text-base ${
                  sealed ? "bg-ink text-white" : "group-hover:bg-tab-deep"
                }`}
              >
                {sealed ? <Icon name="lock" className="-mt-1 mr-1.5 inline size-4" /> : null}
                {catalog.title}
                {sealed ? <span className="sr-only"> (sealed)</span> : null}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
