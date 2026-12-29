import { Tab } from "@/app/components/Tab";

export function Wordmark({
  size = "mark",
  letters = false,
}: {
  size?: "mark" | "hero";
  /** Splits the word so each letter can move on its own, for the login animation. */
  letters?: boolean;
}) {
  return (
    <Tab size={size} loose={letters}>
      {letters ? (
        <>
          <span className="sr-only">Catalogs</span>
          <span aria-hidden="true">
            {[..."Catalogs"].map((letter, i) => (
              <span key={i} data-letter="">
                {letter}
              </span>
            ))}
          </span>
        </>
      ) : (
        "Catalogs"
      )}
    </Tab>
  );
}
