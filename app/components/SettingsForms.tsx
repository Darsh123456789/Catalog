"use client";

import { useRouter } from "next/navigation";
import { useActionState, useOptimistic, useState, useTransition } from "react";
import { saveProfile, setStreakTarget, setSwitch, type SwitchName } from "@/app/actions/account";
import { keepValues } from "@/lib/forms";
import { Avatar } from "@/app/components/Avatar";
import { errorText, preparePhoto } from "@/lib/photos";
import type { Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

export function ProfileForm({ person }: { person: Profile }) {
  const [state, action, pending] = useActionState(saveProfile, {});
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="font-bold">Name</span>
        <input name="name" key={person.full_name} defaultValue={person.full_name ?? ""} required maxLength={60} autoComplete="name" className="field" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="font-bold">Username</span>
        <input name="username" key={person.username} defaultValue={person.username} required minLength={3} maxLength={30} autoCapitalize="none" autoComplete="off" className="field" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="font-bold">Bio</span>
        <textarea name="bio" key={person.bio} defaultValue={person.bio ?? ""} rows={3} maxLength={200} className="field" />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="btn btn-main">
          Save
        </button>
        <p role="status" className={state.error ? "text-alert" : ""}>
          {pending ? "" : (state.error ?? (state.saved ? "Saved" : ""))}
        </p>
      </div>
    </form>
  );
}

export function AvatarPicker({ person }: { person: Profile }) {
  const router = useRouter();
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();

  function choose(file: File) {
    start(async () => {
      const supabase = createClient();
      const bucket = supabase.storage.from("avatars");
      try {
        const { blob } = await preparePhoto(file, 400);
        const path = `${person.id}/${crypto.randomUUID()}.jpg`;
        const uploaded = await bucket.upload(path, blob, { contentType: "image/jpeg" });
        if (uploaded.error) throw uploaded.error;
        const { error } = await supabase
          .from("profiles")
          .update({ avatar_url: bucket.getPublicUrl(path).data.publicUrl })
          .eq("id", person.id);
        if (error) throw error;
        const old = person.avatar_url?.split("/avatars/")[1];
        if (old) await bucket.remove([old]);
        setMessage(undefined);
        router.refresh();
      } catch (caught) {
        setMessage(errorText(caught, "That photo didn't upload. Try again."));
      }
    });
  }

  return (
    <div className="mb-5 flex items-center gap-4">
      <Avatar person={person} size="lg" />
      <div>
        <label className="btn btn-quiet cursor-pointer focus-within:outline-3 focus-within:outline-ink">
          {pending ? "Uploading…" : "Change photo"}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={pending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) choose(file);
            }}
          />
        </label>
        {message ? <p className="mt-1 text-sm text-alert">{message}</p> : null}
      </div>
    </div>
  );
}

const tiers = [
  { target: 1, name: "Easy" },
  { target: 3, name: "Standard" },
  { target: 5, name: "All in" },
];

export function StreakPicker({ target }: { target: number }) {
  const [chosen, setChosen] = useOptimistic(target);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();
  return (
    <fieldset>
      <legend className="mb-3">How many posts a day keep your streak going? Changes count from today.</legend>
      <div className="grid grid-cols-3 gap-2">
        {tiers.map((tier) => (
          <label
            key={tier.target}
            className="cursor-pointer rounded-lg border border-line p-3 text-center leading-tight hover:border-ink has-checked:border-ink has-checked:bg-tab has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
          >
            <input
              type="radio"
              name="streak"
              className="sr-only"
              checked={chosen === tier.target}
              onChange={() =>
                start(async () => {
                  setChosen(tier.target);
                  setError((await setStreakTarget(tier.target)).error);
                })
              }
            />
            <span className="block text-3xl font-extrabold">{tier.target}</span>
            <span className="text-sm">{tier.name}</span>
          </label>
        ))}
      </div>
      {error ? <p className="mt-2 text-alert">{error}</p> : null}
    </fieldset>
  );
}

export function Switch({
  name,
  on,
  label,
  children,
}: {
  name: SwitchName;
  on: boolean;
  label: string;
  children?: React.ReactNode;
}) {
  const [checked, setChecked] = useOptimistic(on);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();
  return (
    <>
      <label className="flex cursor-pointer items-start justify-between gap-4">
        <span>
          <span className="block font-bold">{label}</span>
          {children ? <span className="block text-muted">{children}</span> : null}
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={(event) => {
            const next = event.target.checked;
            start(async () => {
              setChecked(next);
              setError((await setSwitch(name, next)).error);
            });
          }}
          className="relative mt-1 h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-muted transition-colors before:absolute before:left-1 before:top-1 before:size-5 before:rounded-full before:bg-white before:transition-transform checked:bg-ink checked:before:translate-x-5 checked:before:bg-tab"
        />
      </label>
      {error ? <p className="mt-2 text-alert">{error}</p> : null}
    </>
  );
}
