import type { ReactNode } from "react";

const tones = {
  tab: ["text-tab", "bg-tab text-on-tab"],
  seal: ["text-seal", "bg-seal text-white"],
  quiet: ["text-track", "bg-track text-muted"],
  paper: ["text-paper", "bg-paper text-ink"],
};
const sizes = {
  sm: { edge: "h-[25px] w-2.5 lg:h-7 lg:w-[11px]", body: "h-[25px] px-[3px] text-[12.5px] leading-[26px] lg:h-7 lg:text-[13.5px] lg:leading-[29px]" },
  md: { edge: "h-8 w-3", body: "h-8 px-1 text-[15px] leading-9" },
  mark: { edge: "h-8 w-3 lg:h-9 lg:w-[13px]", body: "h-8 px-[3px] text-[19px] leading-[33px] tracking-[-0.03em] lg:h-9 lg:text-[21px] lg:leading-[37px]" },
  lg: { edge: "h-11 w-4", body: "h-11 px-1 text-[25px] leading-[46px] tracking-[-0.02em]" },
  hero: { edge: "h-20 w-7", body: "h-20 px-2 text-5xl leading-[84px] tracking-[-0.03em]" },
};

/** The divider tab from a card catalog. Everything it sits on belongs to it. */
export function Tab({
  children,
  size = "sm",
  tone = "tab",
  loose = false,
}: {
  children: ReactNode;
  size?: keyof typeof sizes;
  tone?: keyof typeof tones;
  /** Lets the words leave the tab, which then sits behind them as its own layer. */
  loose?: boolean;
}) {
  const [edge, body] = tones[tone];
  const shape = `shrink-0 ${sizes[size].edge} ${edge}`;
  return (
    <span className="flex min-w-0 max-w-full">
      <svg data-shape="" viewBox="0 0 10 25" preserveAspectRatio="none" aria-hidden="true" className={`-mr-px origin-bottom ${shape}`}>
        <path d="M10.500 0C7 0 6 2 5 5.500L2 21C1.500 23.500 1 25 0 25H10.500Z" fill="currentColor" />
      </svg>
      {loose ? (
        <span className={`relative font-medium ${sizes[size].body} text-on-tab`}>
          <span data-shape="" className={`absolute inset-0 origin-bottom ${body}`} />
          <span className="relative">{children}</span>
        </span>
      ) : (
        <span className={`min-w-0 truncate font-medium ${sizes[size].body} ${body}`}>{children}</span>
      )}
      <svg data-shape="" viewBox="0 0 10 25" preserveAspectRatio="none" aria-hidden="true" className={`-ml-px origin-bottom ${shape}`}>
        <path d="M-.5 0C3 0 4 2 5 5.500L8 21C8.500 23.500 9 25 10 25H-.5Z" fill="currentColor" />
      </svg>
    </span>
  );
}
