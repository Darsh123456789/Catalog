"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Catalog } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

function getErrorMessage(caught: unknown) {
  if (caught instanceof Error) return caught.message;
  if (
    typeof caught === "object" &&
    caught !== null &&
    "message" in caught &&
    typeof (caught as { message: unknown }).message === "string"
  ) {
    return (caught as { message: string }).message;
  }
  return "Could not create the post.";
}

const NEW_CATALOG = "new";
const fieldClass =
  "rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-900 outline-none focus:border-stone-500";

export function CreatePostForm({ initialCatalogs }: { initialCatalogs: Catalog[] }) {
  const router = useRouter();
  const [catalogs, setCatalogs] = useState(initialCatalogs);
  const [catalogId, setCatalogId] = useState(initialCatalogs[0]?.id ?? NEW_CATALOG);
  const [newTitle, setNewTitle] = useState(initialCatalogs.length ? "" : "My Catalog");
  const [newDescription, setNewDescription] = useState("");
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function onFileChange(next: File | null) {
    // Revoked here, not in an effect: Next.js keeps this page mounted but hidden
    // after navigating away, and effect cleanup would break a draft's preview.
    if (preview) URL.revokeObjectURL(preview);
    setFile(next);
    setPreview(next ? URL.createObjectURL(next) : null);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setError(null);

    if (!file) {
      setError("Choose a photo to upload.");
      return;
    }

    const title = newTitle.trim();
    if (catalogId === NEW_CATALOG && !title) {
      setError("Give your new catalog a title.");
      return;
    }

    setPending(true);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.replace("/login");
      return;
    }

    try {
      const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("post-images")
        .upload(path, file, { contentType: file.type, upsert: false });

      if (uploadError) {
        throw uploadError;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("post-images").getPublicUrl(path);

      let nextCatalogId = catalogId;
      if (nextCatalogId === NEW_CATALOG) {
        const { data: created, error: catalogError } = await supabase
          .from("catalogs")
          .insert({
            user_id: user.id,
            title,
            description: newDescription.trim() || null,
          })
          .select("id, user_id, title, description")
          .single();
        if (catalogError || !created) {
          throw catalogError ?? new Error("Could not create a catalog.");
        }
        // Select it now, so retrying after a failed post doesn't create it twice.
        const catalog = created as Catalog;
        nextCatalogId = catalog.id;
        setCatalogs((current) => [catalog, ...current]);
        setCatalogId(catalog.id);
      }

      const { error: insertError } = await supabase.from("posts").insert({
        user_id: user.id,
        catalog_id: nextCatalogId,
        caption: caption.trim() || null,
        image_url: publicUrl,
      });

      if (insertError) {
        throw insertError;
      }

      // The page's state survives navigation, so clear it for the next post.
      form.reset();
      onFileChange(null);
      setCaption("");
      setNewTitle("");
      setNewDescription("");
      setPending(false);

      router.push("/");
      router.refresh();
    } catch (caught) {
      setError(getErrorMessage(caught));
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <label className="flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-stone-300 bg-white">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Preview" className="max-h-[420px] w-full object-cover" />
        ) : (
          <div className="px-6 py-16 text-center text-sm text-stone-500">
            Tap to choose a photo
          </div>
        )}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
        />
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-stone-600">Catalog</span>
        <select
          value={catalogId}
          onChange={(event) => setCatalogId(event.target.value)}
          className={fieldClass}
        >
          {catalogs.map((catalog) => (
            <option key={catalog.id} value={catalog.id}>
              {catalog.title}
            </option>
          ))}
          <option value={NEW_CATALOG}>New catalog…</option>
        </select>
      </label>

      {catalogId === NEW_CATALOG ? (
        <>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-stone-600">New catalog title</span>
            <input
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              required
              maxLength={80}
              className={fieldClass}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-stone-600">Description (optional)</span>
            <textarea
              value={newDescription}
              onChange={(event) => setNewDescription(event.target.value)}
              rows={2}
              maxLength={500}
              className={`resize-none ${fieldClass}`}
            />
          </label>
        </>
      ) : null}

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-stone-600">Caption</span>
        <textarea
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          rows={3}
          className="resize-none rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-900 outline-none focus:border-stone-500"
        />
      </label>

      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      <button
        type="submit"
        disabled={pending}
        className="rounded-full bg-stone-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-60"
      >
        {pending ? "Publishing…" : "Publish"}
      </button>
    </form>
  );
}
