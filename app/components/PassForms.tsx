"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { displayName } from "@/lib/people";
import { errorText, preparePhoto, uploadPhotos, type ReadyPhoto } from "@/lib/photos";
import type { Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

function FriendChoice({
  friends,
  value,
  onChange,
  finish,
}: {
  friends: Profile[];
  value: string;
  onChange: (id: string) => void;
  finish?: string;
}) {
  const row = "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-wash";
  return (
    <fieldset>
      <legend className="mb-1 font-bold">Who&apos;s next?</legend>
      <ul className="-mx-2 max-h-72 overflow-y-auto">
        {friends.map((friend) => (
          <li key={friend.id}>
            <label className={row}>
              <input
                type="radio"
                name="next"
                checked={value === friend.id}
                onChange={() => onChange(friend.id)}
                className="size-5 shrink-0 accent-ink"
              />
              <Avatar person={friend} />
              <span className="truncate font-semibold">{displayName(friend)}</span>
            </label>
          </li>
        ))}
        {finish ? (
          <li>
            <label className={row}>
              <input
                type="radio"
                name="next"
                checked={value === "finish"}
                onChange={() => onChange("finish")}
                className="size-5 shrink-0 accent-ink"
              />
              {finish}
            </label>
          </li>
        ) : null}
      </ul>
    </fieldset>
  );
}

/** Takes the first photo of a new pass, or your turn in one that's under way. */
export function TurnForm({
  userId,
  friends,
  passId,
}: {
  userId: string;
  friends: Profile[];
  passId?: string;
}) {
  const router = useRouter();
  const [photo, setPhoto] = useState<(ReadyPhoto & { preview: string }) | null>(null);
  const [caption, setCaption] = useState("");
  const [title, setTitle] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function choose(file: File) {
    setError(null);
    try {
      const ready = await preparePhoto(file);
      if (photo) URL.revokeObjectURL(photo.preview);
      setPhoto({ ...ready, preview: URL.createObjectURL(ready.blob) });
    } catch (caught) {
      setError(errorText(caught, "That photo couldn't be added."));
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!photo) return setError("Add a photo first.");
    if (!next) return setError("Pick who goes next.");
    setError(null);
    start(async () => {
      const supabase = createClient();
      try {
        const id = await uploadPhotos(supabase, userId, [photo], async ([saved]) => {
          const { data, error: failed } = passId
            ? await supabase.rpc("take_turn", {
                p_pass: passId,
                p_caption: caption,
                p_photo: saved,
                p_next: next === "finish" ? null : next,
              })
            : await supabase.rpc("start_pass", {
                p_title: title,
                p_caption: caption,
                p_photo: saved,
                p_next: next,
              });
          if (failed) throw failed;
          return passId ?? (data as string);
        });
        URL.revokeObjectURL(photo.preview);
        setPhoto(null);
        setCaption("");
        setTitle("");
        setNext("");
        if (!passId) router.push(`/pass/${id}`);
        router.refresh();
      } catch (caught) {
        setError(errorText(caught, "That didn't go through. Try again."));
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <label className="relative grid min-h-52 cursor-pointer place-items-center overflow-hidden rounded-lg bg-wash hover:bg-line focus-within:outline-3 focus-within:outline-ink">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo.preview} alt="Your photo" className="max-h-96 w-full object-contain" />
        ) : (
          <span className="flex flex-col items-center gap-2 font-semibold">
            <Icon name="camera" className="size-10" />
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
      <input
        value={caption}
        onChange={(event) => setCaption(event.target.value)}
        aria-label="Caption (optional)"
        placeholder="Caption (optional)"
        maxLength={2200}
        className="field"
      />
      {passId ? null : (
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          aria-label="Name this pass (optional)"
          placeholder="Name this pass, like Saturday (optional)"
          maxLength={80}
          className="field"
        />
      )}
      <FriendChoice
        friends={friends}
        value={next}
        onChange={setNext}
        finish={passId ? "Nobody. Finish it here" : undefined}
      />
      {error ? (
        <p role="alert" className="text-alert">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-main min-h-12 text-lg">
        {pending ? "Sending…" : next === "finish" ? "Add photo and finish" : "Pass the camera"}
      </button>
    </form>
  );
}

export function RepassForm({ passId, friends }: { passId: string; friends: Profile[] }) {
  const router = useRouter();
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!next) return setError("Pick who goes next.");
        start(async () => {
          const { error: failed } = await createClient().rpc("repass", {
            p_pass: passId,
            p_next: next === "finish" ? null : next,
          });
          setError(failed ? errorText(failed, "That didn't work. Try again.") : null);
          if (!failed) router.refresh();
        });
      }}
    >
      <FriendChoice friends={friends} value={next} onChange={setNext} finish="Nobody. Finish it here" />
      {error ? (
        <p role="alert" className="text-alert">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-main self-start">
        {next === "finish" ? "Finish" : "Pass the camera"}
      </button>
    </form>
  );
}

export function DeclineButton({ passId }: { passId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <div className="mt-4">
      <button
        type="button"
        disabled={pending}
        className="link min-h-11"
        onClick={() =>
          start(async () => {
            const { error } = await createClient().rpc("decline_turn", { p_pass: passId });
            setFailed(Boolean(error));
            if (!error) {
              router.push("/");
              router.refresh();
            }
          })
        }
      >
        I can&apos;t, give the camera back
      </button>
      {failed ? <p className="text-alert">That didn&apos;t work. Try again.</p> : null}
    </div>
  );
}
