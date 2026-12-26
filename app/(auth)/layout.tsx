import { Wordmark } from "@/app/components/Wordmark";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-5xl content-start gap-10 px-5 py-12 md:grid-cols-2 md:content-center md:items-center md:gap-16">
      <div>
        <Wordmark className="px-5 pt-3 text-5xl lg:text-6xl" />
        <p className="mt-5 max-w-sm text-xl leading-snug">
          Photos, polls and albums, shared with friends who said yes.
        </p>
      </div>
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
}
