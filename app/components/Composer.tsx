"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { Studio } from "@/app/components/studio/Studio";
import { AudiencePicker } from "@/app/components/AudiencePicker";
import { CloseButton } from "@/app/components/BackLink";
import { buzz } from "@/lib/haptics";
import { Avatar } from "@/app/components/Avatar";
import { FriendChecks } from "@/app/components/FriendChecks";
import { Icon } from "@/app/components/Icon";
import { PaperPicker } from "@/app/components/PaperPicker";
import { Sheet } from "@/app/components/Sheet";
import { Tab } from "@/app/components/Tab";
import { CATALOG_COLUMNS, isSealed } from "@/lib/catalog";
import { errorText, MAX_PHOTOS, preparePhoto, publishPost, type ReadyPhoto } from "@/lib/photos";
import { hear, shell } from "@/lib/app";
import { lettered, PLAIN } from "@/lib/paper";
import { displayName } from "@/lib/people";
import { PAPERS } from "@/lib/stickies";
import type { Made } from "@/lib/studio/edit";
import { takeShared } from "@/lib/shared";
import { isVideoFile, prepareVideo } from "@/lib/video";
import type { Audience, Catalog, Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

const NEW = "new";
const kinds = [
  { id: "photos", label: "Photos and videos", hint: "Add a caption, or don't" },
  { id: "words", label: "Words", hint: "What's going on?" },
  { id: "hands", label: "Show of hands", hint: "What do you want to ask?" },
] as const;
type Kind = (typeof kinds)[number]["id"];
type Draft = ReadyPhoto & { id: string; preview: string; made?: Made };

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
  /** "new" is the camera. Anything else is a photo being changed. */
  const [studio, setStudio] = useState<Draft | "new" | null>(null);
  const [options, setOptions] = useState(["", "", ""]);
  const [catalogs, setCatalogs] = useState(initialCatalogs);
  const [catalogId, setCatalogId] = useState(startIn);
  const [newTitle, setNewTitle] = useState("");
  const [status, setStatus] = useState<"idle" | "reading" | "sharing">("idle");
  const [shrinking, setShrinking] = useState<number>();
  const [audience, setAudience] = useState<Audience>("everyone");
  const [together, setTogether] = useState<string[]>([]);
  const withSheet = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [prediction, setPrediction] = useState(false);
  const [round, setRound] = useState(0);
  const [words, setWords] = useState(PLAIN);
  const { paper } = words;

  const choices = options.map((option) => option.trim()).filter(Boolean);
  const ready =
    kind === "photos"
      ? photos.length > 0
      : kind === "words"
        ? Boolean(text.trim())
        : Boolean(text.trim()) && choices.length > 1;
  // A card in a catalog belongs to everyone there already, and predictions have their own rules.
  const canInclude = !catalogId && audience !== "me" && !(kind === "hands" && prediction);
  const beside = friends.filter((friend) => together.includes(friend.id));
  const preview = photos.find((photo) => photo.id === shown) ?? photos.at(-1);
  const tabName =
    catalogId === NEW ? newTitle.trim() : catalogs.find((item) => item.id === catalogId)?.title;

  async function addPhotos(files: File[]) {
    setError(null);
    const room = MAX_PHOTOS - photos.length;
    if (files.length > room) setError(`A card holds up to ${MAX_PHOTOS} photos and videos, so some were left out.`);
    setStatus("reading");
    try {
      // One at a time: ten full-size photos at once can crash a phone browser.
      for (const file of files.slice(0, room)) {
        let done: ReadyPhoto;
        if (isVideoFile(file)) {
          setShrinking(0);
          const video = await prepareVideo(file, setShrinking);
          setShrinking(undefined);
          if (video.note) setError(video.note);
          done = video.ready;
        } else done = await preparePhoto(file);
        const draft = { ...done, id: crypto.randomUUID(), preview: URL.createObjectURL(done.blob) };
        setPhotos((current) => [...current, draft]);
        setShown(draft.id);
      }
    } catch (caught) {
      setError(errorText(caught, "Those couldn't be added."));
    }
    setShrinking(undefined);
    setStatus("idle");
  }

  // Photos, videos or words shared into Catalogs from another app start a card.
  const takeIn = useEffectEvent(async () => {
    try {
      const shared = await takeShared();
      if (!shared) return;
      if (shared.text) setText((now) => [now, shared.text].filter(Boolean).join("\n").slice(0, 2200));
      if (shared.files.length) {
        setKind("photos");
        await addPhotos(shared.files);
      } else setKind("words");
    } catch (caught) {
      setError((caught as Error).message);
    }
  });
  useEffect(() => {
    if (!shell()) return;
    const timer = setTimeout(() => void takeIn());
    const stop = hear("CatalogsShare", "arrived", () => void takeIn());
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, []);

  function keepMade(ready: ReadyPhoto, made: Made) {
    const old = studio === "new" ? null : studio;
    const draft = { ...ready, made, id: old?.id ?? crypto.randomUUID(), preview: URL.createObjectURL(ready.blob) };
    setPhotos((current) => (old ? current.map((item) => (item.id === old.id ? draft : item)) : [...current, draft].slice(0, MAX_PHOTOS)));
    if (old) URL.revokeObjectURL(old.preview);
    setShown(draft.id);
    setStudio(null);
  }

  const closeStudio = useCallback(() => setStudio(null), []);

  function removePhoto(photo: Draft) {
    URL.revokeObjectURL(photo.preview);
    setPhotos((current) => current.filter((item) => item.id !== photo.id));
    setShown(undefined);
  }

  // Next.js keeps this page's state for later visits, so clear it by hand.
  function clear() {
    photos.forEach((photo) => URL.revokeObjectURL(photo.preview));
    setKind("photos");
    setText("");
    setPhotos([]);
    setOptions(["", "", ""]);
    setPrediction(false);
    setWords(PLAIN);
    setAudience("everyone");
    setTogether([]);
    setCatalogId(startIn);
    setNewTitle("");
    setError(null);
    setRound((current) => current + 1);
  }

  async function share(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    const form = new FormData(event.currentTarget);
    const people = form.getAll("person").map(String);
    if ((audience === "only" || audience === "except") && people.length === 0) return setError("Pick at least one person.");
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
      const id = await publishPost(supabase, {
        userId,
        caption: text,
        catalogId: target,
        photos: kind === "photos" ? photos : [],
        options: kind === "hands" ? choices : [],
        prediction: kind === "hands" && prediction,
        audience,
        people,
        together: canInclude ? together : [],
      });
      // Only looks. The card is already up, so it isn't worth an error if this fails.
      if (kind === "words" && Object.values(words).some(Boolean)) {
        await supabase.from("posts").update({ paper, lettering: words.lettering, text_size: words.size, text_align: words.align }).eq("id", id);
      }
      clear();
      router.push(target && target === startIn ? `/catalog/${target}` : "/");
      router.refresh();
    } catch (caught) {
      setError(errorText(caught, "Your card wasn't shared. Try again."));
    }
    setStatus("idle");
  }

  const chip =
    "block max-w-56 truncate rounded-t-[7px] border px-[11px] text-[13px] leading-[30px] transition-colors duration-200";
  const chipTone = (on: boolean) =>
    on ? "border-tab bg-tab text-on-tab" : "border-muted hover:bg-wash";

  return (
    <>
      <form onSubmit={share} className="mx-auto max-w-2xl md:pt-2">
        <div className="flex h-12 items-center justify-between px-1">
          <CloseButton
            unsaved={Boolean(photos.length || text.trim() || choices.length || newTitle.trim()) || status !== "idle"}
            question="Close this card? What you've added so far will be lost."
            onDrop={clear}
          />
          <div className="flex flex-1 justify-center" role="group" aria-label="Kind of card">
            {kinds.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={kind === id}
                onClick={() => setKind(id)}
                className={`h-11 whitespace-nowrap px-[7px] sm:px-[9px] ${kind === id ? "font-medium" : "text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="submit"
            disabled={!ready || status !== "idle"}
            className="mr-2 hidden h-9 bg-tab px-3.5 font-medium text-on-tab transition-colors duration-200 hover:bg-tab-deep disabled:bg-track disabled:text-muted md:block"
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
                {preview.video ? (
                  <DraftVideo key={preview.id} blob={preview.video.blob} poster={preview.preview} />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={preview.preview}
                    alt="The photo you're adding"
                    className="aspect-square max-h-[46dvh] w-full object-contain md:max-h-[60dvh]"
                  />
                )}
                <div className="absolute left-0 top-0 flex">
                  <button type="button" onClick={() => setStudio(preview)} className="flex min-h-11 items-center gap-1.5 bg-tab px-3 font-medium text-on-tab hover:bg-tab-deep">
                    <Icon name="effects" className="size-5" />
                    Edit
                  </button>
                  <button type="button" onClick={() => removePhoto(preview)} className="min-h-11 bg-paper px-3 hover:bg-wash">
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex aspect-square max-h-[50dvh] w-full flex-col items-center justify-center gap-3 bg-wash">
                {status === "reading" ? (
                  <Reading shrinking={shrinking} />
                ) : (
                  <>
                    <button type="button" onClick={() => setStudio("new")} className="btn btn-main min-h-12 min-w-56">
                      <Icon name="camera" className="size-[22px]" />
                      Open the camera
                    </button>
                    <button type="button" onClick={() => picker.current?.click()} className="btn btn-quiet min-h-12 min-w-56">
                      <Icon name="photo" className="size-[22px]" />
                      Choose from your phone
                    </button>
                    <p className="mt-1 text-muted">Up to 10 photos and videos</p>
                  </>
                )}
              </div>
            )}
            {photos.length ? (
              <ul className="mt-0.5 grid grid-cols-5 gap-0.5">
                {photos.map((photo, index) => (
                  <li key={photo.id}>
                    <button
                      type="button"
                      aria-label={`Show ${photo.video ? "video" : "photo"} ${index + 1}`}
                      aria-pressed={photo.id === preview?.id}
                      onClick={() => setShown(photo.id)}
                      className="relative block aspect-square w-full"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photo.preview} alt="" className="size-full object-cover" />
                      <span className="absolute right-0 top-0 grid size-6 place-items-center bg-tab text-[13px] font-medium text-on-tab">
                        {index + 1}
                      </span>
                      {photo.video ? (
                        <span className="absolute bottom-0 left-0 grid size-6 place-items-center bg-paper">
                          <Icon name="play" className="size-3.5" />
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
                {photos.length < MAX_PHOTOS ? (
                  <li>
                    <button
                      type="button"
                      aria-label="Take another"
                      disabled={status !== "idle"}
                      onClick={() => setStudio("new")}
                      className="grid aspect-square w-full place-items-center bg-track hover:bg-line"
                    >
                      <Icon name="camera" />
                    </button>
                  </li>
                ) : null}
                {photos.length < MAX_PHOTOS ? (
                  <li>
                    <button
                      type="button"
                      aria-label="Add more"
                      disabled={status !== "idle"}
                      onClick={() => picker.current?.click()}
                      className="grid aspect-square w-full place-items-center bg-track hover:bg-line"
                    >
                      {status === "reading" ? <Reading shrinking={shrinking} /> : <Icon name="add" />}
                    </button>
                  </li>
                ) : null}
              </ul>
            ) : null}
            <input
              ref={picker}
              type="file"
              accept="image/*,video/*"
              multiple
              hidden
              aria-label="Choose photos or videos"
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = "";
                void addPhotos(files);
              }}
            />
          </div>
        ) : null}

        <div className={`border-b border-line px-3 ${kind === "photos" ? "" : "border-t-2 border-t-tab"} ${kind === "words" && paper ? `${PAPERS[paper].style} grid min-h-64 place-items-center` : ""}`}>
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
                  ? `${paper ? "placeholder:text-current/70" : "min-h-48"} ${paper && !words.align ? "text-center" : ""} ${lettered(words, text.length > 280)}`
                  : "text-xl font-light leading-tight"
            }`}
          />
        </div>

        {kind === "words" ? <PaperPicker words={words} change={setWords} /> : null}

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
                className="bare h-[46px] border-b border-edge focus:border-ink"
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

        <div className="px-3 pt-3 md:hidden">
          <button type="submit" disabled={!ready || status !== "idle"} className="btn btn-main min-h-12 w-full disabled:bg-track disabled:text-muted disabled:opacity-100">
            {status === "sharing" ? "Sharing…" : "Share"}
          </button>
          {error ? (
            <p role="alert" className="mt-2 text-alert">
              {error}
            </p>
          ) : null}
        </div>

        <div role="group" aria-label="Catalog" className="flex h-14 items-center gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]">
          <span className="mr-0.5 shrink-0 text-muted">Catalog</span>
          {catalogs.map((catalog) => (
            <button
              key={catalog.id}
              type="button"
              aria-pressed={catalogId === catalog.id}
              onClick={() => setCatalogId(catalogId === catalog.id ? "" : catalog.id)}
              className="grid h-11 shrink-0 items-center"
            >
              <span className={`${chip} ${chipTone(catalogId === catalog.id)}`}>
                {catalog.title}
                {isSealed(catalog) ? " (sealed)" : catalog.user_id !== userId ? " (shared)" : ""}
              </span>
            </button>
          ))}
          <button
            type="button"
            aria-pressed={catalogId === NEW}
            onClick={() => setCatalogId(catalogId === NEW ? "" : NEW)}
            className="grid h-11 shrink-0 items-center"
          >
            <span className={`${chip} ${chipTone(catalogId === NEW)}`}>New catalog</span>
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
          <AudiencePicker key={round} friends={friends} onChange={setAudience} />
          {canInclude && friends.length ? (
            <div className="mt-4">
              <p className="mb-1 text-muted">Who&apos;s on it with you</p>
              <button
                type="button"
                onClick={() => withSheet.current?.showModal()}
                className="flex min-h-12 w-full items-center gap-2.5 border-y border-line text-left hover:bg-wash"
              >
                {beside.length ? (
                  <>
                    <span className="flex -space-x-2">
                      {beside.slice(0, 5).map((friend) => (
                        <span key={friend.id} className="rounded-full ring-2 ring-paper">
                          <Avatar person={friend} />
                        </span>
                      ))}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{beside.map(displayName).join(", ")}</span>
                  </>
                ) : (
                  <>
                    <Icon name="regulars" />
                    <span className="flex-1">Put regulars on this card</span>
                  </>
                )}
                <Icon name="right" className="size-5 text-muted" />
              </button>
              <Sheet label="On this card" sheet={withSheet}>
                <div className="overflow-y-auto px-3 pb-4 pt-3">
                  <p className="mb-2 text-muted">
                    They&apos;re asked first. Once they say yes, their name is on it and their regulars see it too.
                  </p>
                  <FriendChecks friends={friends} picked={together} onChange={(next) => setTogether(next.slice(0, 10))} />
                  <button type="button" className="btn btn-main mt-3" onClick={() => withSheet.current?.close()}>
                    Done
                  </button>
                </div>
              </Sheet>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="mt-4 text-alert max-md:hidden">
              {error}
            </p>
          ) : null}
        </div>
      </form>
      {studio ? (
        <Studio
          videos
          start={studio === "new" ? undefined : (studio.made ?? studio)}
          onDone={keepMade}
          onFiles={(files) => {
            setStudio(null);
            void addPhotos(files);
          }}
          onClose={closeStudio}
        />
      ) : null}
    </>
  );
}

function Reading({ shrinking }: { shrinking?: number }) {
  if (shrinking === undefined) return <span role="status">Adding…</span>;
  return (
    <span role="status" className="px-1 text-center text-[12.5px] tabular-nums leading-tight">
      Getting your video ready, {Math.round(shrinking * 100)}%
    </span>
  );
}

function DraftVideo({ blob, poster }: { blob: Blob; poster: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const made = URL.createObjectURL(blob);
    const timer = setTimeout(() => setUrl(made));
    return () => {
      clearTimeout(timer);
      URL.revokeObjectURL(made);
    };
  }, [blob]);
  return (
    <video
      src={url}
      poster={poster}
      controls
      playsInline
      aria-label="The video you're adding"
      className="aspect-square max-h-[46dvh] w-full object-contain md:max-h-[60dvh]"
    />
  );
}
