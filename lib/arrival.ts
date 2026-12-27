const KEY = "catalog-arrived";

/** Remembers, for this tab only, that someone is logging in right now. */
export function markArrival() {
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    // Without storage there's simply no animation.
  }
}

export function cancelArrival() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
}

export function takeArrival() {
  try {
    const arrived = sessionStorage.getItem(KEY) === "1";
    sessionStorage.removeItem(KEY);
    return arrived;
  } catch {
    return false;
  }
}
