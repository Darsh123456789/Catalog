import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CreatePostForm } from "@/app/components/CreatePostForm";
import { ErrorCard } from "@/app/components/Feed";
import type { Catalog } from "@/types/database";
import { createClient } from "@/utils/supabase/server";

export default function CreatePage() {
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-10">
      <h1 className="font-serif text-3xl text-stone-900">New photo</h1>
      <p className="mt-2 mb-8 text-sm text-stone-600">
        Upload to your catalog. Friends who follow you will see it on their feed.
      </p>
      <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl bg-stone-200/70" />}>
        <CreateGate />
      </Suspense>
    </main>
  );
}

async function CreateGate() {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) {
    redirect("/login");
  }

  const { data: catalogs, error } = await supabase
    .from("catalogs")
    .select("id, user_id, title, description")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  // Without the list the form would default to making another catalog.
  if (error) {
    return <ErrorCard message={error.message} />;
  }

  return <CreatePostForm initialCatalogs={(catalogs ?? []) as Catalog[]} />;
}
