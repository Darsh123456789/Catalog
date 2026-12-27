import { ArrivalLogo } from "@/app/components/Splash";
import { Tab } from "@/app/components/Tab";
import { Wordmark } from "@/app/components/Wordmark";

// What's already in the drawer, behind the card you're about to fill in.
const behind = [
  { name: "June", at: "62%" },
  { name: "Miso, asleep", at: "36%" },
  { name: "Thursday dinners", at: "12%" },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
    <div className="pointer-events-none fixed inset-0 z-20">
      <ArrivalLogo waiting />
    </div>
    <main className="mx-auto grid min-h-dvh max-w-5xl content-start gap-8 pb-10 pt-8 md:grid-cols-[1fr_minmax(0,27rem)] md:content-center md:items-center md:gap-16 md:px-8">
      <div className="px-3 md:px-0">
        <div className="flex">
          <span data-arrive="word" className="relative z-10">
            <Wordmark size="hero" letters />
          </span>
        </div>
        <div data-arrive="fade" className="border-t-2 border-tab" />
        <p data-arrive="caption" className="title mt-4 w-fit">Keep your friends in the loop.</p>
      </div>
      <div data-arrive="fade" className="drawer overflow-hidden">
        <div aria-hidden="true">
          {behind.map(({ name, at }, i) => (
            <div
              key={name}
              className="divider"
              style={{ "--i": behind.length - i, paddingLeft: at } as React.CSSProperties}
            >
              <Tab tone="quiet">{name}</Tab>
              <span className="divider-card" />
            </div>
          ))}
        </div>
        <div className="divider relative mt-1.5" style={{ "--i": 0 } as React.CSSProperties}>
          {children}
        </div>
      </div>
    </main>
    </>
  );
}
