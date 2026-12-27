"use client";

import Link from "next/link";
import { useActionState } from "react";
import { editPost } from "@/app/actions/posts";
import { AudiencePicker } from "@/app/components/AudiencePicker";
import { keepValues } from "@/lib/forms";
import type { Audience, Profile } from "@/types/database";

export function EditPostForm({
  id,
  caption,
  catalogId,
  catalogs,
  fixed,
  inPass,
  friends,
  audience,
  people,
}: {
  id: string;
  caption: string;
  catalogId: string;
  catalogs: { id: string; title: string }[];
  fixed: boolean;
  inPass: boolean;
  friends: Profile[];
  audience: Audience;
  people: string[];
}) {
  const [state, action, pending] = useActionState(editPost, {});
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-5 px-3 md:px-0">
      <input type="hidden" name="postId" value={id} />
      <label className="flex flex-col gap-1.5">
        <span className="font-bold">Caption</span>
        <textarea name="caption" defaultValue={caption} rows={5} maxLength={2200} className="field" />
      </label>
      {fixed ? (
        <input type="hidden" name="catalogId" value={catalogId} />
      ) : (
        <label className="flex flex-col gap-1.5">
          <span className="font-bold">Catalog</span>
          <select name="catalogId" defaultValue={catalogId} className="field">
            <option value="">None</option>
            {catalogs.map((catalog) => (
              <option key={catalog.id} value={catalog.id}>
                {catalog.title}
              </option>
            ))}
          </select>
        </label>
      )}
      {inPass ? (
        <p className="text-muted">Everyone in this pass can see its photos.</p>
      ) : (
        <AudiencePicker friends={friends} audience={audience} people={people} />
      )}
      {state.error ? (
        <p role="alert" className="text-alert">
          {state.error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="btn btn-main">
          Save changes
        </button>
        <Link href={`/post/${id}`} className="btn btn-quiet">
          Cancel
        </Link>
      </div>
    </form>
  );
}
