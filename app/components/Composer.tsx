"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AudiencePicker } from "@/app/components/AudiencePicker";
import { buzz } from "@/lib/haptics";
import { Icon } from "@/app/components/Icon";
import { Tab } from "@/app/components/Tab";
import { CATALOG_COLUMNS, isSealed } from "@/lib/catalog";
import { errorText, MAX_PHOTOS, preparePhoto, publishPost, type ReadyPhoto } from "@/lib/photos";
import type { Audience, Catalog, Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

const NEW = "new";
const kinds = [
  { id: "photos", label: "Photos", hint: "Add a caption, or don't" },
  { id: "words", label: "Words", hint: "What's going on?" },
  { id: "hands", label: "Show of hands", hint: "What do you want to ask?" },
] as const;
type Kind = (typeof kinds)[number]["id"];
type Draft = ReadyPhoto & { id: string; preview: string };

export function Composer({
  userId,
  initialCatalogs,
  friends,
  startIn = "",
}: {
  userId: string;
  initialCatalogs: Catalog[];
  friends: Profile[];
  startIn?: string;
}) {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<Kind>("photos");
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Draft[]>([]);
  const [shown, setShown] = useState<string>();
  const [options, setOptions] = useState(["", "", ""]);
  const [catalogs, setCatalogs] = useState(initialCatalogs);
  const [catalogId, setCatalogId] = useState(startIn);
  const [newTitle, setNewTitle] = useState("");
  const [status, setStatus] = useState<"idle" | "reading" | "sharing">("idle");
  const [error, setError] = useState<string | null>(null);
  const [prediction, setPrediction] = useState(false);
  const [round, setRound] = useState(0);

  const choices = options.map((option) => option.trim()).filter(Boolean);
  const ready =
    kind === "photos"
      ? photos.length > 0
      : kind === "words"
        ? Boolean(text.trim())
        : Boolean(text.trim()) && choices.length > 1;
  const preview = photos.find((photo) => photo.id === shown) ?? photos.at(-1);
  const tabName =
    catalogId === NEW ? newTitle.trim() : catalogs.find((item) => item.id === catalogId)?.title;

  async function addPhotos(files: File[]) {
    setError(null);
    const room = MAX_PHOTOS - photos.length;
    if (files.length > room) setError(`A card can have up to ${MAX_PHOTOS} photos, so some were left out.`);
    setStatus("reading");
    try {
      // One at a time: ten full-size photos at once can crash a phone browser.
      for (const file of files.slice(0, room)) {
        const done = await preparePhoto(file);
        const draft = { ...done, id: crypto.randomUUID(), preview: URL.createObjectURL(done.blob) };
        setPhotos((current) => [...current, draft]);
        setShown(draft.id);
      }
    } catch (caught) {
      setError(errorText(caught, "Those photos couldn't be added."));
    }
    setStatus("idle");
  }

  function removePhoto(photo: Draft) {
    URL.revokeObjectURL(photo.preview);
    setPhotos((current) => current.filter((item) => item.id !== photo.id));
    setShown(undefined);
  }

  async function share(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    const form = new FormData(event.currentTarget);
    const audience = String(form.get("audience") ?? "everyone") as Audience;
    const people = form.getAll("person").map(String);
    if (audience !== "everyone" && people.length === 0) return setError("Pick at least one person.");
    if (catalogId === NEW && !newTitle.trim()) return setError("Name your new catalog.");

    setError(null);
    buzz("sent");
    setStatus("sharing");
    const supabase = createClient();
    try {
      let target = catalogId || null;
      if (catalogId === NEW) {
        const { data, error: failed } = await supabase
          .from("catalogs")
          .insert({ user_id: userId, title: newTitle.trim() })
          .select(CATALOG_COLUMNS)
          .single();
        if (failed) throw failed;
        const created = data as Catalog;
        target = created.id;
        // Select it now, so trying again after a failed share doesn't create it twice.
        setCatalogs((current) => [created, ...current]);
        setCatalogId(created.id);
      }
      await publishPost(supabase, {
        userId,
        caption: text,
        catalogId: target,
        photos: kind === "photos" ? photos : [],
        options: kind === "hands" ? choices : [],
        prediction: kind === "hands" && prediction,
        audience,
        people,
      });
      // Next.js keeps this page's state for later visits, so clear it by hand.
      photos.forEach((photo) => URL.revokeObjectURL(photo.preview));
      setKind("photos");
      setText("");
      setPhotos([]);
      setOptions(["", "", ""]);
      setPrediction(false);
      setCatalogId(startIn);
      setNewTitle("");
      setRound((current) => current + 1);
      router.push(target && target === startIn ? `/catalog/${target}` : "/");
      router.refresh();
    } catch (caught) {
      setError(errorText(caught, "Your card wasn't shared. Try again."));
    }
    setStatus("idle");
  }

  const chip =
    "h-8 shrink-0 max-w-56 truncate rounded-t-[7px] border px-[11px] text-[13px] transition-colors duration-200";
  const chipTone = (on: boolean) =>
    on ? "border-tab bg-tab text-on-tab" : "border-muted hover:bg-wash";

  return (
    <form onSubmit={share} className="mx-auto max-w-2xl md:pt-2">
      <div className="flex h-12 items-center justify-between px-1">
        <Link href="/" aria-label="Close" className="grid size-11 place-items-center hover:bg-wash">
          <Icon name="close" className="size-[22px]" />
        </Link>
        <div className="flex" role="group" aria-label="Kind of card">
          {kinds.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={kind === id}
              onClick={() => setKind(id)}
              className={`h-11 px-[9px] ${kind === id ? "font-medium" : "text-muted hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="submit"
          disabled={!ready || status !== "idle"}
          className="mr-2 h-9 bg-tab px-3.5 font-medium text-on-tab transition-colors duration-200 hover:bg-tab-deep disabled:bg-track disabled:text-muted"
        >
          {status === "sharing" ? "Sharing…" : "Share"}
        </button>
      </div>

      <div
        aria-hidden="true"
        className={`flex h-[27px] items-end justify-end overflow-hidden px-2.5 lg:h-[30px] ${tabName ? "" : "invisible"}`}
      >
        <div
          className={`max-w-[60%] transition-transform duration-200 ease-out ${tabName ? "" : "translate-y-3.5"}`}
        >
          <Tab>{tabName || "Catalog"}</Tab>
        </div>
      </div>

      {kind === "photos" ? (
        <div className="border-t-2 border-tab">
          {preview ? (
            <div className="relative bg-wash">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={preview.preview}
                alt="The photo you're adding"
                className="aspect-square max-h-[60dvh] w-full object-contain"
              />
              <button
                type="button"
                onClick={() => removePhoto(preview)}
                className="absolute bottom-0 left-0 min-h-11 bg-paper px-3 hover:bg-wash"
              >
                Remove
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => picker.current?.click()}
              className="flex aspect-square max-h-[50dvh] w-full flex-col items-center justify-center gap-2 bg-wash text-muted hover:bg-track"
            >
              <Icon name="camera" className="size-10 text-ink" />
              {status === "reading" ? "Adding…" : "Add up to 10 photos"}
            </button>
          )}
          {photos.length ? (
            <ul className="mt-0.5 grid grid-cols-5 gap-0.5">
              {photos.map((photo, index) => (
                <li key={photo.id}>
                  <button
                    type="button"
                    aria-label={`Show photo ${index + 1}`}
                    aria-pressed={photo.id === preview?.id}
                    onClick={() => setShown(photo.id)}
                    className="relative block aspect-square w-full"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.preview} alt="" className="size-full object-cover" />
                    <span className="absolute right-0 top-0 grid size-6 place-items-center bg-tab text-[13px] font-medium text-on-tab">
                      {index + 1}
                    </span>
                  </button>
                </li>
              ))}
              {photos.length < MAX_PHOTOS ? (
                <li>
                  <button
                    type="button"
                    aria-label="Add more photos"
                    disabled={status !== "idle"}
                    onClick={() => picker.current?.click()}
                    className="grid aspect-square w-full place-items-center bg-track hover:bg-line"
                  >
                    <Icon name="add" />
                  </button>
                </li>
              ) : null}
            </ul>
          ) : null}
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
        </div>
      ) : null}

      <div className={`border-b border-line px-3 ${kind === "photos" ? "" : "border-t-2 border-t-tab"}`}>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label={kinds.find((item) => item.id === kind)!.hint}
          placeholder={kinds.find((item) => item.id === kind)!.hint}
          rows={kind === "words" ? 6 : kind === "hands" ? 2 : 1}
          maxLength={2200}
          className={`bare block field-sizing-content resize-none py-3 ${
            kind === "photos"
              ? "min-h-[46px]"
              : kind === "words"
                ? "min-h-48 text-[25px] font-light leading-[1.24] tracking-[-0.02em]"
                : "text-xl font-light leading-tight"
          }`}
        />
      </div>

      {kind === "hands" ? (
        <div className="px-3">
          {options.map((option, index) => (
            <input
              key={index}
              value={option}
              aria-label={`Choice ${index + 1}`}
              placeholder={
                ["First choice", "Second choice", "Third choice (optional)", "Fourth choice (optional)"][index]
              }
              maxLength={80}
              onChange={(event) =>
                setOptions(options.map((old, i) => (i === index ? event.target.value : old)))
              }
              className="bare h-[46px] border-b border-line"
            />
          ))}
          {options.length < 4 ? (
            <button type="button" className="min-h-11 text-muted hover:text-ink" onClick={() => setOptions([...options, ""])}>
              Add a choice
            </button>
          ) : null}
          <label className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-line">
            <input
              type="checkbox"
              checked={prediction}
              onChange={(event) => setPrediction(event.target.checked)}
              className="size-5 shrink-0 accent-ink"
            />
            It&apos;s a prediction. I&apos;ll settle it later.
          </label>
        </div>
      ) : null}

      <div role="group" aria-label="Catalog" className="flex h-14 items-center gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]">
        <span className="mr-0.5 shrink-0 text-muted">Catalog</span>
        {catalogs.map((catalog) => (
          <button
            key={catalog.id}
            type="button"
            aria-pressed={catalogId === catalog.id}
            onClick={() => setCatalogId(catalogId === catalog.id ? "" : catalog.id)}
            className={`${chip} ${chipTone(catalogId === catalog.id)}`}
          >
            {catalog.title}
            {isSealed(catalog) ? " (sealed)" : catalog.user_id !== userId ? " (shared)" : ""}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={catalogId === NEW}
          onClick={() => setCatalogId(catalogId === NEW ? "" : NEW)}
          className={`${chip} ${chipTone(catalogId === NEW)}`}
        >
          New catalog
        </button>
      </div>
      {catalogId === NEW ? (
        <div className="border-b border-line px-3">
          <input
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
            maxLength={80}
            aria-label="Name of the new catalog"
            placeholder="Name of the new catalog"
            className="bare h-[46px]"
          />
        </div>
      ) : null}

      <div className="px-3 pb-6 pt-3">
        <AudiencePicker key={round} friends={friends} />
        {error ? (
          <p role="alert" className="mt-4 text-alert">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  );
}
