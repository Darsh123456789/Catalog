import Link from "next/link";
import { AuthLinks } from "@/app/components/AuthLinks";

export function Header() {
  return (
    <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-[#f6f1ea]/90 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-2xl items-center justify-between px-4">
        <Link href="/" className="font-serif text-xl tracking-tight text-stone-900">
          Catalog
        </Link>
        <nav className="flex items-center gap-5 text-sm text-stone-600">
          <Link href="/create" className="hover:text-stone-900">
            Post
          </Link>
          <AuthLinks />
        </nav>
      </div>
    </header>
  );
}