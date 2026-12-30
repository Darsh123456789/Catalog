"use client";

import { useRouter } from "next/navigation";
import { useActionState, useOptimistic, useState, useTransition } from "react";
import { saveProfile, saveProfileLook, setStreakTarget, setSwitch, type SwitchName } from "@/app/actions/account";
import { keepValues } from "@/lib/forms";
import { Choice, Swatches } from "@/app/components/Swatches";
import { Avatar } from "@/app/components/Avatar";
import { errorText, preparePhoto } from "@/lib/photos";
import type { FullProfile, Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

export function ProfileForm({ person }: { person: FullProfile }) {
  const [state, action, pending] = useActionState(saveProfile, {});
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="font-medium">Name</span>
        <input name="name" key={person.full_name} defaultValue={person.full_name ?? ""} required maxLength={60} autoComplete="name" className="field" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="font-medium">Username</span>
        <input name="username" key={person.username} defaultValue={person.username} required minLength={3} maxLength={30} autoCapitalize="none" autoComplete="off" className="field" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="font-medium">Right now</span>
        <input name="now" key={person.now_line} defaultValue={person.now_line ?? ""} maxLength={80} placeholder="Studying for finals" autoComplete="off" className="field" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="font-medium">Bio</span>
        <textarea name="bio" key={person.bio} defaultValue={person.bio ?? ""} rows={3} maxLength={200} className="field" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="font-medium">Link</span>
        <input name="link" key={person.link} defaultValue={person.link ?? ""} maxLength={200} inputMode="url" autoCapitalize="none" placeholder="example.com" autoComplete="off" className="field" />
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

const facts = [["cards", "How many cards"], ["friends", "How many regulars"], ["streak", "Your streak"], ["score", "Predictions you got right"]] as const;

export function ProfileLookForm({ person }: { person: FullProfile }) {
  const [state, action, pending] = useActionState(saveProfileLook, {});
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-5">
      <Swatches label="Color" name="color" none="Default" start={person.color ?? ""} />
      <Choice legend="Your photo" name="shape" options={[["round", "Round"], ["square", "Square"], ["tab", "Tab"]] as const} start={person.photo_shape ?? "round"} />
      <Choice legend="Cards across" name="grid" options={[["3", "Three"], ["2", "Two, bigger"]] as const} start={person.grid === 2 ? "2" : "3"} />
      <fieldset>
        <legend className="mb-1 font-medium">Show on your profile</legend>
        {facts.map(([id, label]) => (
          <label key={id} className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
            {label}
            <input type="checkbox" role="switch" name="shown" value={id} defaultChecked={!person.hidden.includes(id)} className="switch !mt-0" />
          </label>
        ))}
      </fieldset>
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
        {message ? <p className="mt-1 text-alert">{message}</p> : null}
      </div>
    </div>
  );
}

/** The wide photo across the top of your profile. */
export function CoverPicker({ person }: { person: FullProfile }) {
  const router = useRouter();
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();

  function save(file: File | null) {
    start(async () => {
      const supabase = createClient();
      const bucket = supabase.storage.from("avatars");
      try {
        let url: string | null = null;
        if (file) {
          const { blob } = await preparePhoto(file, 1500);
          const path = `${person.id}/${crypto.randomUUID()}.jpg`;
          const uploaded = await bucket.upload(path, blob, { contentType: "image/jpeg" });
          if (uploaded.error) throw new Error("That photo didn't upload. Try a smaller one.");
          url = bucket.getPublicUrl(path).data.publicUrl;
        }
        const { error } = await supabase.from("profiles").update({ cover_url: url }).eq("id", person.id);
        if (error) throw new Error("Your cover didn't change. Try again.");
        const old = person.cover_url?.split("/avatars/")[1];
        if (old) await bucket.remove([old]);
        setMessage(undefined);
        router.refresh();
      } catch (caught) {
        setMessage(errorText(caught, "That photo didn't upload. Try again."));
      }
    });
  }

  return (
    <div className="mb-5">
      <div className="relative h-32 bg-tab md:h-40">
        {person.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={person.cover_url} alt="Your cover" className="size-full object-cover" />
        ) : null}
        <div className="absolute bottom-0 left-0 flex">
          <label className="btn cursor-pointer bg-paper hover:bg-wash focus-within:outline-2 focus-within:outline-ink">
            {pending ? "Saving…" : person.cover_url ? "Change cover" : "Add a cover photo"}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={pending}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) save(file);
              }}
            />
          </label>
          {person.cover_url ? (
            <button type="button" disabled={pending} className="btn border-l border-line bg-paper hover:bg-wash" onClick={() => save(null)}>
              Remove
            </button>
          ) : null}
        </div>
      </div>
      {message ? (
        <p role="alert" className="mt-1 text-alert">
          {message}
        </p>
      ) : null}
    </div>
  );
}

const tiers = [
  { target: 1, name: "Standard" },
  { target: 3, name: "Keen" },
  { target: 5, name: "All in" },
];

export function StreakPicker({ target }: { target: number }) {
  const [chosen, setChosen] = useOptimistic(target);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();
  return (
    <fieldset>
      <legend className="mb-3">How many cards a day keep your streak going? Changes count from today.</legend>
      <div className="grid grid-cols-3 gap-2">
        {tiers.map((tier) => (
          <label
            key={tier.target}
            className="cursor-pointer border border-line p-3 text-center leading-tight hover:border-ink has-checked:border-tab has-checked:bg-tab has-checked:text-on-tab has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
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
            <span className="block text-[31px] font-light">{tier.target}</span>
            <span>{tier.name}</span>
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
      <label className="flex min-h-11 cursor-pointer items-start justify-between gap-4">
        <span>
          <span className="block font-medium">{label}</span>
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
          className="switch"
        />
      </label>
      {error ? <p className="mt-2 text-alert">{error}</p> : null}
    </>
  );
}
