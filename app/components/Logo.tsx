/**
 * Seven catalog tabs on a wheel, one for each letter of Catalog, making a C. The
 * last one stands a little proud, in the chosen color: the card you've just pulled.
 */
const TABS = [
  "M42.48 38.60L53.82 47.42Q56.36 49.53 53.77 51.41L43.74 58.70Q41.15 60.58 39.92 57.52L35.04 44.01Z",
  "M35.37 43.92L37.90 58.06Q38.37 61.33 35.19 60.99L22.85 59.70Q19.67 59.36 20.82 56.26L26.22 42.96Z",
  "M26.53 43.11L18.94 55.31Q17.11 58.06 14.97 55.68L6.67 46.46Q4.53 44.08 7.45 42.55L20.38 36.28Z",
  "M20.50 36.60L6.70 40.59Q3.50 41.40 3.50 38.20L3.50 25.80Q3.50 22.60 6.70 23.41L20.50 27.40Z",
  "M20.38 27.72L7.45 21.45Q4.53 19.92 6.67 17.54L14.97 8.32Q17.11 5.94 18.94 8.69L26.53 20.89Z",
  "M26.22 21.04L20.82 7.74Q19.67 4.64 22.85 4.30L35.19 3.01Q38.37 2.67 37.90 5.94L35.37 20.08Z",
  "M36.80 17.57L41.69 4.06Q42.91 0.99 45.50 2.87L55.53 10.16Q58.12 12.04 55.58 14.15L44.24 22.97Z",
];

export function Logo({ className = "size-7", ...rest }: { className?: string; "data-arrive"?: string }) {
  return (
    <svg viewBox="2 0 62 62" aria-hidden="true" {...rest} className={`shrink-0 overflow-visible ${className}`} fill="currentColor">
      {TABS.map((path, i) => (
        <path key={i} d={path} fill={i === TABS.length - 1 ? "var(--tab)" : undefined} />
      ))}
    </svg>
  );
}
