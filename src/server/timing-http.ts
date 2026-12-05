import http from "node:http";
import { performance } from "node:perf_hooks";
import { isMeasured, timingPath } from "@/core/server-timing";
import { headerOf, newStore, rememberFirstByte, snapshot, withTiming } from "./timing";

const g = globalThis as unknown as { __mbTimingInstalled?: boolean };

/**
 * D205 · puts every request inside its own clock. `Server.emit("request")` is where Node hands a request to Next: whatever Next awaits for it afterwards (the layout, the page, every database call) runs inside the same store.
 * The header is added when the answer's head is written — for a streaming page that is the first byte, which is what a phone waits for; the whole time (`done`) goes to the ring only.
 * Static files are skipped. It never throws into the request: a failure in here must not cost a page.
 */
export function installTiming(): void {
  if (g.__mbTimingInstalled || process.env.SERVER_TIMING === "off") return;
  g.__mbTimingInstalled = true;
  const original = http.Server.prototype.emit as (this: http.Server, event: string | symbol, ...args: unknown[]) => boolean;
  const call = (self: http.Server, event: string | symbol, args: unknown[]) => original.call(self, event, ...args);
  http.Server.prototype.emit = function patched(this: http.Server, event: string | symbol, ...args: unknown[]) {
    if (event !== "request") return call(this, event, args);
    const [req, res] = args as [http.IncomingMessage, http.ServerResponse];
    const url = req?.url ?? "/";
    if (!res || !isMeasured(url)) return call(this, event, args);
    // a PAGE request (a read that is not an API route) may use the read cache; a save, a script and the worker never do
    const store = newStore(req.method === "GET" && !url.startsWith("/api/"));
    const row = { method: req.method ?? "GET", path: timingPath(url), status: 0 };
    let firstByte: ReturnType<typeof snapshot> | null = null;
    try {
      const head = res.writeHead;
      res.writeHead = function timedHead(this: http.ServerResponse, ...a: Parameters<typeof head>) {
        try {
          firstByte ??= snapshot(store);
          row.status = typeof a[0] === "number" ? a[0] : this.statusCode;
          if (!this.headersSent) this.setHeader("Server-Timing", headerOf(store));
        } catch {
          // the header is a convenience
        }
        return head.apply(this, a);
      } as typeof head;
      res.once("close", () => {
        try {
          rememberFirstByte(store, { ...row, status: row.status || res.statusCode }, firstByte ?? snapshot(store), performance.now() - store.start);
        } catch {
          // the ring is a convenience
        }
      });
    } catch {
      return call(this, event, args);
    }
    return withTiming(store, () => call(this, event, args));
  } as typeof http.Server.prototype.emit;
}
