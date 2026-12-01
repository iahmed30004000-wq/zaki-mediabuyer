/**
 * WORLD · T2c — THE MODEL FILES' BYTES, apart from the code that reads them. After the first frame the driver asks for the files the people wear (`warmFiles`, in the order they are needed, a few at a time, at LOW priority) at the same moment it asks for the chunk with the loader
 * (GLTFLoader, the skeleton clone: `characters/index.ts`, a dynamic import): the two travel together instead of one after the other. When the loader is there it takes the bytes of a file (`takeFile`): the ones already on their way or in, or it asks itself. No three.js here.
 */
/** How many files are on the line at once while they are warmed. Downloading costs the main thread nothing (parsing does, and that is one file at a time in `load.ts`): several at once finish together at the speed of the line, and one or two at a time would add a main-thread round trip between each pair. */
export const WARM_PARALLEL = 5;

const files = new Map<string, Promise<ArrayBuffer>>();
const queue: string[] = [];
let active = 0;

function start(url: string): Promise<ArrayBuffer> {
  let p = files.get(url);
  if (!p) {
    // LOW priority: the line is for the page first
    p = fetch(url, { priority: "low", credentials: "same-origin" }).then((r) => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r.arrayBuffer();
    });
    files.set(url, p);
    // a file that failed is not kept: the next ask goes to the network again
    p.catch(() => {
      if (files.get(url) === p) files.delete(url);
    });
  }
  return p;
}

function next(): void {
  while (active < WARM_PARALLEL) {
    const url = queue.shift();
    if (url === undefined) return;
    if (files.has(url)) continue;
    active++;
    const done = (): void => {
      active--;
      next();
    };
    start(url).then(done, done);
  }
}

/** Asks for the files, in the order given, `WARM_PARALLEL` at a time (the next starts when one has come). Nothing is read or built. */
export function warmFiles(urls: readonly string[]): void {
  for (const u of urls) if (!queue.includes(u) && !files.has(u)) queue.push(u);
  next();
}

/** The bytes of a file: the request that is on its way (or done), else a new one. Taking it hands the bytes over: the page does not keep a second copy of a model it has already read. */
export function takeFile(url: string): Promise<ArrayBuffer> {
  const i = queue.indexOf(url);
  if (i >= 0) queue.splice(i, 1);
  const p = start(url);
  p.then(
    () => files.delete(url),
    () => undefined,
  );
  return p;
}

/** For tests: forget everything. */
export function resetFiles(): void {
  files.clear();
  queue.length = 0;
  active = 0;
}
