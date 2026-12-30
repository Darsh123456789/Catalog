import type { Card, Entry, Everything, Shown } from "@/lib/export/gather";

// The pages inside the zip. Plain HTML with nothing to load, so they still open in ten years.

const safe = (text: string) =>
  text.replace(/[&<>"']/g, (letter) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[letter]!);
const words = (text: string) => safe(text).replace(/\n/g, "<br>");
const file = (name: string) => name.split("/").map(encodeURIComponent).join("/");
const date = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("en-US", options);
const when = (iso: string) => date(iso, { dateStyle: "medium", timeStyle: "short" });
const month = (iso: string) => date(iso, { month: "long", year: "numeric" });
/** Days like a birthday, which are the same day everywhere. */
const day = (iso: string) => date(iso, { dateStyle: "long", timeZone: "UTC" });
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const STYLE = `
:root{color-scheme:light dark;--paper:#fff;--ink:#1b2420;--pencil:#5e6862;--rule:#dde3da;--wash:#f4f6f1;--tab:#cfdd8b}
@media (prefers-color-scheme:dark){:root{--paper:#121816;--ink:#edf1ea;--pencil:#9da8a0;--rule:#2c3530;--wash:#1b2320}}
*{box-sizing:border-box}
body{margin:0 auto;max-width:760px;padding:24px 16px 64px;background:var(--paper);color:var(--ink);font:16px/1.5 Verdana,Arial,sans-serif}
a{color:inherit;text-underline-offset:4px}
:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
h1{margin:0;font-size:26px;font-weight:normal;line-height:1.25}
h2{margin:36px 0 12px;padding-bottom:4px;border-bottom:3px solid var(--tab);font-size:19px;font-weight:normal}
nav{display:flex;flex-wrap:wrap;gap:4px 18px;margin:0 0 24px;padding-bottom:12px;border-bottom:1px solid var(--rule)}
nav a{padding:8px 0}nav [aria-current]{font-weight:bold;text-decoration:none}
article{margin:0 0 20px;padding:0 0 16px;border-bottom:1px solid var(--rule);overflow-wrap:anywhere;content-visibility:auto;contain-intrinsic-size:auto 300px}
article p{margin:8px 0 0}
.when{margin:0;color:var(--pencil);font-size:14px}
.files{display:grid;gap:4px;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr));margin-top:8px}
.files.one{grid-template-columns:1fr}
img,video{display:block;max-width:100%;max-height:80vh;background:var(--wash)}
.files:not(.one) img,.files:not(.one) video{width:100%;height:220px;object-fit:cover}
audio{width:100%;margin-top:8px}
dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 18px;margin:20px 0}dt{color:var(--pencil)}dd{margin:0;overflow-wrap:anywhere}
.face{width:96px;height:96px;border-radius:50%;object-fit:cover;margin-bottom:12px}
ul{padding-left:20px}
`;

const LINKS = [
  ["start-here.html", "You"],
  ["cards.html", "Cards"],
  ["catalogs.html", "Catalogs"],
  ["notes.html", "Notes"],
  ["slips.html", "Slips"],
  ["more.html", "Stickies and pages"],
] as const;

const page = (here: (typeof LINKS)[number][0], title: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)} | Your Catalogs</title><style>${STYLE}</style></head>
<body><nav aria-label="Your things">${LINKS.map(([to, name]) => `<a href="${to}"${to === here ? ' aria-current="page"' : ""}>${name}</a>`).join("")}</nav>
<main><h1>${safe(title)}</h1>
${body}
</main></body></html>`;

function show({ name, kind, still }: Shown, missing: Set<string>, about: string) {
  if (missing.has(name)) return `<p class="when">This ${kind === "voice" ? "voice note" : kind} couldn't be downloaded.</p>`;
  if (kind === "voice") return `<audio controls preload="none" src="${file(name)}"></audio>`;
  if (kind === "video") return `<video controls preload="none" src="${file(name)}"${still && !missing.has(still) ? ` poster="${file(still)}"` : ""}></video>`;
  return `<a href="${file(name)}"><img src="${file(name)}" alt="${safe(about)}" loading="lazy" decoding="async"></a>`;
}

function entry(item: Entry, missing: Set<string>, about: string) {
  const files = item.files.map((one) => show(one, missing, item.text.slice(0, 100) || about)).join("");
  return `<article><p class="when">${[when(item.at), ...(item.extra ?? [])].map(safe).join(" · ")}</p>${
    files ? `<div class="files${item.files.length === 1 ? " one" : ""}">${files}</div>` : ""
  }${item.text ? `<p>${words(item.text)}</p>` : ""}</article>`;
}

/** Newest first, under a heading for each month. */
function byMonth(items: Entry[], draw: (item: Entry) => string) {
  let last = "";
  return items
    .toReversed()
    .map((item) => {
      const now = month(item.at);
      const heading = now === last ? "" : `<h2>${now}</h2>`;
      last = now;
      return heading + draw(item);
    })
    .join("\n");
}

const none = (what: string) => `<p>No ${what} yet.</p>`;

export function writePages(everything: Everything, missing: Set<string>): Record<string, string> {
  const { profile, cards, catalogs, notes, slips, stickies, pages } = everything;
  const facts = [
    ["Username", `@${profile.username}`],
    ["Email", profile.email],
    ["Phone", profile.phone && `+${profile.phone.replace(/^\+/, "")}`],
    ["Birthday", profile.birthday && day(profile.birthday)],
    ["Joined", profile.joined && day(profile.joined)],
    ["Right now", profile.rightNow],
    ["Bio", profile.bio],
    ["Link", profile.link],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));
  const written = slips.reduce((sum, booth) => sum + booth.slips.length, 0);

  const card = (item: Card) =>
    entry(
      {
        ...item,
        extra: [item.catalog && `In ${item.catalog}`, item.onlyMe && "Only you could see it", item.choices.length && `Choices: ${item.choices.join(", ")}`].filter(
          (part): part is string => Boolean(part),
        ),
      },
      missing,
      "A photo of yours",
    );
  const plain = (about: string) => (item: Entry) => entry(item, missing, about);

  return {
    "start-here.html": page(
      "start-here.html",
      profile.name || profile.username,
      `${profile.photo && !missing.has(profile.photo) ? `<p><img class="face" src="${file(profile.photo)}" alt="Your photo"></p>` : ""}
<dl>${facts.map(([name, value]) => `<dt>${name}</dt><dd>${words(value)}</dd>`).join("")}</dl>
${profile.cover && !missing.has(profile.cover) ? `<img src="${file(profile.cover)}" alt="Your cover photo">` : ""}
<h2>What's in here</h2>
<ul><li><a href="cards.html">${count(cards.length, "card")}</a></li><li><a href="catalogs.html">${count(catalogs.length, "catalog")}</a></li><li><a href="notes.html">${count(notes.length, "note")}</a></li><li><a href="slips.html">${count(written, "slip")}</a></li><li><a href="more.html">${count(stickies.length, "sticky", "stickies")} and ${count(pages.length, "page")} you filled for someone</a></li></ul>
<p>These are the things you made. What other people wrote or posted is theirs, so it isn't here.</p>
${missing.size ? `<p>${count(missing.size, "file")} couldn't be downloaded. ${missing.size === 1 ? "It's" : "They're"} listed in missing.txt.</p>` : ""}
<p class="when">Saved on ${day(new Date().toISOString())}. The same things are in everything.json, for moving them somewhere else.</p>`,
    ),
    "cards.html": page("cards.html", "Cards", cards.length ? byMonth(cards, (item) => card(item as Card)) : none("cards")),
    "catalogs.html": page(
      "catalogs.html",
      "Catalogs",
      catalogs.length
        ? catalogs
            .toReversed()
            .map(
              (catalog) =>
                `<article><h2>${safe(catalog.title)}</h2><p class="when">${[
                  { friendship: "A friendship page", pass: "Pass the Camera" }[catalog.kind],
                  `Made ${day(catalog.made)}`,
                  `${count(catalog.cards, "card")} of yours inside`,
                  catalog.onlyInvited && "Only people invited could see it",
                  catalog.opens && `Sealed until ${when(catalog.opens)}`,
                ]
                  .filter((part): part is string => Boolean(part))
                  .map(safe)
                  .join(" · ")}</p>${catalog.description ? `<p>${words(catalog.description)}</p>` : ""}</article>`,
            )
            .join("\n")
        : none("catalogs"),
    ),
    "notes.html": page("notes.html", "Notes", notes.length ? byMonth(notes, plain("A photo from your note")) : none("notes")),
    "slips.html": page(
      "slips.html",
      "Slips",
      slips.length
        ? `<p>Only what you wrote. The other side of each conversation belongs to the people in it.</p>${slips
            .map((booth) => `<h2>${safe(booth.booth)}</h2>${booth.slips.map(plain("A photo you sent")).join("\n")}`)
            .join("\n")}`
        : none("slips"),
    ),
    "more.html": page(
      "more.html",
      "Stickies and pages",
      `<h2>Stickies</h2>${stickies.length ? stickies.map(plain("A sticky of yours")).join("\n") : none("stickies")}
<h2>Pages you filled for someone</h2>${pages.length ? pages.map(plain("A photo you put on a page")).join("\n") : none("pages")}`,
    ),
    "everything.json": JSON.stringify(everything, null, 1),
    ...(missing.size && { "missing.txt": `These couldn't be downloaded:\n\n${[...missing].join("\n")}\n` }),
  };
}
