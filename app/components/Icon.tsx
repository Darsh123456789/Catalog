const paths = {
  home: "M4 11 12 4l8 7v9h-5.5v-6h-5v6H4z",
  post: "M12 5v14M5 12h14",
  friends:
    "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.4-3.8 3-6 6.500-6s6.100 2.200 6.500 6M16 4.500a3.300 3.300 0 0 1 0 6.200M18 14.500c2 .8 3.200 2.700 3.500 5.500",
  you: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c.6-4 3.500-6.500 7.500-6.500s6.900 2.500 7.500 6.500",
  heart:
    "M12 20C5.500 15.500 3.500 12.300 3.500 9.200A4.700 4.700 0 0 1 12 6.500a4.700 4.700 0 0 1 8.500 2.700c0 3.100-2 6.300-8.500 10.800z",
  comment: "M4 5h16v11h-9l-4.500 4v-4H4z",
  photo: "M4 5h16v14H4zM4 16l4.500-4.500L13 16l3-3 4 4M15.500 9.500h.01",
  poll: "M5 20v-7M12 20V4M19 20v-11",
  camera: "M3 7.500h4.500L9 5h6l1.500 2.500H21V19H3zM12 16.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z",
  flame: "M12 21c-3.900 0-6.500-2.500-6.500-6 0-4.500 4.500-6 4-11.500 4 1.500 5 4.500 4.800 7 .9-.5 1.500-1.300 1.700-2.300 1.700 1.700 2.500 4 2.500 6.300C18.500 18.500 15.900 21 12 21z",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500h4",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  close: "M6 6l12 12M18 6 6 18",
  more: "M5 12h.01M12 12h.01M19 12h.01",
};

export function Icon({
  name,
  filled = false,
  className = "size-6",
}: {
  name: keyof typeof paths;
  filled?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={name === "more" ? 3 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
