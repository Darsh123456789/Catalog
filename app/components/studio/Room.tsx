"use client";

import { createPortal } from "react-dom";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Finish } from "@/app/components/studio/Finish";
import { Shoot } from "@/app/components/studio/Shoot";
import { errorText, preparePhoto, type ReadyPhoto } from "@/lib/photos";
import { newEdit, type Clip, type Edit, type Made, type Source } from "@/lib/studio/edit";
import { makePhoto, makeVideo, measure } from "@/lib/studio/make";
import { isVideoFile, prepareVideo } from "@/lib/video";

export type StudioProps = {
  /** Photos only, unless this is set. */
  videos?: boolean;
  /** Opens this to be changed, instead of the camera. */
  start?: Made | ReadyPhoto;
  onDone: (ready: ReadyPhoto, made: Made) => void;
  /** Takes several files at once. Without it, one is picked and opened here. */
  onFiles?: (files: File[]) => void;
  onClose: () => void;
};

/** A photo or video as it was picked, ready to be changed. */
export async function untouched(ready: ReadyPhoto): Promise<Made> {
  if (!ready.video) return { source: { kind: "photo", blob: ready.blob }, edit: newEdit(accent()) };
  const { blob } = ready.video;
  const seconds = (await measure(blob)) || ready.video.seconds;
  return { source: { kind: "video", clips: [{ blob, seconds, zoom: 1, mirror: false }] }, edit: { ...newEdit(accent()), to: seconds } };
}

const accent = () => getComputedStyle(document.documentElement).getPropertyValue("--tab").trim() || "#cfdd8b";
const upright = () => innerHeight > innerWidth;

/** The camera and everything after it, over the whole screen. */
export default function Room({ videos = false, start, onDone, onFiles, onClose }: StudioProps) {
  const room = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [edit, setEdit] = useState<Edit>(() => (start && "edit" in start ? start.edit : undefined) ?? { ...newEdit(accent()), shape: upright() ? "tall" : "whole" });
  const [source, setSource] = useState<Source | null>(start && "edit" in start ? start.source : null);
  const [clips, setClips] = useState<Clip[]>([]);
  // Picked from the phone, so "back" closes instead of going to the camera.
  const [fromCamera, setFromCamera] = useState(false);
  const [making, setMaking] = useState<number | null>(null);
  const [reading, setReading] = useState<number | null>(start && !("edit" in start) ? 0 : null);
  const [problem, setProblem] = useState<string>();
  // What was done to a video before going back to film more of it.
  const kept = useRef<Edit>(null);
  const stop = useRef<AbortController>(null);

  useLayoutEffect(() => {
    const dialog = room.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => {
    if (!start || "edit" in start) return;
    let gone = false;
    untouched(start).then(
      (made) => {
        if (gone) return;
        setEdit(made.edit);
        setSource(made.source);
        setReading(null);
      },
      () => !gone && onClose(),
    );
    return () => {
      gone = true;
    };
  }, [start, onClose]);

  const change = useCallback((next: Partial<Edit> | ((now: Edit) => Partial<Edit>)) => setEdit((now) => ({ ...now, ...(typeof next === "function" ? next(now) : next) })), []);
  const shot = useCallback((taken: Source, next: Partial<Edit>) => {
    setProblem(undefined);
    const before = taken.kind === "video" ? kept.current : null;
    kept.current = null;
    setEdit((now) =>
      before
        ? { ...before, filter: now.filter, strength: now.strength, adjust: now.adjust, shape: now.shape, from: Math.min(before.from, (next.to ?? 1) - 0.5), to: next.to ?? before.to }
        : { ...now, ...next },
    );
    setFromCamera(true);
    setSource(taken);
  }, []);

  async function open(files: File[]) {
    if (!files.length) return;
    if (files.length > 1 && onFiles) return onFiles(files);
    const [file] = files;
    setProblem(undefined);
    setReading(0);
    try {
      let picked: ReadyPhoto;
      if (isVideoFile(file)) {
        if (!videos) throw new Error("Only a photo works here.");
        // Shrunk first: some phones film in ways not every browser can play back.
        const { ready, note } = await prepareVideo(file, setReading);
        picked = ready;
        setProblem(note);
      } else picked = await preparePhoto(file, 2200);
      const made = await untouched(picked);
      setEdit(made.edit);
      setFromCamera(false);
      setSource(made.source);
    } catch (caught) {
      setProblem(errorText(caught, "That couldn't be opened."));
    }
    setReading(null);
  }

  async function use() {
    if (!source) return;
    setProblem(undefined);
    setMaking(0);
    stop.current = new AbortController();
    const { signal } = stop.current;
    try {
      const done =
        source.kind === "photo" ? await makePhoto(source.blob, edit) : await makeVideo(source.clips, edit, setMaking, signal);
      if (!signal.aborted) return onDone(done, { source, edit });
    } catch (caught) {
      if (!signal.aborted) setProblem(errorText(caught, "That couldn't be made. Try again."));
    }
    setMaking(null);
  }

  const leave = () => {
    if (making !== null) return stop.current?.abort();
    if (!source || !fromCamera) return onClose();
    setProblem(undefined);
    setSource(null);
    kept.current = source.kind === "video" ? edit : null;
    // The next shot starts from the same filter, without the last one's words.
    setEdit((now) => ({ ...newEdit(now.accent), filter: now.filter, strength: now.strength, adjust: now.adjust, shape: now.shape }));
  };

  // Outside whatever form opened it, so nothing here can send that form.
  return createPortal(
    <dialog
      ref={room}
      aria-label={source ? "Make it yours" : "Camera"}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      className="viewer studio"
    >
      <div className="relative h-full overflow-hidden">
        {source ? (
          <Finish
            source={source}
            edit={edit}
            change={change}
            making={making}
            problem={problem}
            back={fromCamera ? (source.kind === "video" ? "Film more" : "Retake") : "Close"}
            onBack={leave}
            onUse={() => void use()}
            onStop={() => stop.current?.abort()}
          />
        ) : start ? null : (
          <Shoot videos={videos} edit={edit} change={change} clips={clips} setClips={setClips} onShot={shot} onFiles={() => picker.current?.click()} onClose={onClose} />
        )}
        {reading !== null ? (
          <p role="status" className="absolute inset-0 z-30 grid place-items-center bg-[#101513]/85 tabular-nums">
            Opening it{reading ? `, ${Math.round(reading * 100)}%` : "…"}
          </p>
        ) : null}
        {problem && !source ? (
          <p role="alert" className="absolute inset-x-3 top-16 z-30 bg-paper p-3 text-ink">
            {problem}
          </p>
        ) : null}
        <input
          ref={picker}
          type="file"
          accept={videos ? "image/*,video/*" : "image/*"}
          multiple={Boolean(onFiles)}
          hidden
          aria-label="Choose from your phone"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            void open(files);
          }}
        />
      </div>
    </dialog>,
    document.body,
  );
}
