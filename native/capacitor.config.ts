import type { CapacitorConfig } from "@capacitor/cli";

// The app opens the live site inside a native shell, so every release of the site reaches
// the app too. CATALOGS_URL points a test build at another address.
const url = process.env.CATALOGS_URL ?? "https://catabooklog.vercel.app";

const config: CapacitorConfig = {
  appId: "com.catabooklog.catalogs",
  appName: "Catalogs",
  webDir: "www",
  appendUserAgent: "CatalogsApp/1",
  backgroundColor: "#ffffff",
  // Otherwise a test build writes names and shared words to the phone's log.
  loggingBehavior: "none",
  server: { url, cleartext: url.startsWith("http:"), errorPath: "offline.html" },
  ios: { contentInset: "never", allowsLinkPreview: false, preferredContentMode: "mobile" },
  plugins: {
    // On by default, though nothing here uses them. Without them, a bad script has less to reach for.
    CapacitorHttp: { disabled: true },
    CapacitorCookies: { disabled: true },
    SplashScreen: { launchAutoHide: false, launchFadeOutDuration: 220, backgroundColor: "#ffffff", showSpinner: false },
    Keyboard: { resize: "native", resizeOnFullScreen: true },
  },
};

export default config;
