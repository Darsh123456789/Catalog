/** The month it is somewhere, as "2026-12". `offset` moves by whole months. */
export function monthIn(timeZone: string, offset = 0, now = new Date()) {
  const parts = (zone: string) =>
    Object.fromEntries(
      new Intl.DateTimeFormat("en", { timeZone: zone, year: "numeric", month: "numeric" })
        .formatToParts(now)
        .map((part) => [part.type, part.value]),
    );
  let here;
  try {
    here = parts(timeZone);
  } catch {
    here = parts("UTC");
  }
  const date = new Date(Date.UTC(Number(here.year), Number(here.month) - 1 + offset, 1));
  return date.toISOString().slice(0, 7);
}

export const isMonth = (text: string) => /^20\d\d-(0[1-9]|1[0-2])$/.test(text);

export const monthName = (month: string, withYear = false) =>
  new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: withYear ? "numeric" : undefined,
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));

export const nextMonth = (month: string) => {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 7);
};
