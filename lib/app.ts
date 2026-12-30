/**
 * Talks to the iPhone and Android apps, which show this site inside a native shell.
 * In a browser there is no shell, and none of this does anything. See /native.
 */
type Shell = {
  isNativePlatform(): boolean;
  getPlatform(): "ios" | "android" | "web";
  nativePromise(plugin: string, method: string, options?: object): Promise<unknown>;
  addListener(plugin: string, event: string, heard: (data: never) => void): { remove: () => Promise<void> };
};

export function shell(): Shell | null {
  const found = typeof window === "undefined" ? undefined : (window as { Capacitor?: Shell }).Capacitor;
  return found?.isNativePlatform?.() ? found : null;
}

/** Asks the phone for something. An older app may not know it, which is fine. */
export async function ask(plugin: string, method: string, options: object = {}) {
  try {
    return await shell()?.nativePromise(plugin, method, options);
  } catch {
    return undefined;
  }
}

/**
 * Hears about something from the phone, until the function this gives back is called. When an
 * app doesn't have that part yet, the phone answers once with nothing, which isn't news.
 */
export function hear<Data>(plugin: string, event: string, heard: (data: Data) => void) {
  const listener = shell()?.addListener(plugin, event, (data: Data | null | undefined) => {
    if (data) heard(data);
  });
  return () => void listener?.remove();
}

/** The app says who it is in its user agent, so this works before anything has loaded. */
export const appScript = `var a=navigator.userAgent;if(a.indexOf("CatalogsApp/")>0)d.dataset.app=/Android/.test(a)?"android":"ios";`;
