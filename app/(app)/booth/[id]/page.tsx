import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BoothList } from "@/app/components/BoothList";
import { Conversation } from "@/app/components/Conversation";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { AskCard } from "@/app/components/young/AskCard";
import { getBoothAsks } from "@/app/components/young/asks";
import { getBooths, getSharedCards, getSlips, type Table } from "@/lib/booth";
import { isUuid } from "@/lib/ids";
import { requireMember } from "@/lib/member";
import { getFriends } from "@/lib/people";
import { PROFILE_COLUMNS } from "@/lib/posts";
import type { Profile } from "@/types/database";

export const metadata: Metadata = { title: "The Booth" };

export default function ConversationPage({ params, searchParams }: PageProps<"/booth/[id]">) {
  return (
    <div className="lg:grid lg:grid-cols-[320px_minmax(0,1fr)]">
      <aside className="hidden h-dvh overflow-y-auto border-r border-line lg:block">
        <h2 className="title px-3 pb-2 pt-6">The Booth</h2>
        <Suspense>
          <Side params={params} />
        </Suspense>
      </aside>
      <Suspense fallback={<Loading as="rows" />}>
        <Talk params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Side({ params }: Pick<PageProps<"/booth/[id]">, "params">) {
  const { id } = await params;
  const { supabase, userId } = await requireMember();
  return <BoothList booths={await getBooths(supabase)} me={userId} current={id} />;
}

async function Talk({ params, searchParams }: Pick<PageProps<"/booth/[id]">, "params" | "searchParams">) {
  const [{ id }, { card }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const { supabase, userId } = await requireMember();
  const [[booth], slips, cards, { data: me }, friends, { data: table }] = await Promise.all([
    getBooths(supabase, id),
    getSlips(supabase, id),
    getSharedCards(supabase, typeof card === "string" && isUuid(card) ? [card] : []),
    supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).single(),
    getFriends(supabase, userId),
    supabase.from("booth_members").select("color, backdrop").eq("booth_id", id).eq("user_id", userId).maybeSingle(),
  ]);
  if (!booth) {
    // Asked, but not in it yet: who's there, and nothing else.
    const [ask] = await getBoothAsks(supabase, id);
    if (!ask) notFound();
    return (
      <Narrow>
        <PageTitle>The Booth</PageTitle>
        <AskCard ask={ask} />
      </Narrow>
    );
  }
  return (
    <Conversation
      key={id}
      booth={booth}
      first={slips}
      me={me as Profile}
      friends={friends}
      table={(table as Table | null) ?? { color: null, backdrop: null }}
      card={[...cards.values()][0] ?? null}
    />
  );
}
