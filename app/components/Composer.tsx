"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Icon } from "@/app/components/Icon";
import { errorText, MAX_PHOTOS, preparePhoto, publishPost, type ReadyPhoto } from "@/lib/photos";
import type { Catalog } from "@/types/database";
import { CATALOG_COLUMNS, isSealed } from "@/lib/catalog";
import { createClient } from "@/utils/supabase/client";

const NEW_CATALOG = "new";
type Draft = ReadyPhoto & { id: string; preview: string };

export function Composer({
  userId,
  initialCatalogs,
  startIn = "",
}: {
  userId: string;
  initialCatalogs: Catalog[];
  startIn?: string;
}) {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Draft[]>([]);
  const [options, setOptions] = useState<string[] | null>(null);
  const [catalogs, setCatalogs] = useState(initialCatalogs);
  const [catalogId, setCatalogId] = useState(startIn);
  const [newTitle, setNewTitle] = useState("");
  const [status, setStatus] = useState<"idle" | "reading" | "posting">("idle");
  const [error, setError] = useState<string | null>(null);

  async function addPhotos(files: File[]) {
    setError(null);
    const room = MAX_PHOTOS - photos.length;
    if (files.length > room) setError(`A post can have up to ${MAX_PHOTOS} photos, so some were left out.`);
    setStatus("reading");
    try {
      // One at a time: ten full-size photos at once can crash a phone browser.
      for (const file of files.slice(0, room)) {
        const ready = await preparePhoto(file);
        const draft = { ...ready, id: crypto.randomUUID(), preview: URL.createObjectURL(ready.blob) };
        setPhotos((current) => [...current, draft]);
      }
    } catch (caught) {
      setError(errorText(caught, "Those photos couldn't be added."));
    }
    setStatus("idle");
  }

  function removePhoto(photo: Draft) {
    URL.revokeObjectURL(photo.preview);
    setPhotos((current) => current.filter((item) => item.id !== photo.id));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const choices = (options ?? []).map((option) => option.trim()).filter(Boolean);
    if (options && !text.trim()) return setError("Write a question for your poll.");
    if (options && choices.length < 2) return setError("Give your poll at least two choices.");
    if (!text.trim() && photos.length === 0) return setError("Add a photo or write something.");
    if (catalogId === NEW_CATALOG && !newTitle.trim()) return setError("Name your new catalog.");

    setStatus("posting");
    const supabase = createClient();
    try {
      let target = catalogId || null;
      if (catalogId === NEW_CATALOG) {
        const { data, error: failed } = await supabase
          .from("catalogs")
          .insert({ user_id: userId, title: newTitle.trim() })
          .select(CATALOG_COLUMNS)
          .single();
        if (failed) throw failed;
        const created = data as Catalog;
        target = created.id;
        // Select it now, so trying again after a failed post doesn't create it twice.
        setCatalogs((current) => [created, ...current]);
        setCatalogId(created.id);
      }
      await publishPost(supabase, { userId, caption: text, catalogId: target, photos, options: choices });
      // Next.js keeps this page's state for later visits, so clear it by hand.
      photos.forEach((photo) => URL.revokeObjectURL(photo.preview));
      setText("");
      setPhotos([]);
      setOptions(null);
      setCatalogId("");
      setNewTitle("");
      router.push(target && target === startIn ? `/catalog/${target}` : "/");
      router.refresh();
    } catch (caught) {
      setError(errorText(caught, "Your post didn't go through. Try again."));
    }
    setStatus("idle");
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 px-4 md:px-0">
      <label>
        <span className="sr-only">{options ? "Question" : "What's going on?"}</span>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={options ? "Ask your friends something" : "What's going on?"}
          rows={photos.length ? 2 : 4}
          maxLength={2200}
          className="field resize-none text-lg"
        />
      </label>

      {photos.length ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
          {photos.map((photo, index) => (
            <li key={photo.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.preview}
                alt={`Photo ${index + 1}`}
                className="aspect-square w-full rounded bg-wash object-cover"
              />
              <button
                type="button"
                onClick={() => removePhoto(photo)}
                aria-label={`Remove photo ${index + 1}`}
                className="absolute right-0 top-0 grid size-11 place-items-center"
              >
                <span className="grid size-7 place-items-center rounded-md bg-ink text-white">
                  <Icon name="close" className="size-4" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {options ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-bold">Choices</legend>
          {options.map((option, index) => (
            <input
              key={index}
              value={option}
              aria-label={`Choice ${index + 1}`}
              placeholder={`Choice ${index + 1}`}
              maxLength={80}
              onChange={(event) =>
                setOptions(options.map((old, i) => (i === index ? event.target.value : old)))
              }
              className="field"
            />
          ))}
          {options.length < 4 ? (
            <button type="button" className="link self-start py-2" onClick={() => setOptions([...options, ""])}>
              Add a choice
            </button>
          ) : null}
        </fieldset>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <input
          ref={picker}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="Choose photos"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            void addPhotos(files);
          }}
        />
        <button
          type="button"
          className="btn btn-quiet"
          disabled={status !== "idle" || photos.length >= MAX_PHOTOS}
          onClick={() => picker.current?.click()}
        >
          <Icon name="photo" />
          {status === "reading" ? "Adding…" : photos.length ? `Photos (${photos.length} of ${MAX_PHOTOS})` : "Add photos"}
        </button>
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => setOptions(options ? null : ["", ""])}
        >
          <Icon name="poll" />
          {options ? "Remove poll" : "Add a poll"}
        </button>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="font-bold">
          Catalog <span className="font-normal text-muted">(optional)</span>
        </span>
        <select value={catalogId} onChange={(event) => setCatalogId(event.target.value)} className="field">
          <option value="">None</option>
          {catalogs.map((catalog) => (
            <option key={catalog.id} value={catalog.id}>
              {catalog.title}
              {isSealed(catalog) ? " (sealed)" : catalog.user_id !== userId ? " (shared)" : ""}
            </option>
          ))}
          <option value={NEW_CATALOG}>New catalog…</option>
        </select>
      </label>
      {catalogId === NEW_CATALOG ? (
        <label className="flex flex-col gap-1.5">
          <span className="font-bold">Name of the new catalog</span>
          <input
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
            maxLength={80}
            placeholder="Lake weekend"
            className="field"
          />
        </label>
      ) : null}

      {error ? (
        <p role="alert" className="text-alert">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={status !== "idle"} className="btn btn-main min-h-12 text-lg">
        {status === "posting" ? "Posting…" : "Post"}
      </button>
    </form>
  );
}
