"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { PhotoField, type Chosen } from "@/app/components/PhotoField";
import { errorText, uploadPhotos } from "@/lib/photos";
import { createClient } from "@/utils/supabase/client";

export function FillPageForm({
  userId,
  personId,
  name,
}: {
  userId: string;
  personId: string;
  name: string;
}) {
  const router = useRouter();
  const [photo, setPhoto] = useState<Chosen | null>(null);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!photo) return setError("Add a photo first.");
    setError(null);
    setDone(false);
    start(async () => {
      const supabase = createClient();
      try {
        await uploadPhotos(supabase, userId, [photo], async ([saved]) => {
          const { error: failed } = await supabase.rpc("fill_page", {
            p_about: personId,
            p_photo: saved,
            p_caption: caption,
          });
          if (failed) throw failed;
        });
        URL.revokeObjectURL(photo.preview);
        setPhoto(null);
        setCaption("");
        setDone(true);
        router.refresh();
      } catch (caught) {
        setError(errorText(caught, "Your page wasn't added. Try again."));
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {done ? (
        <p role="status" className="bg-tab px-3 py-3 text-on-tab">
          Page filled. You can{" "}
          <Link href="/pages" className="font-medium underline underline-offset-2">
            open one of yours
          </Link>{" "}
          now.
        </p>
      ) : null}
      <PhotoField photo={photo} onChange={setPhoto} />
      <input
        value={caption}
        onChange={(event) => setCaption(event.target.value)}
        aria-label="Caption (optional)"
        placeholder="Caption (optional)"
        maxLength={500}
        className="field"
      />
      <p className="text-muted">
        {name} sees that you filled a page, but not the photo until they open it. After that, they can
        choose to show it to their regulars.
      </p>
      {error ? (
        <p role="alert" className="text-alert">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-main min-h-12">
        {pending ? "Adding…" : "Fill the page"}
      </button>
    </form>
  );
}
