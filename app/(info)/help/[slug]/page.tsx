import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CONTACT } from "@/lib/contact";
import { ARTICLES, Body } from "@/lib/help";

type Props = { params: Promise<{ slug: string }> };
const find = async ({ params }: Props) => {
  const { slug } = await params;
  return ARTICLES.find((article) => article.slug === slug);
};

export const generateStaticParams = () => ARTICLES.map(({ slug }) => ({ slug }));
export async function generateMetadata(props: Props): Promise<Metadata> {
  const article = await find(props);
  return { title: article?.title ?? "Help", description: article?.summary };
}

export default async function ArticlePage(props: Props) {
  const article = await find(props);
  if (!CONTACT || !article) notFound();
  return (
    <>
      <p><Link href="/help" className="text-muted underline">All help</Link></p>
      <h1 className="title">{article.title}</h1>
      <Body text={article.body} />
    </>
  );
}
