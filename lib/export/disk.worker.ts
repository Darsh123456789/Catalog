/**
 * Writes the zip straight to this device's own storage, a piece at a time, so it never has
 * to fit in memory. Browsers only allow this from a worker, and Safari has since iOS 15.2.
 */
type Handle = { write(data: Uint8Array, at: { at: number }): number; truncate(size: number): unknown; flush(): unknown; close(): unknown };
type Message = { name: string } | { piece: Uint8Array } | { end: true };

let file: Handle | undefined;
let size = 0;

async function take(message: Message) {
  if ("name" in message) {
    const root = await navigator.storage.getDirectory();
    const entry = await root.getFileHandle(message.name, { create: true });
    file = await (entry as unknown as { createSyncAccessHandle(): Promise<Handle> }).createSyncAccessHandle();
    await file.truncate(0);
  } else if ("piece" in message) {
    let done = 0;
    while (done < message.piece.length) {
      const wrote = file!.write(message.piece.subarray(done), { at: size });
      if (!wrote) throw new DOMException("No room left", "QuotaExceededError");
      done += wrote;
      size += wrote;
    }
  } else {
    await file?.flush();
    await file?.close();
    file = undefined;
  }
}

// One at a time, in order. Each one is answered, so the sender knows when to send more.
let last: Promise<unknown> = Promise.resolve();
self.onmessage = (event: MessageEvent<Message>) => {
  last = last.then(() => take(event.data)).then(
    () => self.postMessage({ ok: true }),
    (error: Error) => self.postMessage({ ok: false, name: error?.name, message: error?.message }),
  );
};
