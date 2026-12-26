"use client";

import { useRef, useState } from "react";
import { Icon } from "@/app/components/Icon";
import type { Photo } from "@/types/database";

export function Photos({ photos, alt }: { photos: Photo[]; alt: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const first = photos[0];
  // The first photo sets the frame, within limits, so swiping never moves the page.
  const ratio =
    first.width && first.height
      ? Math.min(1.8, Math.max(0.8, first.width / first.height))
      : undefined;

  function go(step: number) {
    const el = strip.current;
    el?.scrollTo({ left: (index + step) * el.clientWidth, behavior: "smooth" });
  }

  return (
    <div className="relative bg-wash md:overflow-hidden md:rounded-b-lg md:rounded-tr-lg">
      <div
        ref={strip}
        tabIndex={photos.length > 1 ? 0 : undefined}
        role={photos.length > 1 ? "group" : undefined}
        aria-label={photos.length > 1 ? `${photos.length} photos` : undefined}
        onScroll={(event) => {
          const el = event.currentTarget;
          if (el.clientWidth) setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
        style={ratio ? { aspectRatio: ratio } : undefined}
      >
        {photos.map((photo, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={photo.url}
            src={photo.url}
            alt={photos.length > 1 ? `${alt}, ${i + 1} of ${photos.length}` : alt}
            loading={i > 1 ? "lazy" : undefined}
            className={`w-full shrink-0 snap-center object-contain ${ratio ? "h-full" : "max-h-[80vh]"}`}
          />
        ))}
      </div>
      {photos.length > 1 ? (
        <>
          <span className="absolute right-3 top-3 rounded-md bg-ink/85 px-2 py-0.5 text-sm font-semibold tabular-nums text-white">
            {index + 1} of {photos.length}
          </span>
          {index > 0 ? <Arrow side="left" onClick={() => go(-1)} /> : null}
          {index < photos.length - 1 ? <Arrow side="right" onClick={() => go(1)} /> : null}
        </>
      ) : null}
    </div>
  );
}

function Arrow({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === "left" ? "Previous photo" : "Next photo"}
      className={`absolute top-1/2 hidden size-11 -translate-y-1/2 place-items-center rounded-lg bg-paper/95 hover:bg-tab pointer-fine:grid ${
        side === "left" ? "left-3" : "right-3"
      }`}
    >
      <Icon name={side} />
    </button>
  );
}
