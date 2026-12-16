/** «ادخل من المتصفح» — the program's half (D337): the PKCE pair, the loopback listener against a real socket, and the points main.js / preload.js / the login page must keep. */
import { readFileSync } from "node:fs";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { CHALLENGE_SHAPE, STATE_SHAPE, VERIFIER_SHAPE, isLoopbackRedirect, readAppSignInAsk } from "@/lib/app-sign-in";

const require = createRequire(import.meta.url);
const bsi = require("../windows/browser-sign-in.js") as {
  makePkce: () => { verifier: string; challenge: string; state: string };
  startLoopback: (state: string, o?: { timeoutMs?: number }) => Promise<{ port: number; redirect: string; result: Promise<{ code?: string; denied?: boolean }>; cancel: () => void }>;
  askUrl: (origin: string, p: { challenge: string; state: string; redirect: string }) => string;
};
const main = readFileSync("windows/main.js", "utf8");
const preload = readFileSync("windows/preload.js", "utf8");
const pkg = JSON.parse(readFileSync("windows/package.json", "utf8")) as { build: { files: string[] } };
const code = "c".repeat(43);

describe("the PKCE pair and the ask the site reads", () => {
  it("verifier, challenge and state have exactly the shapes the site checks, and the challenge is the SHA-256 of the verifier", () => {
    const p = bsi.makePkce();
    expect(p.verifier).toMatch(VERIFIER_SHAPE);
    expect(p.challenge).toMatch(CHALLENGE_SHAPE);
    expect(p.state).toMatch(STATE_SHAPE);
    expect(p.challenge).toBe(crypto.createHash("sha256").update(p.verifier).digest("base64url"));
    expect(bsi.makePkce().verifier).not.toBe(p.verifier);
  });
  it("the address the browser opens is exactly an ask the site accepts, on the site's own origin", async () => {
    const p = bsi.makePkce();
    const l = await bsi.startLoopback(p.state);
    expect(isLoopbackRedirect(l.redirect)).toBe(true);
    const u = new URL(bsi.askUrl("https://site.example", { challenge: p.challenge, state: p.state, redirect: l.redirect }));
    expect(u.origin + u.pathname).toBe("https://site.example/app-sign-in");
    expect(readAppSignInAsk(Object.fromEntries(u.searchParams))).toEqual({ challenge: p.challenge, redirect: l.redirect, state: p.state, client: "windows" });
    l.cancel();
    await expect(l.result).rejects.toThrow("cancelled");
  });
});

describe("the loopback listener (a real socket on 127.0.0.1)", () => {
  it("takes the one visit that carries the right state and the code, and then closes", async () => {
    const p = bsi.makePkce();
    const l = await bsi.startLoopback(p.state);
    const r = await fetch(`${l.redirect}?code=${code}&state=${p.state}`);
    expect(r.status).toBe(200);
    expect(await l.result).toEqual({ code });
    await expect(fetch(`${l.redirect}?code=${code}&state=${p.state}`)).rejects.toThrow();
  });
  it("a wrong state, path, method or Host changes nothing and the real visit still works", async () => {
    const p = bsi.makePkce();
    const l = await bsi.startLoopback(p.state);
    expect((await fetch(`${l.redirect}?code=${code}&state=${"x".repeat(32)}`)).status).toBe(400);
    expect((await fetch(`http://127.0.0.1:${l.port}/other?code=${code}&state=${p.state}`)).status).toBe(404);
    expect((await fetch(l.redirect, { method: "POST" })).status).toBe(404);
    // a Host that is not this machine's own address (a name that points here) is refused
    const http = await import("node:http");
    const status = await new Promise<number>((res) => {
      const q = http.request({ host: "127.0.0.1", port: l.port, path: `/callback?code=${code}&state=${p.state}`, headers: { host: `evil.example:${l.port}` } }, (m) => {
        m.resume();
        res(m.statusCode ?? 0);
      });
      q.end();
    });
    expect(status).toBe(404);
    // none of that ended the attempt: the real visit still works
    expect((await fetch(`${l.redirect}?code=${code}&state=${p.state}`)).status).toBe(200);
    expect(await l.result).toEqual({ code });
  });
  it("the right state with a bad code ends the attempt (the person tries again)", async () => {
    const p = bsi.makePkce();
    const l = await bsi.startLoopback(p.state);
    expect((await fetch(`${l.redirect}?code=short&state=${p.state}`)).status).toBe(400);
    await expect(l.result).rejects.toThrow("no code");
  });
  it("any «error» in the answer is a «no»", async () => {
    const p = bsi.makePkce();
    const l = await bsi.startLoopback(p.state);
    await fetch(`${l.redirect}?error=server_error&state=${p.state}`);
    expect(await l.result).toEqual({ denied: true });
  });
  it("«no» from the site comes back as denied, and a program that waits too long times out", async () => {
    const p = bsi.makePkce();
    const l = await bsi.startLoopback(p.state);
    await fetch(`${l.redirect}?error=access_denied&state=${p.state}`);
    expect(await l.result).toEqual({ denied: true });
    const t = await bsi.startLoopback(p.state, { timeoutMs: 30 });
    await expect(t.result).rejects.toThrow("timeout");
  });
  it("the listener is bound to this machine only", () => {
    expect(readFileSync("windows/browser-sign-in.js", "utf8")).toContain('server.listen(0, "127.0.0.1"');
  });
});

describe("the program, the bridge and the login page", () => {
  it("main.js: the page may ask only through the bridge and only from the site's own main frame; the verifier never leaves the program", () => {
    expect(main).toContain('ipcMain.handle("zaki:browser-sign-in", (e) => (fromSite(e)');
    expect(main).toContain('ipcMain.handle("zaki:browser-sign-in-cancel"');
    expect(preload).toContain("signInWithBrowser");
    expect(preload).toContain("cancelBrowserSignIn");
    expect(main).toMatch(/shell\.openExternal\(target\)/);
    // the code and the verifier are never written to the log
    expect(main).not.toMatch(/log\([^)]*(verifier|got\.code|pkce)/);
  });
  it("the session is kept sealed with Windows' own vault (safeStorage), restored only when the window lost it, and erased when the site says the device was pulled", () => {
    expect(main).toContain("safeStorage.encryptString");
    expect(main).toContain("safeStorage.decryptString");
    expect(main).toContain("safeStorage.isEncryptionAvailable()");
    expect(main).toMatch(/r\.status === 401[\s\S]{0,120}forgetSession\(\)/);
    // a missing network is not a sign-out
    expect(main).toContain("no network is not a sign-out");
    expect(main).toMatch(/useSessionCookies: true/);
  });
  it("the review's fixes: the address exists before the window, one attempt in flight from its first line, a cancel before the listener is up, no redirect followed, the sealed copy follows a sign-out", () => {
    expect(main).toContain("const siteOrigin = () => origin || siteUrl().origin");
    expect(main).toContain('redirect: "error"');
    expect(main).toMatch(/signingIn = job;\s*job\.promise = \(async \(\) => \{\s*await null;/);
    expect(main).toMatch(/if \(job\.cancelled\) throw new Error\("cancelled"\)/);
    expect(main).toMatch(/signingIn === job\) signingIn = null/);
    expect(main).toMatch(/r\.json\.renewed === true\) await saveSession/);
    expect(main).toMatch(/isEncryptionAvailable\(\)\) \{\s*\/\/[^\n]*\n\s*forgetSession\(\)/);
    expect(main).toMatch(/cause === "explicit" && cookie\.name === SESSION_COOKIE\) forgetSession\(\)/);
  });
  it("it renews at start and every 12 hours, never in the smoke test; the sealed file is part of nothing the installer ships", () => {
    expect(main).toMatch(/RENEW_EVERY_MS = 12 \* 60 \* 60 \* 1000/);
    expect(main).toMatch(/if \(!smoke\) \{\s*void renewSession\(\)/);
    expect(main).toMatch(/if \(!smoke\) await restoreSession\(\)/);
    expect(pkg.build.files).toContain("browser-sign-in.js");
  });
  it("the login page draws the button only inside the program (the bridge), above the e-mail form which stays as the way back", () => {
    const f = readFileSync("src/components/login-form.tsx", "utf8");
    expect(f).toContain("zakiDesktop");
    expect(f).toContain("ادخل من المتصفح");
    expect(f.indexOf("ادخل من المتصفح")).toBeLessThan(f.indexOf('type="email"'));
    // D344: it is the MAIN button (large, the first of the card); the e-mail form is «the other way in» and its own button is the quiet one
    expect(f).toContain('size="lg"');
    expect(f).toContain("أو بالإيميل وكلمة السر");
    expect(f).toMatch(/variant=\{inProgram && ready && !first && invite === null \? "secondary" : "primary"\}/);
    expect(f).toContain('"/api/auth/login"');
  });
});
