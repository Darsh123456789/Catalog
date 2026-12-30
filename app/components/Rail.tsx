import Link from "next/link";
import { Avatar } from "@/app/components/Avatar";
import { FriendButton } from "@/app/components/FriendButton";
import { Icon } from "@/app/components/Icon";
import { SidePanel } from "@/app/components/SidePanel";
import { Tab } from "@/app/components/Tab";
import { getMyCatalogs } from "@/lib/catalogs";
import { startMember } from "@/lib/member";
import { displayName, getFriendships } from "@/lib/people";
import { PROFILE_COLUMNS } from "@/lib/posts";
import type { Profile } from "@/types/database";

/** Behind the button in the corner of the Drawer: your catalogs, and people waiting on you. */
export async function Rail() {
  const { supabase, userId, ready } = await startMember();
  const [friendships, { mine, joined, invited }] = await Promise.all([
    getFriendships(supabase, userId),
    getMyCatalogs(supabase, userId),
    ready,
  ]);
  const waiting = [...friendships].filter(([, kind]) => kind === "received" || kind === "requested").slice(0, 3);
  const { data } = waiting.length
    ? await supabase.from("profiles").select(PROFILE_COLUMNS).in("id", waiting.map(([id]) => id))
    : { data: [] };
  const people = (data ?? []) as Profile[];
  const catalogs = [...mine, ...joined].slice(0, 12);

  return (
    <SidePanel label="Your catalogs" waiting={people.length + invited.length}>
      <section>
        <h2 className="subtitle mb-2">Your catalogs</h2>
        {invited.map((catalog) => (
          <Link key={catalog.id} href={`/catalog/${catalog.id}`} className="mb-2 block bg-wash px-3 py-2.5 hover:bg-track">
            You&apos;re invited to <span className="font-medium">{catalog.title}</span>
          </Link>
        ))}
        <ul>
          {catalogs.map((catalog, i) => (
            <li key={catalog.id}>
              <Link href={`/catalog/${catalog.id}`} className="group block">
                <span className="flex h-8 items-end" style={{ paddingLeft: `${(i % 3) * 22 + 2}%` }}>
                  <span data-accent={catalog.color ?? undefined} className="min-w-0">
                    <Tab>{catalog.title}</Tab>
                  </span>
                </span>
                <span className="block h-2.5 border-t-2 border-tab bg-track transition-[height] duration-200 ease-drawer group-hover:h-4" />
              </Link>
            </li>
          ))}
        </ul>
        <Link href="/catalog/new" className="mt-1 flex min-h-11 items-center gap-2 hover:underline">
          <Icon name="add" className="size-5" />
          New catalog
        </Link>
      </section>
      {people.length ? (
        <section>
          <h2 className="subtitle mb-1">Added you</h2>
          <ul>
            {people.map((person) => (
              <li key={person.id} className="border-b border-line py-3">
                <Link href={`/u/${person.username}`} className="mb-2 flex items-center gap-2.5 hover:underline">
                  <Avatar person={person} />
                  <span className="truncate font-medium">{displayName(person)}</span>
                </Link>
                <FriendButton personId={person.id} name={displayName(person)} friendship={friendships.get(person.id)!} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h2 className="subtitle mb-1">Made together</h2>
        {(
          [
            ["/pages", "page", "Missing Pages"],
            ["/kept", "keep", "Kept cards"],
            ["/pass/new", "camera", "Pass the Camera"],
          ] as const
        ).map(([href, icon, label]) => (
          <Link key={href} href={href} className="flex min-h-11 items-center gap-2.5 border-b border-line hover:bg-wash">
            <Icon name={icon} className="size-5" />
            {label}
          </Link>
        ))}
      </section>
    </SidePanel>
  );
}
