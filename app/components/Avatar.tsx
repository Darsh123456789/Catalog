import { displayName } from "@/lib/people";

const sizes = {
  sm: "size-[30px] text-[13px] lg:size-8",
  md: "size-[42px] text-lg",
  lg: "size-[60px] text-2xl font-light md:size-20 md:text-3xl",
};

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
      className={`${shape} grid place-items-center bg-seal uppercase text-white`}
    >
      {displayName(person).slice(0, 1)}
    </span>
  );
}
