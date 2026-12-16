/** D326 · the Android workflow and the app agree through android/update.json, publish on one fixed pre-release, and never publish without the real signing key. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const wf = readFileSync(".github/workflows/android.yml", "utf8");
const contract = JSON.parse(readFileSync("android/update.json", "utf8")) as Record<string, string>;

describe("the Android release workflow", () => {
  it("reads the names from android/update.json (the file the app is built with), never writes its own", () => {
    expect(wf).toContain("android/update.json");
    for (const k of [".tag", ".apk", ".info"]) expect(wf).toContain(`jq -r ${k} android/update.json`);
    expect(wf).not.toContain("android-v");
    expect(wf).not.toContain("zaki-task");
    expect(contract.tag).toBe("android");
  });
  it("the release is always a pre-release (it must never become the desktop updater's «latest»)", () => {
    expect(wf).toContain("--prerelease");
    expect(wf).not.toMatch(/ANDROID_OFFICIAL/);
    expect(wf).not.toMatch(/--latest/);
  });
  it("the note carries what the app reads: code, name, sha256, notes — and goes up after the APK", () => {
    for (const f of ["code:$code", "name:$name", "sha256:$sha", "notes:$notes"]) expect(wf).toContain(f);
    expect(wf.indexOf('upload "$tag" "dist/$apk_name"')).toBeGreaterThan(0);
    expect(wf.indexOf('upload "$tag" "dist/$info_name"')).toBeGreaterThan(wf.indexOf('upload "$tag" "dist/$apk_name"'));
  });
  it("nothing is published without the real signing key, from main, and a debug-signed build is refused", () => {
    expect(wf).toContain("signed=none");
    expect(wf).toContain("steps.key.outputs.signed == 'release' && github.ref == 'refs/heads/main'");
    expect(wf).toContain("Android Debug");
    expect(wf).not.toContain("throw-away key (it cannot");
  });
  it("the secrets belong to a branch-restricted environment, and only the publish job can write", () => {
    expect(wf).toContain("environment: android-release");
    const build = wf.slice(wf.indexOf("  build:"), wf.indexOf("  publish:"));
    expect(build).not.toContain("contents: write");
    expect(wf.slice(0, wf.indexOf("jobs:"))).toContain("contents: read");
    expect(wf.slice(wf.indexOf("  publish:"))).toContain("contents: write");
    expect(wf.slice(wf.indexOf("  publish:"))).not.toContain("secrets.ANDROID");
    // the signing passwords are never written to the shared environment file
    expect(wf).not.toContain("$GITHUB_ENV");
  });
  it("the file keeps its name and `name: Android` (the run number continues, so the build number stays above every installed build)", () => {
    expect(wf).toMatch(/^name: Android$/m);
  });
});
