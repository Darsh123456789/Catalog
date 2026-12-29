import { displayName } from "@/lib/people";

const sizes = {
  sm: "size-[30px] text-[13px] lg:size-8",
  md: "size-[42px] text-lg",
  lg: "size-[60px] text-2xl font-light md:size-20 md:text-3xl",
};

export function Avatar({
  person,
  size = "sm",
  shape: cut = null,
}: {
  person: { full_name: string | null; username: string; avatar_url: string | null };
  size?: keyof typeof sizes;
  /** Round, unless its owner chose otherwise for their profile. */
  shape?: "square" | "tab" | null;
}) {
  const shape = `${sizes[size]} shrink-0 ${cut === "tab" ? "[clip-path:polygon(17%_0,83%_0,100%_100%,0_100%)]" : cut ? "" : "rounded-full"}`;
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
