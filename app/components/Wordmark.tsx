import { Tab } from "@/app/components/Tab";

export function Wordmark({
  size = "mark",
  letters = false,
}: {
  size?: "mark" | "hero";
  /** Splits the word so each letter can move on its own. Decorative uses only. */
  letters?: boolean;
}) {
  return (
    <Tab size={size}>
      {letters
        ? [..."Catalog"].map((letter, i) => (
            <span key={i} className="splash-letter" style={{ "--i": i } as React.CSSProperties}>
              {letter}
            </span>
          ))
        : "Catalog"}
    </Tab>
  );
}
