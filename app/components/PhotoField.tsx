"use client";

import { useState } from "react";
import { Icon } from "@/app/components/Icon";
import { Studio } from "@/app/components/studio/Studio";
import type { ReadyPhoto } from "@/lib/photos";

export type Chosen = ReadyPhoto & { preview: string };
const chosen = (ready: ReadyPhoto): Chosen => ({ ...ready, preview: URL.createObjectURL(ready.blob) });

/** The small camera next to a text box. */
export function PhotoButton({
  onChoose,
  onError,
  videos = false,
}: {
  onChoose: (photo: Chosen) => void;
  onError: (message: string | undefined) => void;
  videos?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={videos ? "Add a photo or video" : "Add a photo"}
        onClick={() => {
          onError(undefined);
          setOpen(true);
        }}
        className="grid size-11 shrink-0 place-items-center hover:bg-wash"
      >
        <Icon name="camera" className="size-[22px]" />
      </button>
      {open ? (
        <Studio
          videos={videos}
          onClose={() => setOpen(false)}
          onDone={(ready) => {
            setOpen(false);
            onChoose(chosen(ready));
          }}
        />
      ) : null}
    </>
  );
}

/** One photo, taken or chosen. */
export function PhotoField({ photo, onChange }: { photo: Chosen | null; onChange: (photo: Chosen) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="relative grid min-h-52 w-full place-items-center overflow-hidden bg-wash hover:bg-track">
        {photo ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.preview} alt="Your photo" className="max-h-96 w-full object-contain" />
            <span className="absolute left-0 top-0 grid min-h-11 place-items-center bg-paper px-3 text-ink">Change it</span>
          </>
        ) : (
          <span className="flex flex-col items-center gap-2 text-muted">
            <Icon name="camera" className="size-10 text-ink" />
            Take or choose a photo
          </span>
        )}
      </button>
      {open ? (
        <Studio
          onClose={() => setOpen(false)}
          onDone={(ready) => {
            setOpen(false);
            if (photo) URL.revokeObjectURL(photo.preview);
            onChange(chosen(ready));
          }}
        />
      ) : null}
    </>
  );
}
