/** Where the zip goes while it's being made. `finish` gives back the file, or null if it's already where you chose. */
export type Sink = { write(piece: Uint8Array): Promise<void>; finish(): Promise<File | null>; drop(): Promise<void> };

type Picker = (options: object) => Promise<{ createWritable(): Promise<{ write(piece: Uint8Array): Promise<void>; close(): Promise<void>; abort(): Promise<void> }> }>;

const TEMPORARY = "catalogs-export.zip";
const TYPE = "application/zip";
const PIECE = 1024 * 1024;

/** Throws away the copy kept on this device while a download was being made. */
export async function clearExport() {
  // A worker that was just stopped can hold on to the file for a moment longer.
  for (let tries = 0; tries < 20; tries++) {
    try {
      await (await navigator.storage.getDirectory()).removeEntry(TEMPORARY);
      return;
    } catch (caught) {
      if ((caught as Error).name !== "NoModificationAllowedError") return; // There wasn't one.
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

/**
 * Laptops with Chrome or Edge ask where to save it and write straight there. This has to be
 * the first thing after a tap, or the browser won't show the question.
 */
export async function pickPlace(name: string): Promise<Sink | null> {
  const picker = (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker;
  if (!picker) return null;
  const chosen = await picker.call(window, { suggestedName: name, types: [{ description: "Zip file", accept: { [TYPE]: [".zip"] } }] });
  const file = await chosen.createWritable();
  return {
    write: (piece) => file.write(piece),
    finish: async () => {
      await file.close();
      return null;
    },
    drop: () => file.abort().catch(() => {}),
  };
}

/** Everywhere else it's built in this device's own storage first, then saved from there. */
export async function useDevice(name: string): Promise<Sink> {
  try {
    return await onDisk(name);
  } catch {
    // Private windows and very old browsers don't have it.
    return inPieces(name);
  }
}

async function onDisk(name: string): Promise<Sink> {
  await navigator.storage.getDirectory();
  const worker = new Worker(new URL("./disk.worker.ts", import.meta.url), { type: "module" });
  const send = (message: object, move: Transferable[] = []) =>
    new Promise<void>((resolve, reject) => {
      worker.onmessage = ({ data }) => (data.ok ? resolve() : reject(new DOMException(data.message, data.name)));
      worker.onerror = () => reject(new Error("The worker didn't start."));
      worker.postMessage(message, move);
    });
  try {
    await send({ name: TEMPORARY });
  } catch (caught) {
    worker.terminate();
    throw caught;
  }
  return {
    write: (piece) => send({ piece }, [piece.buffer]),
    finish: async () => {
      await send({ end: true });
      worker.terminate();
      const entry = await (await navigator.storage.getDirectory()).getFileHandle(TEMPORARY);
      const made = await entry.getFile();
      return new File([made], name, { type: TYPE });
    },
    drop: async () => {
      worker.terminate();
      await clearExport();
    },
  };
}

/** The last resort. The browser moves big pieces out of memory if it can. */
function inPieces(name: string): Sink {
  let pieces: Blob[] = [];
  return {
    write: async (piece) => void pieces.push(new Blob([piece as BlobPart])),
    finish: async () => new File(pieces, name, { type: TYPE }),
    drop: async () => {
      pieces = [];
    },
  };
}

/** Gathers small writes into bigger ones on the way to a sink. */
export function intoSink(sink: Sink, onBytes: (total: number) => void) {
  let buffer = new Uint8Array(PIECE);
  let filled = 0;
  let total = 0;
  const flush = async () => {
    if (!filled) return;
    const piece = buffer.slice(0, filled);
    filled = 0;
    await sink.write(piece);
  };
  return new WritableStream<Uint8Array>({
    async write(chunk) {
      total += chunk.length;
      for (let from = 0; from < chunk.length; ) {
        const part = chunk.subarray(from, from + PIECE - filled);
        buffer.set(part, filled);
        filled += part.length;
        from += part.length;
        if (filled === PIECE) await flush();
      }
      onBytes(total);
    },
    async close() {
      await flush();
      buffer = new Uint8Array(0);
    },
  });
}
