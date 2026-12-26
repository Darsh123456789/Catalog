"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { readExport, type ImportedPost } from "@/lib/instagram";
import { errorText, preparePhoto, publishPost } from "@/lib/photos";
import { createClient } from "@/utils/supabase/client";

const CATALOG = "Instagram";
type Step =
  | { name: "choose" }
  | { name: "reading" }
  | { name: "ready"; posts: ImportedPost[] }
  | { name: "importing"; done: number; total: number }
  | { name: "done"; added: number; skipped: number; failed: number; catalogId: string };

export function InstagramImport({ userId }: { userId: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ name: "choose" });
  const [amount, setAmount] = useState(25);
  const [error, setError] = useState<string | null>(null);

  async function read(files: File[]) {
    setError(null);
    setStep({ name: "reading" });
    try {
      setStep({ name: "ready", posts: await readExport(files) });
    } catch (caught) {
      setError(errorText(caught, "That file couldn't be read."));
      setStep({ name: "choose" });
    }
  }

  async function run(all: ImportedPost[]) {
    const posts = all.slice(0, amount);
    setError(null);
    setStep({ name: "importing", done: 0, total: posts.length });
    const supabase = createClient();
    try {
      const { BlobWriter } = await import("@zip.js/zip.js");
      const existing = await supabase
        .from("catalogs")
        .select("id")
        .eq("user_id", userId)
        .eq("title", CATALOG)
        .limit(1);
      if (existing.error) throw existing.error;
      let catalogId = existing.data[0]?.id as string | undefined;
      if (!catalogId) {
        const created = await supabase
          .from("catalogs")
          .insert({ user_id: userId, title: CATALOG })
          .select("id")
          .single();
        if (created.error) throw created.error;
        catalogId = created.data.id as string;
      }
      // Importing the same file again only adds what's missing.
      const already = await supabase.from("posts").select("created_at").eq("catalog_id", catalogId);
      if (already.error) throw already.error;
      const seen = new Set(already.data.map((post) => Date.parse(post.created_at)));

      let added = 0;
      let skipped = 0;
      let failed = 0;
      for (const [index, post] of posts.entries()) {
        if (seen.has(Date.parse(post.createdAt))) {
          skipped++;
        } else {
          try {
            const photos = [];
            for (const entry of post.photos) {
              photos.push(await preparePhoto(await entry.getData(new BlobWriter()), 1600));
            }
            await publishPost(supabase, {
              userId,
              caption: post.caption,
              catalogId,
              photos,
              createdAt: post.createdAt,
            });
            added++;
          } catch {
            failed++;
          }
        }
        setStep({ name: "importing", done: index + 1, total: posts.length });
      }
      setStep({ name: "done", added, skipped, failed, catalogId });
      router.refresh();
    } catch (caught) {
      setError(errorText(caught, "The import stopped. Try again."));
      setStep({ name: "ready", posts: all });
    }
  }

  return (
    <div>
      {step.name === "choose" || step.name === "reading" ? (
        <label className="btn btn-main cursor-pointer focus-within:outline-3 focus-within:outline-ink">
          {step.name === "reading" ? "Reading your file…" : "Choose ZIP file"}
          <input
            type="file"
            accept=".zip,application/zip"
            multiple
            disabled={step.name === "reading"}
            className="sr-only"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = "";
              if (files.length) void read(files);
            }}
          />
        </label>
      ) : null}

      {step.name === "ready" ? (
        <div className="flex flex-col items-start gap-3">
          <p>
            Found <strong>{step.posts.length}</strong> photo {step.posts.length === 1 ? "post" : "posts"}.
          </p>
          {step.posts.length > 25 ? (
            <label className="flex items-center gap-2">
              Import
              <select value={amount} onChange={(event) => setAmount(Number(event.target.value))} className="field w-auto">
                <option value={25}>the newest 25</option>
                <option value={50}>the newest 50</option>
                <option value={100}>the newest 100</option>
              </select>
            </label>
          ) : null}
          <button type="button" className="btn btn-main" onClick={() => run(step.posts)}>
            Import {Math.min(amount, step.posts.length)} {Math.min(amount, step.posts.length) === 1 ? "post" : "posts"}
          </button>
        </div>
      ) : null}

      {step.name === "importing" ? (
        <div>
          <label className="block font-bold" htmlFor="import-progress">
            Importing {step.done} of {step.total}. Keep this page open.
          </label>
          <progress id="import-progress" value={step.done} max={step.total} className="mt-2 h-3 w-full accent-ink" />
        </div>
      ) : null}

      {step.name === "done" ? (
        <div role="status">
          <p className="mb-4">
            Added {step.added} {step.added === 1 ? "post" : "posts"}.
            {step.skipped ? ` ${step.skipped} were already here.` : ""}
            {step.failed ? ` ${step.failed} couldn't be added. Import again to retry them.` : ""}
          </p>
          <Link href={`/catalog/${step.catalogId}`} className="btn btn-main">
            See your Instagram catalog
          </Link>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
