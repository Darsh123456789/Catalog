"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/app/components/Icon";
import type { Chosen } from "@/app/components/PhotoField";
import { Studio } from "@/app/components/studio/Studio";
import { buzz } from "@/lib/haptics";
import { errorText, uploadPhotos } from "@/lib/photos";
import { PAPERS } from "@/lib/stickies";
import type { Paper } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

export function StickyForm({ userId }: { userId: string }) {
  const router = useRouter();
  const [camera, setCamera] = useState(false);
  const [media, setMedia] = useState<Chosen | null>(null);
  const [text, setText] = useState("");
  const [paper, setPaper] = useState<Paper>("tab");
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string>();
  const ready = Boolean(text.trim() || media) && !sharing;

  function drop() {
    if (media) URL.revokeObjectURL(media.preview);
    setMedia(null);
  }
  async function share(event: React.FormEvent) {
    event.preventDefault();
    if (!ready) return;
    buzz("sent");
    setSharing(true);
    setError(undefined);
    const supabase = createClient();
    try {
      await uploadPhotos(supabase, userId, media ? [media] : [], async ([saved]) => {
        const { error: failed } = await supabase.from("stickies").insert({
          user_id: userId,
          body: text.trim() || null,
          paper,
          ...(saved && {
            path: saved.path,
            width: saved.width,
            height: saved.height,
            poster: saved.poster ?? null,
            seconds: saved.seconds ?? null,
          }),
        });
        if (failed) throw new Error("Your sticky didn't go up. Try again.");
      });
      drop();
      setText("");
      setPaper("tab");
      router.push("/");
      router.refresh();
    } catch (caught) {
      setError(errorText(caught, "Your sticky didn't go up. Try again."));
    }
    setSharing(false);
  }

  return (
    <>
      <form onSubmit={share} className="px-3 md:px-0">
        <div className={`relative mx-auto grid aspect-[3/4] max-h-[52dvh] w-auto max-w-full overflow-hidden ${media ? "bg-[#1b2420]" : PAPERS[paper].style}`}>
          {media ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={media.preview} alt={media.video ? "The start of your video" : "Your photo"} className="absolute inset-0 size-full object-contain" />
              {media.video ? (
                <span className="absolute left-0 top-0 flex items-center gap-1.5 bg-paper px-2.5 py-1.5 text-ink">
                  <Icon name="play" className="size-4" /> {media.video.seconds} sec
                </span>
              ) : null}
              <button type="button" onClick={drop} className="absolute right-0 top-0 min-h-11 bg-paper px-3 text-ink hover:bg-wash">
                Remove
              </button>
            </>
          ) : null}
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={280}
            aria-label={media ? "Add a few words" : "What's on your sticky?"}
            placeholder={media ? "Add a few words" : "What's going on right now?"}
            className={`resize-none bg-transparent placeholder:text-current/70 focus:outline-none ${
              media
                ? "absolute inset-x-0 bottom-0 field-sizing-content max-h-40 bg-black/55 px-4 py-3 text-lg leading-snug text-white"
                : "field-sizing-content w-full place-self-center px-8 text-center text-[28px] font-light leading-[1.2] tracking-[-0.02em]"
            }`}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-2">
          <button type="button" className="btn btn-quiet whitespace-nowrap" onClick={() => setCamera(true)}>
            <Icon name="camera" className="size-5" />
            {media ? "Change it" : "Photo or video"}
          </button>
          {media ? null : (
            <fieldset className="-mr-2 ml-auto flex">
              <legend className="sr-only">Paper color</legend>
              {(Object.keys(PAPERS) as Paper[]).map((id) => (
                <label key={id} className="grid size-11 cursor-pointer place-items-center has-focus-visible:outline-2 has-focus-visible:outline-ink">
                  <input type="radio" name="paper" checked={paper === id} onChange={() => setPaper(id)} className="sr-only" />
                  <span className="sr-only">{PAPERS[id].name}</span>
                  <span
                    className={`size-7 rounded-full transition-transform duration-150 ${PAPERS[id].style} ${
                      paper === id ? "outline-2 outline-offset-2 outline-ink" : "border border-line"
                    }`}
                  />
                </label>
              ))}
            </fieldset>
          )}
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-alert">
            {error}
          </p>
        ) : null}
        <button type="submit" disabled={!ready} className="btn btn-main mt-4 min-h-12 w-full disabled:bg-track disabled:text-muted disabled:opacity-100">
          {sharing ? "Putting it up…" : "Put it up for a day"}
        </button>
        <p className="mt-2 text-center text-muted">Everyone who sees your cards can see it. You&apos;ll see who looked.</p>
      </form>
      {camera ? (
        <Studio
          videos
          onClose={() => setCamera(false)}
          onDone={(ready) => {
            setCamera(false);
            setError(undefined);
            drop();
            setMedia({ ...ready, preview: URL.createObjectURL(ready.blob) });
          }}
        />
      ) : null}
    </>
  );
}
