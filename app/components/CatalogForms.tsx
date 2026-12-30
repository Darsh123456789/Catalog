"use client";

import { useActionState, useState, useTransition } from "react";
import {
  createCatalog,
  editCatalog,
  invite,
  joinCatalog,
  removeMember,
} from "@/app/actions/catalogs";
import { Swatches } from "@/app/components/Swatches";
import { Avatar } from "@/app/components/Avatar";
import { keepValues } from "@/lib/forms";
import { displayName } from "@/lib/people";
import type { Catalog, FormState, Profile } from "@/types/database";

const checkRow =
  "flex min-h-12 cursor-pointer items-center gap-3 px-2 hover:bg-wash";
const checkBox = "size-5 shrink-0 accent-ink";

export function NewCatalogForm({ friends }: { friends: Profile[] }) {
  const [state, action, pending] = useActionState(createCatalog, {});
  const [sealed, setSealed] = useState(false);
  const [local, setLocal] = useState("");
  // The picker gives a time without a zone; only this browser knows which one it means.
  const opensAt = local && !isNaN(Date.parse(local)) ? new Date(local).toISOString() : "";

  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-6 px-3 md:px-0">
      <label className="flex flex-col gap-1.5">
        <span className="font-bold">Name</span>
        <input name="title" required maxLength={80} placeholder="Spring break" className="field" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="font-bold">
          Description <span className="font-normal text-muted">(optional)</span>
        </span>
        <textarea name="description" rows={2} maxLength={500} className="field" />
      </label>

      <Swatches label="Color" name="color" none="Default" />

      <fieldset>
        <legend className="mb-1 font-bold">Who can add to it?</legend>
        {friends.length ? (
          <>
            <p className="mb-2 text-muted">You can. Pick regulars to invite, or do it later.</p>
            <ul className="-mx-2 max-h-72 overflow-y-auto">
              {friends.map((friend) => (
                <li key={friend.id}>
                  <label className={checkRow}>
                    <input type="checkbox" name="friend" value={friend.id} className={checkBox} />
                    <Avatar person={friend} />
                    <span className="truncate font-semibold">{displayName(friend)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-muted">Just you for now. Once you have some regulars, you can invite them.</p>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-1 font-bold">Who can see it?</legend>
        <div className="-mx-2">
          <label className={checkRow}>
            <input type="radio" name="visibility" value="friends" defaultChecked className={checkBox} />
            Regulars, plus anyone invited
          </label>
          <label className={checkRow}>
            <input type="radio" name="visibility" value="private" className={checkBox} />
            Only people invited
          </label>
        </div>
      </fieldset>

      <div>
        <label className="-mx-2 flex cursor-pointer items-start gap-3 p-2 hover:bg-wash">
          <input
            type="checkbox"
            name="sealed"
            checked={sealed}
            onChange={(event) => setSealed(event.target.checked)}
            className={`mt-0.5 ${checkBox}`}
          />
          <span>
            <span className="block font-bold">Seal it until later</span>
            <span className="block text-muted">
              Nobody, including you, sees what others add until it opens.
            </span>
          </span>
        </label>
        {sealed ? (
          <label className="mt-3 flex flex-col gap-1.5">
            <span className="font-bold">Opens on</span>
            <input
              type="datetime-local"
              value={local}
              onChange={(event) => setLocal(event.target.value)}
              required
              className="field"
            />
            <span className="text-sm text-muted">This can&apos;t be changed later.</span>
          </label>
        ) : null}
        <input type="hidden" name="opensAt" value={opensAt} />
      </div>

      {state.error ? (
        <p role="alert" className="text-alert">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-main min-h-12">
        Create catalog
      </button>
    </form>
  );
}

export function EditCatalogForm({ catalog }: { catalog: Catalog }) {
  const [state, action, pending] = useActionState(editCatalog, {});
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4">
      <input type="hidden" name="catalogId" value={catalog.id} />
      <label className="flex flex-col gap-1.5">
        <span className="font-bold">Name</span>
        <input name="title" defaultValue={catalog.title} required maxLength={80} className="field" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="font-bold">Description</span>
        <textarea name="description" defaultValue={catalog.description ?? ""} rows={3} maxLength={500} className="field" />
      </label>
      <Swatches label="Color" name="color" none="Default" start={catalog.color ?? ""} />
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

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const run = (action: () => Promise<FormState>) =>
    start(async () => setError((await action())?.error));
  return { pending, error, run };
}

export function Invitation({ catalogId, userId, from }: { catalogId: string; userId: string; from: string }) {
  const { pending, error, run } = useAction();
  return (
    <div className="mt-4 bg-wash p-4">
      <p className="mb-3 font-bold">{from} invited you to add to this catalog.</p>
      <div className="flex gap-2">
        <button type="button" disabled={pending} className="btn btn-main" onClick={() => run(() => joinCatalog(catalogId))}>
          Join
        </button>
        <button type="button" disabled={pending} className="btn bg-paper text-ink hover:bg-line" onClick={() => run(() => removeMember(catalogId, userId))}>
          No thanks
        </button>
      </div>
      {error ? <p className="mt-2 text-alert">{error}</p> : null}
    </div>
  );
}

export function MemberButton({
  catalogId,
  personId,
  name,
  mode,
}: {
  catalogId: string;
  personId: string;
  name: string;
  mode: "invite" | "remove";
}) {
  const { pending, error, run } = useAction();
  return (
    <div className="max-w-60 text-right">
      <button
        type="button"
        disabled={pending}
        aria-label={`${mode === "invite" ? "Invite" : "Remove"} ${name}`}
        className={`btn ${mode === "invite" ? "btn-main" : "btn-quiet"}`}
        onClick={() =>
          run(() => (mode === "invite" ? invite(catalogId, personId) : removeMember(catalogId, personId)))
        }
      >
        {mode === "invite" ? "Invite" : "Remove"}
      </button>
      {error ? <p className="mt-1 text-sm text-alert">{error}</p> : null}
    </div>
  );
}

export function LeaveButton({
  label,
  question,
  catalogId,
  userId,
}: {
  label: string;
  question: string;
  catalogId: string;
  userId: string;
}) {
  const [asking, setAsking] = useState(false);
  const { pending, error, run } = useAction();
  if (!asking) {
    return (
      <button type="button" className="btn btn-quiet text-alert" onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <div>
      <p className="mb-3">{question}</p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          className="btn bg-alert text-paper"
          onClick={() =>
            run(() => removeMember(catalogId, userId))
          }
        >
          {label}
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => setAsking(false)}>
          Cancel
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
