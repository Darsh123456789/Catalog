import { useState } from "react";

/**
 * Shows your change at once and keeps it, without asking the server for the whole page
 * again. The next time the server's own value changes, that one wins.
 */
export function useKept<T>(server: T) {
  const [mine, setMine] = useState<{ server: T; value: T } | null>(null);
  const value = mine && mine.server === server ? mine.value : server;
  return [value, (next: T) => setMine({ server, value: next })] as const;
}
