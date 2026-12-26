import { displayName } from "@/lib/people";

const sizes = { sm: "size-10 text-base", lg: "size-20 text-3xl md:size-24" };

export function Avatar({
  person,
  size = "sm",
}: {
  person: { full_name: string | null; username: string; avatar_url: string | null };
  size?: keyof typeof sizes;
}) {
  const shape = `${sizes[size]} shrink-0 rounded-full`;
  return person.avatar_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={person.avatar_url} alt="" className={`${shape} bg-wash object-cover`} />
  ) : (
    <span
      aria-hidden="true"
      className={`${shape} grid place-items-center bg-ink font-bold uppercase text-white`}
    >
      {displayName(person).slice(0, 1)}
    </span>
  );
}
