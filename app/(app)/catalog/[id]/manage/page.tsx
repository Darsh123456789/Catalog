import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/app/components/Avatar";
import { EditCatalogForm, MemberButton } from "@/app/components/CatalogForms";
import { TakeApart } from "@/app/components/FatePicker";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { CATALOG_COLUMNS, isSealed } from "@/lib/catalog";
import { isUuid } from "@/lib/ids";
import { requireMember } from "@/lib/member";
import { displayName, getFriends } from "@/lib/people";
import { getSortCards, PROFILE_COLUMNS } from "@/lib/posts";
import type { Catalog, Profile } from "@/types/database";

export const metadata: Metadata = { title: "Edit catalog" };

export default function ManagePage({ params }: PageProps<"/catalog/[id]/manage">) {
  return (
    <Narrow>
      <PageTitle>Edit catalog</PageTitle>
      <Suspense fallback={<Loading as="form" />}>
        <Manage params={params} />
      </Suspense>
    </Narrow>
  );
}

async function Manage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, userId } = await requireMember();
  if (!isUuid(id)) notFound();
  const [{ data: catalog }, { data: members }, friends] = await Promise.all([
    supabase.from("catalogs").select(CATALOG_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("catalog_members").select("user_id, status").eq("catalog_id", id).order("created_at"),
    getFriends(supabase, userId),
  ]);
  if (!catalog || catalog.kind === "pass") notFound();
  const isOwner = catalog.user_id === userId;
  const joined = (members ?? []).some((m) => m.user_id === userId && m.status === "joined");
  if (!isOwner && !(catalog.kind === "friendship" && joined)) notFound();
  const status = new Map((members ?? []).map((m) => [m.user_id as string, m.status as string]));
  const { data } = await supabase.from("profiles").select(PROFILE_COLUMNS).in("id", [...status.keys()]);
  const inside = (data ?? []) as Profile[];
  const { data: mine } = isOwner
    ? await supabase
        .from("posts")
        .select("id, caption")
        .eq("catalog_id", id)
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
    : { data: [] };
  const cards = await getSortCards(supabase, userId, mine ?? []);
  const outside = friends.filter((friend) => !status.has(friend.id) && friend.id !== catalog.user_id);

  const row = (person: Profile, mode: "invite" | "remove") => (
    <li key={person.id} className="flex items-center gap-3">
      <Avatar person={person} />
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block truncate font-bold">{displayName(person)}</span>
        {status.get(person.id) === "invited" ? (
          <span className="block text-sm text-muted">Hasn&apos;t answered yet</span>
        ) : null}
      </span>
      {mode === "invite" || isOwner ? (
        <MemberButton catalogId={id} personId={person.id} name={displayName(person)} mode={mode} />
      ) : null}
    </li>
  );

  return (
    <div className="flex flex-col gap-9 px-3 md:px-0">
      {isOwner ? <EditCatalogForm catalog={catalog as Catalog} /> : null}
      {inside.length ? (
        <section>
          <h2 className="subtitle mb-3">People inside</h2>
          <ul className="flex flex-col gap-3">{inside.map((person) => row(person, "remove"))}</ul>
        </section>
      ) : null}
      <section>
        <h2 className="subtitle mb-3">Invite regulars</h2>
        {outside.length ? (
          <ul className="flex flex-col gap-3">{outside.map((person) => row(person, "invite"))}</ul>
        ) : (
          <p className="text-muted">
            {friends.length ? "All your regulars are already here." : "Add some regulars first."}
          </p>
        )}
      </section>
      <div className="flex flex-wrap items-start gap-2 border-t border-line pt-6">
        <Link href={`/catalog/${id}`} className="btn btn-quiet">
          Back to catalog
        </Link>
        {isOwner ? (
          <TakeApart
            catalogId={id}
            cards={cards}
            others={inside.length > 0}
            hidden={catalog.is_private || isSealed(catalog)}
          />
        ) : null}
      </div>
    </div>
  );
}
