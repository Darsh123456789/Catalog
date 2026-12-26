export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-block rounded-t-lg border-b-[3px] border-ink bg-tab px-3 pb-0.5 pt-1 text-xl font-extrabold leading-tight tracking-tight ${className}`}
    >
      Catalog
    </span>
  );
}
