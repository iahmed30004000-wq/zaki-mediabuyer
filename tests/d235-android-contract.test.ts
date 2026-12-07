/**
 * D235 · the Android app (android/) is not compiled by this repo's CI, so the places where it must agree with the site are held here: the link of a decision notice, the device kind, the
 * data fields of the ring message, the Origin the site demands of a change, and the release / APK names the updater looks for (the same ones the Android workflow writes).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildMessage } from "@/adapters/fcm";
import { DEVICE_KINDS } from "@/server/push-devices";

const read = (p: string) => readFileSync(p, "utf8");
const kt = (n: string) => read(`android/app/src/main/java/app/zaki/task/${n}.kt`);

describe("the app and the site agree", () => {
  it("a decision's link is what the app takes the approval id from", () => {
    const href = `/inbox/${encodeURIComponent("approval:cmabc123xyz")}`;
    expect(href).toBe("/inbox/approval%3Acmabc123xyz");
    expect(kt("Ring")).toContain('"/inbox/(?:approval:|approval%3A)([^/?#]+)"');
    const m = /\/inbox\/(?:approval:|approval%3A)([^/?#]+)/i.exec(href);
    expect(decodeURIComponent(m![1]!)).toBe("cmabc123xyz");
    expect(read("src/server/approvals.ts")).toContain("href: `/inbox/${encodeURIComponent(`approval:${a.id}`)}`");
  });
  it("the app registers as the kind the site sends data-only messages to, and answers with the calls the site has", () => {
    expect(DEVICE_KINDS).toContain("fcm_android");
    expect(kt("Push")).toContain('"fcm_android"');
    expect(kt("Push")).toContain("/api/push/devices");
    expect(kt("Push")).toContain("/api/push/config");
    expect(kt("Decide")).toContain("/api/approvals/");
    expect(kt("Decide")).toContain("/api/notifications/read");
    expect(read("src/app/api/approvals/[id]/route.ts")).toContain("export async function POST");
  });
  it("every change the app makes carries the site's own Origin (the middleware refuses one that does not)", () => {
    expect(kt("Net")).toContain('setRequestProperty("Origin", BuildConfig.SITE_URL)');
    expect(read("src/middleware.ts")).toContain("sameSiteRequest");
  });
  it("the ring message has every field the app reads", () => {
    const { message } = buildMessage({ kind: "fcm_android", token: "tok_123456789" }, { title: "t", body: "b", href: "/inbox", id: "n", kind: "approval", origin: "https://x.test", ring: true, ringing: { vibrate: [1, 2], renotify: true, silent: false, tone: "default" } });
    const sent = Object.keys(message.data as object);
    for (const field of ["title", "body", "href", "id", "ring", "tone", "vibrate", "silent"]) {
      expect(sent, field).toContain(field);
      expect(kt("Ring") + kt("ZakiMessagingService"), field).toContain(`"${field}"`);
    }
  });
  it("the updater looks for the release and APK names the Android workflow writes", () => {
    const wf = read(".github/workflows/android.yml");
    expect(wf).toContain('"android-v$N"');
    expect(wf).toContain('"zaki-task-$N.apk"');
    expect(kt("Updater")).toContain('startsWith("android-v")');
    expect(kt("Updater")).toContain("^zaki-task-(\\\\d+)\\\\.apk$");
  });
  it("a build is a test build (pre-release) until the owner turns ANDROID_OFFICIAL on, and no key is in the repo", () => {
    const wf = read(".github/workflows/android.yml");
    expect(wf).toContain("flags=(--prerelease)");
    expect(wf).toContain('[ "$OFFICIAL" = "true" ] && flags=()');
    expect(read(".gitignore")).toContain("*.jks");
  });
});
