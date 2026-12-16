/** D335 · D336 · the Windows release workflow and the program agree on ONE fixed link (tag `windows-latest`, an installer named without a version), the program is INSTALLED AND OPENED on a Windows machine before anything is published,
 * latest.yml goes up last, the release is a pre-release, and only the publish job can write. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const wf = readFileSync(".github/workflows/windows.yml", "utf8");
const pkg = JSON.parse(readFileSync("windows/package.json", "utf8")) as { build: { artifactName: string; productName: string; publish: { url: string }[] } };
const job = (name: string) => {
  const from = wf.indexOf(`\n  ${name}:`);
  const rest = wf.slice(from + 1);
  const next = rest.slice(1).search(/\n  [a-z]+:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
};

describe("the Windows release workflow", () => {
  it("publishes on the fixed tag the program reads, with the fixed installer name", () => {
    expect(pkg.build.publish[0]!.url.endsWith("/releases/download/windows-latest")).toBe(true);
    expect(wf).toContain("tag=windows-latest");
    expect(wf).toContain("zaki-tasks-setup.exe");
    expect(pkg.build.artifactName).toBe("zaki-tasks-setup.${ext}");
  });
  it("INSTALLS the installer silently and OPENS the installed program on Windows before anything is published (v1.0.0 did not open)", () => {
    const smoke = job("smoke");
    expect(smoke).toContain("runs-on: windows-latest");
    expect(smoke).toContain('"/S", "/D=$dir"');
    expect(smoke).toContain(`${pkg.build.productName}.exe`);
    expect(smoke).toContain("--smoke-test=$out");
    expect(smoke).toContain("--user-data-dir=$data");
    expect(smoke).toContain("did not open");
    expect(smoke).toContain("$r.version -ne $env:VERSION");
    const publish = job("publish");
    expect(publish).toContain("needs: [build, smoke]");
    expect(publish).toContain("needs.smoke.result == 'success'");
  });
  it("latest.yml goes up last, the release is a pre-release, and an older run never overwrites a newer build", () => {
    const up = wf.indexOf("dist/zaki-tasks-setup.exe dist/zaki-tasks-setup.exe.blockmap --clobber");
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
  it("the build only reads the repository (and holds the optional certificate); the smoke job holds nothing; only the publish job can write", () => {
    expect(wf.slice(0, wf.indexOf("\njobs:"))).toContain("contents: read");
    expect(job("build")).not.toContain("contents: write");
    expect(job("build")).toContain("CSC_LINK");
    expect(job("smoke")).not.toMatch(/CSC_|contents: write|secrets\./);
    expect(job("publish")).toContain("contents: write");
    expect(job("publish")).not.toContain("CSC_LINK");
    expect(job("publish")).not.toContain("npm ci");
    expect(wf.match(/github\.ref == 'refs\/heads\/main'/g)!.length).toBeGreaterThanOrEqual(3);
  });
  it("it keeps its name and the manual run (a merge by the repository's own token does not start it)", () => {
    expect(wf).toMatch(/^name: Windows$/m);
    expect(wf).toContain("workflow_dispatch:");
  });
});
