"use client";

import { useState } from "react";
import { Icon } from "@/app/components/Icon";
import { errorText, preparePhoto, type ReadyPhoto } from "@/lib/photos";

export type Chosen = ReadyPhoto & { preview: string };

/** The small camera next to a text box. */
export function PhotoButton({
  onChoose,
  onError,
}: {
  onChoose: (photo: Chosen) => void;
  onError: (message: string | undefined) => void;
}) {
  return (
    <label className="grid size-11 shrink-0 cursor-pointer place-items-center hover:bg-wash focus-within:outline-2 focus-within:outline-ink">
      <Icon name="camera" className="size-[22px]" />
      <span className="sr-only">Add a photo</span>
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          try {
            const ready = await preparePhoto(file);
            onChoose({ ...ready, preview: URL.createObjectURL(ready.blob) });
            onError(undefined);
          } catch (caught) {
            onError(errorText(caught, "That photo couldn't be added."));
          }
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
