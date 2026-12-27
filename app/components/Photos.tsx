"use client";

import { useRef, useState } from "react";
import { Icon } from "@/app/components/Icon";
import type { Photo } from "@/types/database";

const ratioOf = (photo: Photo) => (photo.width && photo.height ? photo.width / photo.height : 0.8);

export function Photos({ photos, alt }: { photos: Photo[]; alt: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  // The first photo sets the frame, between 4:5 and wide, so swiping never moves the page.
  const frame = Math.min(1.91, Math.max(0.8, ratioOf(photos[0])));

  function go(step: number) {
    const el = strip.current;
    el?.scrollTo({ left: (index + step) * el.clientWidth, behavior: "smooth" });
  }

  return (
    <div>
      <div className="relative bg-wash">
        <div
          ref={strip}
          tabIndex={photos.length > 1 ? 0 : undefined}
          role={photos.length > 1 ? "group" : undefined}
          aria-label={photos.length > 1 ? `${photos.length} photos` : undefined}
          onScroll={(event) => {
            const el = event.currentTarget;
            if (el.clientWidth) setIndex(Math.round(el.scrollLeft / el.clientWidth));
          }}
          className="flex aspect-(--frame) snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] lg:aspect-[3/2]"
          style={{ "--frame": frame } as React.CSSProperties}
        >
          {photos.map((photo, i) => {
            // Photos fill the frame when that trims little, and otherwise show whole.
            const ratio = ratioOf(photo);
            const trims = Math.max(ratio / frame, frame / ratio) > 1.35;
            const trimsWide = ratio < 1.2 || ratio > 1.95;
            return (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={photo.url}
                src={photo.url}
                alt={photos.length > 1 ? `${alt}, ${i + 1} of ${photos.length}` : alt}
                loading={i > 1 ? "lazy" : undefined}
                className={`size-full shrink-0 snap-start ${trims ? "object-contain" : "object-cover"} ${
                  trimsWide ? "lg:object-contain" : "lg:object-cover"
                }`}
              />
            );
          })}
        </div>
        {index > 0 ? <Arrow side="left" onClick={() => go(-1)} /> : null}
        {index < photos.length - 1 ? <Arrow side="right" onClick={() => go(1)} /> : null}
      </div>
      {photos.length > 1 ? (
        <div aria-hidden="true" className="mt-0.5 flex h-0.5 gap-0.5">
          {photos.map((photo, i) => (
            <span
              key={photo.url}
              className={`flex-1 transition-colors duration-200 ${i === index ? "bg-ink" : "bg-line"}`}
            />
          ))}
        </div>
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
      className={`absolute top-1/2 hidden h-[52px] w-11 -translate-y-1/2 place-items-center bg-paper hover:bg-tab hover:text-on-tab pointer-fine:grid ${
        side === "left" ? "left-0" : "right-0"
      }`}
    >
      <Icon name={side} className="size-5" />
    </button>
  );
}
