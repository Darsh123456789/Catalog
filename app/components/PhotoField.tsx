"use client";

import { useState } from "react";
import { Icon } from "@/app/components/Icon";
import { errorText, preparePhoto, type ReadyPhoto } from "@/lib/photos";
import { isVideoFile, prepareVideo } from "@/lib/video";

export type Chosen = ReadyPhoto & { preview: string };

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
  const [done, setDone] = useState<number>();
  async function choose(file: File) {
    onError(undefined);
    try {
      if (videos && isVideoFile(file)) {
        setDone(0);
        const { ready, note } = await prepareVideo(file, setDone);
        onChoose({ ...ready, preview: URL.createObjectURL(ready.blob) });
        onError(note);
      } else {
        const ready = await preparePhoto(file);
        onChoose({ ...ready, preview: URL.createObjectURL(ready.blob) });
      }
    } catch (caught) {
      onError(errorText(caught, "That couldn't be added."));
    }
    setDone(undefined);
  }
  return (
    <label
      aria-busy={done !== undefined}
      className="grid size-11 shrink-0 cursor-pointer place-items-center hover:bg-wash focus-within:outline-2 focus-within:outline-ink"
    >
      {done === undefined ? (
        <Icon name="camera" className="size-[22px]" />
      ) : (
        <span role="status" className="text-[12px] tabular-nums">
          {Math.round(done * 100)}%
        </span>
      )}
      <span className="sr-only">{videos ? "Add a photo or video" : "Add a photo"}</span>
      <input
        type="file"
        accept={videos ? "image/*,video/*" : "image/*"}
        className="sr-only"
        disabled={done !== undefined}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void choose(file);
        }}
      />
    </label>
  );
}

/** One photo, taken or chosen. */
export function PhotoField({
  photo,
  onChange,
}: {
  photo: Chosen | null;
  onChange: (photo: Chosen) => void;
}) {
  const [error, setError] = useState<string>();
  async function choose(file: File) {
    try {
      const ready = await preparePhoto(file);
      if (photo) URL.revokeObjectURL(photo.preview);
      onChange({ ...ready, preview: URL.createObjectURL(ready.blob) });
      setError(undefined);
    } catch (caught) {
      setError(errorText(caught, "That photo couldn't be added."));
    }
  }
  return (
    <>
      <label className="relative grid min-h-52 cursor-pointer place-items-center overflow-hidden bg-wash hover:bg-track focus-within:outline-2 focus-within:outline-ink">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo.preview} alt="Your photo" className="max-h-96 w-full object-contain" />
        ) : (
          <span className="flex flex-col items-center gap-2 text-muted">
            <Icon name="camera" className="size-10 text-ink" />
            Take or choose a photo
          </span>
        )}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void choose(file);
          }}
        />
      </label>
      {error ? (
        <p role="alert" className="text-alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
