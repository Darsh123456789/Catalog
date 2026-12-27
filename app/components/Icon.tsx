const paths = {
  drawer: "M3 6H21V19H3ZM3 11H21M9.500 15H14.500",
  add: "M12 4V20M4 12H20",
  regulars:
    "M4 20C4 13 14 13 14 20ZM9 13A3.700 3.700 0 1 0 9 5.600A3.700 3.700 0 1 0 9 13M15.500 6A3.700 3.700 0 0 1 15.500 12.600M17 20H21C21 16.500 19.500 14.800 17 14.300",
  you: "M4.500 20.500C4.500 12.500 19.500 12.500 19.500 20.500ZM12 12.500A4.200 4.200 0 1 0 12 4.100A4.200 4.200 0 1 0 12 12.500",
  nod: "M2.500 19.500H21.500M4.500 19.500 7.300 7.600Q7.800 5.500 9.800 5.500H14.200Q16.200 5.500 16.700 7.600L19.500 19.500",
  note: "M4 4H20V15L15 20H4ZM15 20V15H20M8 9H16M8 13H12",
  settings: "M3 8H11M17 8H21M3 16H7M13 16H21M14 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM10 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  photo: "M4 5h16v14H4zM4 16l4.500-4.500L13 16l3-3 4 4M15.500 9.500h.01",
  poll: "M5 20v-7M12 20V4M19 20v-11",
  camera: "M3 7.500h4.500L9 5h6l1.500 2.500H21V19H3zM12 16.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z",
  flame: "M12 21c-3.900 0-6.500-2.500-6.500-6 0-4.500 4.500-6 4-11.500 4 1.500 5 4.500 4.800 7 .9-.5 1.500-1.300 1.700-2.300 1.700 1.700 2.500 4 2.500 6.300C18.500 18.500 15.900 21 12 21z",
  bell: "M5.500 17V10.500a6.500 6.500 0 0 1 13 0V17l1.500 1.500H4zM10 21h4",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  check: "M5 12.500l4.500 4.500L19 7",
  page: "M6 3.500h12v17H6zM9 8h6M9 12h6",
  issue: "M4 5.500c3-1 5.500-.5 8 1.500 2.500-2 5-2.500 8-1.500v13c-3-1-5.500-.5-8 1.500-2.500-2-5-2.500-8-1.500zM12 7v13",
  pair: "M8.500 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM15.500 20a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11.500 10.500l1 3",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  close: "M6 6l12 12M18 6 6 18",
  more: "M5 12h.01M12 12h.01M19 12h.01",
};

export function Icon({
  name,
  filled = false,
  className = "size-[23px]",
}: {
  name: keyof typeof paths;
  filled?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`shrink-0 transition-[fill] duration-200 ${className}`}
      fill={filled ? "var(--tab)" : "none"}
      stroke="currentColor"
      strokeWidth={name === "more" ? 2.6 : 1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
