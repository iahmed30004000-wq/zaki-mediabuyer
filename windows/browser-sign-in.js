/**
 * «ادخل من المتصفح» — the program's half (D337). No Electron in this file, so a test can run it against a real socket.
 * Same way as Zaki Team's program (PKCE + a loopback address, RFC 7636 / RFC 8252); the site's half is src/lib/app-sign-in.ts (the shapes this file must match).
 *
 *  makePkce()            a one-time verifier and its SHA-256 challenge, and the `state` the browser must bring back
 *  startLoopback(state)  listens on 127.0.0.1 (a free port, this machine only) for ONE visit to /callback; answers the browser with a plain page
 *  askUrl(...)           the address the default browser is sent to
 */
"use strict";

const crypto = require("node:crypto");
const http = require("node:http");

const b64url = (buf) => buf.toString("base64url");

function makePkce() {
  const verifier = b64url(crypto.randomBytes(32)); // 43 characters of the unreserved set
  const challenge = b64url(crypto.createHash("sha256").update(verifier).digest());
  const state = b64url(crypto.randomBytes(24)); // 32 characters
  return { verifier, challenge, state };
}

const page = (title, line) =>
  `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>${title}</title><body style="font-family:Segoe UI,Tahoma,sans-serif;max-width:520px;margin:14vh auto;padding:0 20px;color:#222"><h1 style="font-size:24px">${title}</h1><p style="font-size:18px;line-height:1.7">${line}</p></body></html>`;

/**
 * Resolves with `{ port, redirect, result }`: `result` settles with `{ code }`, `{ denied: true }`, or rejects (timeout, closed). The server closes after the FIRST visit that carries the right
 * state (a stray request, a wrong path, a wrong Host or a wrong state is answered 404/400 and changes nothing: the real visit can still come).
 */
function startLoopback(state, { timeoutMs = 5 * 60_000 } = {}) {
  return new Promise((resolveStart, rejectStart) => {
    let settle;
    let fail;
    const result = new Promise((res, rej) => {
      settle = res;
      fail = rej;
    });
    result.catch(() => undefined); // never an unhandled rejection: the caller reads it
    let finished = false;
    let timer = null;
    const server = http.createServer((req, res) => {
      const port = server.address().port;
      const fin = (status, title, line) => {
        res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" });
        res.end(page(title, line));
      };
      let url;
      try {
        url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
      } catch {
        return fin(400, "طلب مش صحيح", "ما صار شي.");
      }
      // only this machine's own address as the Host (a page on the web cannot reach us through a name that points here)
      if (req.method !== "GET" || url.pathname !== "/callback" || req.headers.host !== `127.0.0.1:${port}`) return fin(404, "مش موجود", "ما صار شي.");
      if (finished || url.searchParams.get("state") !== state) return fin(400, "طلب مش مطابق", "ما صار شي. ارجع للبرنامج وجرّب من جديد.");
      finished = true;
      if (timer) clearTimeout(timer);
      const code = url.searchParams.get("code");
      // any «error» in the answer is «no»: the person is told so, not shown a code problem
      const denied = url.searchParams.has("error");
      if (denied) fin(200, "ما انربط شي", "قلت «لا». بتقدر تسكّر هالصفحة وترجع للبرنامج.");
      else if (code && code.length >= 20 && code.length <= 100) fin(200, "تمام", "رجّعناك للبرنامج. بتقدر تسكّر هالصفحة.");
      else fin(400, "ما إجا رمز", "ارجع للبرنامج وجرّب من جديد.");
      // closing is the last thing: the page above is already on its way
      server.close();
      server.closeAllConnections?.();
      if (denied) settle({ denied: true });
      else if (code && code.length >= 20 && code.length <= 100) settle({ code });
      else fail(new Error("no code in the answer"));
    });
    server.on("error", (e) => rejectStart(e));
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      timer = setTimeout(() => {
        if (finished) return;
        finished = true;
        server.close();
        server.closeAllConnections?.();
        fail(new Error("timeout"));
      }, timeoutMs);
      timer.unref?.();
      const cancel = () => {
        if (finished) return;
        finished = true;
        if (timer) clearTimeout(timer);
        server.close();
        server.closeAllConnections?.();
        fail(new Error("cancelled"));
      };
      resolveStart({ port, redirect: `http://127.0.0.1:${port}/callback`, result, cancel });
    });
  });
}

/** The page of the site the browser opens. Every part is the program's own text (no input from anywhere else). */
function askUrl(origin, { challenge, state, redirect }) {
  const u = new URL("/app-sign-in", origin);
  u.searchParams.set("challenge", challenge);
  u.searchParams.set("redirect", redirect);
  u.searchParams.set("state", state);
  u.searchParams.set("client", "windows");
  return u.href;
}

module.exports = { makePkce, startLoopback, askUrl };
