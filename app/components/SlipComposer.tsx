"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/app/components/Icon";
import { PhotoButton, type Chosen } from "@/app/components/PhotoField";
import { PhotoStrip } from "@/app/components/PhotoStrip";
import { Sheet } from "@/app/components/Sheet";
import { VoiceRecorder } from "@/app/components/Voice";
import { gist, type SharedCard, type Slip } from "@/lib/booth";
import { buzz } from "@/lib/haptics";

export type Draft = {
  text: string;
  photo?: Chosen;
  voice?: { blob: Blob; seconds: number };
  card?: SharedCard;
};

export function SlipComposer({
  replyTo,
  onDropReply,
  startCard,
  onSend,
  onTyping,
}: {
  replyTo: { slip: Slip; name: string } | null;
  onDropReply: () => void;
  startCard: SharedCard | null;
  onSend: (draft: Draft) => void;
  onTyping: () => void;
}) {
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<Chosen | null>(null);
  const [card, setCard] = useState(startCard);
  const [recording, setRecording] = useState(false);
  const [strip, setStrip] = useState(false);
  const [problem, setProblem] = useState<string>();
  const box = useRef<HTMLTextAreaElement>(null);
  const stripSheet = useRef<HTMLDialogElement>(null);
  const ready = Boolean(text.trim() || photo || card);

  useEffect(() => {
    if (replyTo) box.current?.focus();
  }, [replyTo]);

  function send() {
    if (!ready) return;
    buzz("sent");
    onSend({ text: text.trim(), photo: photo ?? undefined, card: card ?? undefined });
    setText("");
    setPhoto(null);
    setCard(null);
    setProblem(undefined);
    box.current?.focus();
  }

  if (recording) {
    return (
      <VoiceRecorder
        onCancel={(why) => {
          setRecording(false);
          setProblem(why);
        }}
        onSend={(voice) => {
          setRecording(false);
          onSend({ text: "", voice });
        }}
      />
    );
  }

  const extra = "flex items-center gap-2.5 border-b border-line px-3 py-2";
  const dropButton = (label: string, drop: () => void) => (
    <button type="button" aria-label={label} onClick={drop} className="ml-auto grid size-11 shrink-0 place-items-center hover:bg-wash">
      <Icon name="close" className="size-4" />
    </button>
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      {problem ? (
        <p role="alert" className="px-3 pt-2 text-alert">
          {problem}
        </p>
      ) : null}
      {replyTo ? (
        <div className={extra}>
          <Icon name="reply" className="size-5 text-muted" />
          <span className="min-w-0">
            <span className="block text-[12.5px] text-muted">Replying to {replyTo.name}</span>
            <span className="block truncate">{gist(replyTo.slip)}</span>
          </span>
          {dropButton("Don't reply to this", onDropReply)}
        </div>
      ) : null}
      {card ? (
        <div className={extra}>
          {card.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={card.photo} alt="" className="h-12 w-10 object-cover" />
          ) : null}
          <span className="min-w-0">
            <span className="block text-[12.5px] text-muted">Sending {card.by}&apos;s card</span>
            <span className="block truncate">{card.caption || "Photo card"}</span>
          </span>
          {dropButton("Don't send the card", () => setCard(null))}
        </div>
      ) : null}
      {photo ? (
        <div className={extra}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.preview} alt={photo.video ? "The start of the video you're sending" : "The photo you're sending"} className="h-20 w-auto" />
          {photo.video ? <span className="text-muted">Video, {photo.video.seconds} sec</span> : null}
          {dropButton("Remove it", () => {
            URL.revokeObjectURL(photo.preview);
            setPhoto(null);
          })}
        </div>
      ) : null}
      <div className="flex items-end gap-0.5 px-1 py-1">
        <PhotoButton videos onChoose={setPhoto} onError={setProblem} />
        <button
          type="button"
          aria-label="Take a photo strip"
          title="Photo strip"
          onClick={() => {
            setStrip(true);
            stripSheet.current?.showModal();
          }}
          className="grid size-11 shrink-0 place-items-center hover:bg-wash"
        >
          <Icon name="strip" className="size-[22px]" />
        </button>
        <textarea
          ref={box}
          value={text}
          rows={1}
          maxLength={2000}
          aria-label="Write a slip"
          placeholder="Pass a slip"
          onChange={(event) => {
            setText(event.target.value);
            if (event.target.value) onTyping();
          }}
          onKeyDown={(event) => {
            // On a phone, Enter makes a new line and the button sends.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            if (!matchMedia("(pointer: fine)").matches) return;
            event.preventDefault();
            send();
          }}
          className="bare field-sizing-content max-h-32 min-h-11 flex-1 resize-none border border-edge px-2.5 py-[9px] focus:border-ink"
        />
        {ready ? (
          <button type="submit" aria-label="Send" className="grid size-11 shrink-0 place-items-center bg-tab text-on-tab hover:bg-tab-deep">
            <Icon name="send" className="size-[22px]" />
          </button>
        ) : (
          <button
            type="button"
            aria-label="Record a voice note"
            title="Voice note"
            onClick={() => {
              buzz();
              setProblem(undefined);
              setRecording(true);
            }}
            className="grid size-11 shrink-0 place-items-center hover:bg-wash"
          >
            <Icon name="mic" className="size-[22px]" />
          </button>
        )}
      </div>
      <Sheet label="Photo strip" sheet={stripSheet} onClose={() => setStrip(false)}>
        {strip ? (
          <PhotoStrip
            onDone={(done) => {
              stripSheet.current?.close();
              buzz("sent");
              onSend({ text: "", photo: { ...done, preview: URL.createObjectURL(done.blob) } });
            }}
          />
        ) : null}
      </Sheet>
    </form>
  );
}
