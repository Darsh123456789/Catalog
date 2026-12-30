import { BackLink } from "@/app/components/BackLink";

const Line = ({ box, bar }: { box: string; bar: string }) => (
  <div className={`flex items-center ${box}`}>
    <div className={`bg-track ${bar}`} />
  </div>
);

/** A profile's own shape: every box here is as tall as what takes its place in ProfileView. */
export function ProfileShape({ mine = false }: { mine?: boolean }) {
  return (
    <div role="status" className="relative mx-auto max-w-2xl pb-6 md:pt-4 lg:max-w-3xl">
      <span className="sr-only">Loading</span>
      <div className="relative">
        {mine ? null : <BackLink over />}
        <div className="h-28 border-b-2 border-tab bg-track md:h-44" />
      </div>
      <div className="loading">
        <div className="animate-pulse">
          <div className="px-3">
            <div className="flex items-end justify-between gap-3">
              <div className="relative -mt-9 size-[60px] rounded-full bg-track ring-4 ring-paper md:-mt-11 md:size-20" />
              <Line box="min-h-14 pt-3" bar="h-11 w-24" />
            </div>
            <Line box="mt-2 h-[31px] lg:h-[39px]" bar="h-5 w-44" />
            <Line box="h-[19px] lg:h-[21px]" bar="h-3 w-24" />
            <Line box="mt-2 h-[19px] lg:h-[21px]" bar="h-3 w-60 max-w-full" />
            <div className="mt-4 flex gap-x-7">
              {["w-8", "w-12", "w-14"].map((width) => (
                <Line key={width} box="h-[45px]" bar={`h-8 ${width}`} />
              ))}
            </div>
          </div>
          <div className="mt-5 md:px-3">
            <div className="mb-3 flex gap-1.5 px-3 md:px-0">
              {["w-[68px]", "w-[88px]", "w-[86px]"].map((width) => (
                <div key={width} className={`h-11 bg-track ${width}`} />
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-0.5">
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i} className="aspect-[4/5] bg-track" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Loading() {
  return <ProfileShape />;
}
