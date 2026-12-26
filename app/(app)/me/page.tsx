import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/app/components/Page";
import { requireMember } from "@/lib/member";

export default function MePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Me />
    </Suspense>
  );
}

async function Me(): Promise<never> {
  const { supabase, userId } = await requireMember();
  const { data, error } = await supabase.from("profiles").select("username").eq("id", userId).single();
  if (error) throw new Error(error.message);
  redirect(`/u/${encodeURIComponent(data.username)}`);
}
