"use client";

import Link from "next/link";
import { useActionState } from "react";
import { editPost } from "@/app/actions/posts";
import { keepValues } from "@/lib/forms";

export function EditPostForm({
  id,
  caption,
  catalogId,
  catalogs,
  fixed,
}: {
  id: string;
  caption: string;
  catalogId: string;
  catalogs: { id: string; title: string }[];
  fixed: boolean;
}) {
  const [state, action, pending] = useActionState(editPost, {});
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4 px-4 md:px-0">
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
