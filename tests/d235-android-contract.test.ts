/**
 * D235 · the Android app (android/) is not compiled by this repo's CI, so the places where it must agree with the site are held here: the link of a decision notice, the device kind, the
 * data fields of the ring message, the Origin the site demands of a change, and the fixed release the updater reads (android/update.json, shared with the release workflow).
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
  it("the updater reads ONE fixed release whose names come from android/update.json (the file the release workflow reads too)", () => {
    const c = JSON.parse(read("android/update.json")) as Record<string, string>;
    expect(Object.keys(c).sort()).toEqual(["apk", "info", "tag"]);
    expect(c.tag).toBe("android");
    expect(c.apk).toBe("zaki-tasks.apk");
    expect(c.info).toBe("version.json");
    const g = read("android/app/build.gradle.kts");
    for (const f of ["UPDATE_TAG", "UPDATE_APK", "UPDATE_INFO"]) {
      expect(g).toContain(`buildConfigField("String", "${f}"`);
      expect(kt("Updater")).toContain(`BuildConfig.${f}`);
    }
    expect(kt("Updater")).toContain("/releases/download/${BuildConfig.UPDATE_TAG}");
    // the old per-build tags are gone from the app: only the fixed release is looked at
    expect(kt("Updater")).not.toContain("android-v");
  });
  it("the update is checked before it is offered: a note must carry a newer number and a SHA-256, and the download must match it", () => {
    const u = kt("Updater");
    expect(u).toContain("code <= BuildConfig.VERSION_CODE");
    expect(u).toContain("^[0-9a-f]{64}$");
    expect(u).toContain('MessageDigest.getInstance("SHA-256")');
    expect(u).toContain("out.delete()");
    // a hostile asset cannot fill the phone or hide every later update
    expect(u).toContain("MAX_BYTES");
    expect(u).toContain("code > MAX_CODE");
    expect(u).toContain("https://github.com/");
    // the app never installs by itself: the phone's installer asks, after the owner's tap
    expect(u).toContain("ACTION_VIEW");
    expect(kt("MainActivity")).toContain("updateNow(found)");
  });
  it("an empty keystore path (what the workflow passes when there is no key) is «no key», not a path: the build must not die on it", () => {
    expect(read("android/app/build.gradle.kts")).toContain('System.getenv("ANDROID_KEYSTORE_FILE")?.takeIf { it.isNotBlank() }');
  });
  it("the key maker runs outside the repo, never overwrites a key, and prints the four secrets (it writes nothing into the project)", () => {
    const sh = read("scripts/android-keystore.sh");
    expect(sh).toContain("android/update.json");
    expect(sh).toContain("ما بكتب فوقو");
    for (const k of ["ANDROID_KEYSTORE_B64", "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD"]) expect(sh).toContain(k);
    expect(sh).not.toMatch(/git (add|commit)/);
  });
  it("the app updates ITSELF: at every opening (at most once an hour) a newer build downloads and its installer opens, with no question first; the phone's own «install?» is the one thing left", () => {
    const m = kt("MainActivity");
    expect(m).not.toContain("setPositiveButton");
    expect(m).not.toContain("مش هلق");
    expect(m).not.toContain("declined");
    expect(m).toMatch(/< 3_600_000L\) return/);
    expect(m).not.toContain("6 * 3_600_000L");
    // the look is made from onResume (every opening) and a found build goes straight to the download
    expect(m).toMatch(/override fun onResume\(\)[\s\S]*?checkUpdate\(\)/);
    expect(m).toMatch(/if \(found != null\) runOnUiThread \{ if \(!isFinishing && !updating\) updateNow\(found\) \}/);
    // one at a time
    expect(m).toMatch(/private var updating = false/);
    // the status screen keeps the version line and the «دوّر على تحديث» button
    const st = kt("StatusActivity");
    expect(st).toContain("BuildConfig.VERSION_NAME");
    expect(st).toContain('btn("دوّر على تحديث")');
  });

  it("no key is in the repo", () => {
    expect(read(".gitignore")).toContain("*.jks");
  });
});
