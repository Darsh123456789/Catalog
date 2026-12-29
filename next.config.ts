import type { NextConfig } from "next";

// The only places a page may load from or talk to. Even if someone slipped a script
// into a page, it would have nowhere to send what it read.
const supabase = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://invalid.supabase.co").origin;
const policy = {
  "default-src": "'self'",
  "script-src": `'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src": "'self' 'unsafe-inline'",
  "img-src": `'self' data: blob: ${supabase}`,
  "media-src": `'self' blob: ${supabase}`,
  "font-src": "'self'",
  "connect-src": `'self' ${supabase} ${supabase.replace("http", "ws")} https://api.pwnedpasswords.com`,
  "worker-src": "'self' blob:",
  "object-src": "'none'",
  "base-uri": "'none'",
  "form-action": "'self'",
  "frame-ancestors": "'none'",
};
const headers = [
  { key: "Content-Security-Policy", value: Object.entries(policy).map((rule) => rule.join(" ")).join("; ") },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), display-capture=(self)",
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Lets the main tabs load ahead of time. See lib/ahead.ts.
  experimental: { prepareNavigation: true },
  async headers() {
    return [
      { source: "/:path*", headers },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
