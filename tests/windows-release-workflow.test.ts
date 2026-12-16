/** D335 · the Windows release workflow and the program agree on ONE fixed link: tag `windows-latest`, an installer named without a version, latest.yml uploaded last, a pre-release, two jobs (only the publish job writes). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const wf = readFileSync(".github/workflows/windows.yml", "utf8");
const pkg = JSON.parse(readFileSync("windows/package.json", "utf8")) as { build: { artifactName: string; publish: { url: string }[] } };

describe("the Windows release workflow", () => {
  it("publishes on the fixed tag the program reads, with the fixed installer name", () => {
    expect(pkg.build.publish[0]!.url.endsWith("/releases/download/windows-latest")).toBe(true);
    expect(wf).toContain("tag=windows-latest");
    expect(wf).toContain("zaki-media-buyer-setup.exe");
    expect(pkg.build.artifactName).toBe("zaki-media-buyer-setup.${ext}");
  });
  it("latest.yml goes up last, the release is a pre-release, and an older run never overwrites a newer build", () => {
    const up = wf.indexOf("dist/zaki-media-buyer-setup.exe dist/zaki-media-buyer-setup.exe.blockmap --clobber");
    const yml = wf.indexOf('gh release upload "$tag" dist/latest.yml --clobber');
    expect(up).toBeGreaterThan(0);
    expect(yml).toBeGreaterThan(up);
    expect(wf).toContain("--prerelease");
    expect(wf).toContain("a newer build");
  });
  it("the version grows with every build (1.0.<run number>) and is checked against latest.yml", () => {
    expect(wf).toContain('v="${base%.*}.${RUN_NUMBER}"');
    expect(wf).toContain('"-c.extraMetadata.version=$VERSION"');
    expect(wf).toContain('grep -q "^version: $VERSION\\$" dist/latest.yml');
  });
  it("two jobs: the build only reads the repository (and holds the optional certificate); only the publish job can write", () => {
    expect(wf.slice(0, wf.indexOf("\njobs:"))).toContain("contents: read");
    const build = wf.slice(wf.indexOf("  build:"), wf.indexOf("  publish:"));
    const publish = wf.slice(wf.indexOf("  publish:"));
    expect(build).not.toContain("contents: write");
    expect(build).toContain("CSC_LINK");
    expect(publish).toContain("contents: write");
    expect(publish).not.toContain("CSC_LINK");
    expect(publish).not.toContain("npm ci");
    expect(wf.match(/github\.ref == 'refs\/heads\/main'/g)!.length).toBeGreaterThanOrEqual(2);
  });
  it("it keeps its name and the manual run (a merge by the repository's own token does not start it)", () => {
    expect(wf).toMatch(/^name: Windows$/m);
    expect(wf).toContain("workflow_dispatch:");
  });
});
