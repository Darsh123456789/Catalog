import type { Metadata, Viewport } from "next";
import { NativeShell } from "@/app/components/NativeShell";
import { Splash } from "@/app/components/Splash";
import { lookScript } from "@/lib/look";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Catalogs", template: "%s | Catalogs" },
  appleWebApp: { capable: true, title: "Catalogs", statusBarStyle: "default" },
  description: "A drawer full of your friends. Photos, words, and the occasional phone call.",
};

export const viewport: Viewport = { themeColor: "#ffffff", viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: lookScript }} />
      </head>
      <body>
        {children}
        <Splash />
        <NativeShell />
      </body>
    </html>
  );
}
