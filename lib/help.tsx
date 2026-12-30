import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import type { ReactNode } from "react";

export type Article = { slug: string; title: string; summary: string; order: number; body: string };

/** The help articles, in order. Each is a Markdown file in content/help. */
const folder = join(process.cwd(), "content", "help");
export const ARTICLES: Article[] = readdirSync(folder)
  .filter((file) => file.endsWith(".md"))
  .map((file) => {
    const [, head, ...rest] = readFileSync(join(folder, file), "utf8").split(/^---$/m);
    const field = (name: string) => head.match(new RegExp(`^${name}: (.*)$`, "m"))?.[1] ?? "";
    return { slug: file.slice(0, -3), title: field("title"), summary: field("summary"), order: Number(field("order")), body: rest.join("---").trim() };
  })
  .sort((a, b) => a.order - b.order);

/** Bold and links are the only marks inside a line. */
function words(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/).map((part, i) => {
    if (part.startsWith("**")) return <strong key={i} className="font-medium">{part.slice(2, -2)}</strong>;
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (!link) return part;
    return link[2].startsWith("/") ? (
      <Link key={i} href={link[2]} className="underline">{link[1]}</Link>
    ) : (
      <a key={i} href={link[2]} target="_blank" rel="noreferrer" className="underline">{link[1]}</a>
    );
  });
}

/** Headings, paragraphs and lists. The articles use nothing else. */
export function Body({ text }: { text: string }) {
  return text.split(/\n{2,}/).map((block, i) => {
    if (block.startsWith("## ")) return <h2 key={i} className="subtitle">{block.slice(3)}</h2>;
    const items = block.split("\n").map((line) => line.replace(/^(- |\d+\. )/, ""));
    if (block.startsWith("- ")) return <ul key={i}>{items.map((item, n) => <li key={n}>{words(item)}</li>)}</ul>;
    if (/^\d+\. /.test(block)) return <ol key={i} className="flex list-decimal flex-col gap-1.5 pl-5">{items.map((item, n) => <li key={n}>{words(item)}</li>)}</ol>;
    return <p key={i}>{words(block)}</p>;
  });
}
