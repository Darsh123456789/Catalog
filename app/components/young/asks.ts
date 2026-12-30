import type { Supabase } from "@/lib/member";
import { displayName } from "@/lib/people";
import type { Profile } from "@/types/database";

type Person = Pick<Profile, "id" | "username" | "full_name" | "avatar_url">;

/** A group booth someone wants you in. This is all you can know about it until you say yes. */
export type BoothAsk = {
  booth_id: string;
  asked_at: string;
  asked_by: Person;
  /** here: already sat down. Otherwise they were asked too. */
  people: (Person & { here: boolean; regular: boolean })[];
  strangers: number;
};

export async function getBoothAsks(supabase: Supabase, id?: string) {
  const { data, error } = await supabase.rpc("my_booth_asks", id ? { p_booth: id } : {});
  // Without 014 in the database nobody is ever asked, so there's nothing to show.
  return error ? [] : (data as BoothAsk[]);
}

export function askLine({ asked_by, strangers }: Pick<BoothAsk, "asked_by" | "strangers">) {
  const who = displayName(asked_by).split(" ")[0];
  if (!strangers) return `${who} wants you in a booth.`;
  return `${who} wants you in a booth with ${strangers} ${strangers === 1 ? "person" : "people"} you don't know.`;
}
