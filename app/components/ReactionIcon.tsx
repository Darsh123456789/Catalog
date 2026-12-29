import { Icon } from "@/app/components/Icon";
import type { ReactionKind } from "@/lib/reactions";

const FACE = "M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17z";

/** `fill` takes the accent color, `line` is drawn on top. */
export const art: Record<Exclude<ReactionKind, "nod">, { fill: string; line?: string }> = {
  love: { fill: "M12 20.300C5.500 15.800 3.500 12.500 3.500 9.200A4.400 4.400 0 0 1 12 7.400 4.400 4.400 0 0 1 20.500 9.200C20.500 12.500 18.500 15.800 12 20.300z" },
  haha: { fill: FACE, line: "M7.300 10.300q1.300-1.900 2.600 0M14.100 10.300q1.300-1.900 2.600 0M7.700 13.200h8.600a4.300 4.300 0 0 1-8.600 0z" },
  whoa: { fill: FACE, line: "M8.900 9.900v.01M15.100 9.900v.01M12 17.300a1.900 2.200 0 1 0 0-4.400 1.900 2.200 0 0 0 0 4.400z" },
  aw: { fill: FACE, line: "M8.700 10.300v.01M15.300 10.300v.01M8.900 16.200q3.100-2.500 6.200 0M16.900 12.700v2.600" },
  fire: { fill: "M12 21c-3.900 0-6.500-2.500-6.500-6 0-4.500 4.500-6 4-11.500 4 1.500 5 4.500 4.800 7 .9-.5 1.500-1.300 1.700-2.300 1.700 1.700 2.500 4 2.500 6.300C18.500 18.500 15.900 21 12 21z" },
  crown: { fill: "M4.500 18.500 3.500 7.500 8.300 11.300 12 5l3.700 6.300 4.800-3.800-1 11z", line: "M5 15.300h14" },
  hype: { fill: "M13.500 3 5.500 13.500h5.700L10 21l8.500-11h-6z" },
  eyes: {
    fill: "M7.400 18.300c-2.200 0-3.900-2.800-3.900-6.300s1.700-6.300 3.900-6.300 3.900 2.800 3.900 6.300-1.700 6.300-3.900 6.300zM16.600 18.300c-2.200 0-3.900-2.800-3.900-6.300s1.700-6.300 3.900-6.300 3.900 2.800 3.900 6.300-1.700 6.300-3.900 6.300z",
    line: "M8.600 12.800v1.400M17.800 12.800v1.400",
  },
  cheers: { fill: "M5 9h10.500v11.500H5z", line: "M15.500 11.500h2a2.300 2.300 0 0 1 2.300 2.300v1.400a2.300 2.300 0 0 1-2.300 2.300h-2M5 9C3.300 6 6 4 7.800 5.300 9 3 12.600 3.200 13 5.500c2.300-.6 3.600 1.800 2.500 3.500M8.500 12.500v4.500M12 12.500v4.500" },
  miss: { fill: "M12.500 20.500a7.500 7.500 0 1 0 0-15 7.500 7.500 0 0 0 0 15z", line: "M12.500 9v4.200l2.800 1.800M3 8.200 5.800 9.800 7.500 7" },
};

export function ReactionIcon({
  kind,
  className = "size-[23px]",
  muted = false,
}: {
  kind: ReactionKind;
  className?: string;
  /** Just the outline, for one you haven't given. */
  muted?: boolean;
}) {
  if (kind === "nod") return <Icon name="nod" filled className={className} />;
  const { fill, line } = art[kind];
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d={fill} fill={muted ? "none" : "var(--tab)"} stroke="var(--on-fill, currentColor)" />
      {line ? <path d={line} strokeWidth={kind === "eyes" ? 2.400 : 1.400} className="reaction-line" /> : null}
    </svg>
  );
}
