import { Photos } from "@/app/components/Photos";
import { PersonRow } from "@/app/components/PersonRow";
import { displayName } from "@/lib/people";
import { requireMember } from "@/lib/member";
import { signPhotos } from "@/lib/posts";
import type { ExplorePerson } from "@/types/database";

export async function Explore() {
  const { supabase } = await requireMember();
  // Who may appear here, and which photos, is decided in the database.
  const { data, error } = await supabase.rpc("explore_posts");
  // Suggestions are extra: if they fail, the feed above should still show.
  if (error || !data?.length) return null;
  const people = data as ExplorePerson[];
  const urls = await signPhotos(
    supabase,
    people.flatMap((person) => person.preview.map((photo) => photo.path)),
  );

  return (
    <section className="mt-10">
      <h2 className="mb-6 flex items-center gap-3 px-4 text-sm font-semibold text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line md:px-0">
        Explore New Friends
      </h2>
      <ul className="flex flex-col gap-10">
        {people.map((person) => {
          const photos = person.preview.flatMap((photo) => {
            const url = urls.get(photo.path);
            return url ? [{ url, width: photo.width, height: photo.height }] : [];
          });
          const hidden = person.photo_count - photos.length;
          return (
            <li key={person.post_id}>
              <div className="mb-3 px-4 md:px-0">
                <PersonRow
                  person={{ ...person, id: person.author_id }}
                  friendship="none"
                  note={
                    person.mutual_friends
                      ? `${person.mutual_friends} mutual ${person.mutual_friends === 1 ? "friend" : "friends"}`
                      : undefined
                  }
                />
              </div>
              {photos.length ? <Photos photos={photos} alt={`Photo by ${displayName(person)}`} /> : null}
              {person.caption ? (
                <p className="line-clamp-2 break-words px-4 pt-3 md:px-0">{person.caption}</p>
              ) : null}
              {hidden > 0 ? (
                <p className="px-4 pt-1 text-sm text-muted md:px-0">
                  {hidden} more {hidden === 1 ? "photo" : "photos"} for friends
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
