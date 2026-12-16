/** D308 (ب) · the Windows program: the points the program and the site must agree on, and the ones that keep the window safe. The build of the installer is not run here (it needs Windows): this holds what can be read. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const main = readFileSync("windows/main.js", "utf8");
const pkg = JSON.parse(readFileSync("windows/package.json", "utf8")) as {
  zaki: { siteUrl: string; updateRepo: string };
  build: { appId: string; artifactName: string; files: string[]; publish: { provider: string; url: string }[]; nsis: { oneClick: boolean }; win: { target: string[] } };
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

describe("the window is the site and nothing else", () => {
  it("the site is an https address, the same one the Android app opens, and it is read from a setting", () => {
    expect(pkg.zaki.siteUrl).toMatch(/^https:\/\//);
    const gradle = readFileSync("android/app/build.gradle.kts", "utf8");
    expect(gradle).toContain(pkg.zaki.siteUrl);
    expect(main).toContain("ZAKI_SITE_URL");
    expect(main).toContain("config.json");
    expect(main).toMatch(/protocol === "https:"/);
  });
  it("the page cannot reach the machine: isolation on, node off, sandbox on", () => {
    expect(main).toMatch(/contextIsolation: true/);
    expect(main).toMatch(/nodeIntegration: false/);
    expect(main).toMatch(/sandbox: true/);
    expect(main).not.toMatch(/nodeIntegration: true|contextIsolation: false|sandbox: false|webSecurity: false/);
    expect(main).not.toMatch(/enableRemoteModule|allowRunningInsecureContent/);
  });
  it("addresses outside the site open in the browser, https only; the window asks for nothing but notifications from the site", () => {
    expect(main).toContain("setWindowOpenHandler");
    expect(main).toContain("will-navigate");
    expect(main).toContain("will-redirect");
    expect(main).toContain("will-frame-navigate");
    expect(main).toContain("setPermissionCheckHandler");
    expect(main).toMatch(/app\.isPackaged \? undefined : process\.env\.ZAKI_SITE_URL/);
    expect(main).toMatch(/LOGIN_HOSTS = \["facebook.com"\]/);
    expect(main).toMatch(/shell\.openExternal/);
    expect(main).toMatch(/permission === "notifications" && same/);
  });
  it("one copy at a time", () => {
    expect(main).toContain("requestSingleInstanceLock");
  });
});

describe("the update tells, then asks, then asks again", () => {
  it("nothing is downloaded or installed by itself", () => {
    expect(main).toMatch(/autoDownload = false/);
    expect(main).toMatch(/autoInstallOnAppQuit = false/);
    // the download starts only inside the answer to «نزّل», and the install only inside the answer to «ركّب»
    expect(main).toMatch(/response === 0\) \{\s*updating = true/);
    expect(main).toMatch(/response === 0\) autoUpdater\.quitAndInstall/);
    expect(main).not.toMatch(/checkForUpdatesAndNotify/);
    expect(main).toMatch(/allowPrerelease = false/);
    expect(main).toMatch(/disableDifferentialDownload = true/);
    expect(main).toMatch(/quitAndInstall\(true, true\)/);
  });
  it("it looks at ONE fixed address (the `windows-latest` release every build replaces), on open and every six hours, in the packaged app only", () => {
    expect(pkg.build.publish).toEqual([{ provider: "generic", url: `https://github.com/${pkg.zaki.updateRepo}/releases/download/windows-latest` }]);
    // the installer's name never carries a version: the link to it never changes
    expect(pkg.build.artifactName).toBe("zaki-media-buyer-setup.${ext}");
    expect(main).toMatch(/CHECK_EVERY_MS = 6 \* 60 \* 60 \* 1000/);
    expect(main).toMatch(/if \(!app\.isPackaged\) return/);
  });
  it("an installer a person can choose the folder of, for the current user, built for Windows", () => {
    expect(pkg.build.win.target).toEqual(["nsis"]);
    expect(pkg.build.nsis.oneClick).toBe(false);
    expect(pkg.build.appId).toBe("app.zaki.mediabuyer");
  });
  it("the packages are pinned (no range) and carry no secret", () => {
    for (const v of [...Object.values(pkg.dependencies), ...Object.values(pkg.devDependencies)]) expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    expect(JSON.stringify(pkg) + main).not.toMatch(/CSC_|GH_TOKEN|GITHUB_TOKEN|password\s*[:=]|apiKey/i);
  });
});

describe("what the site may ask of the program (D335): the version and a check, from its own pages only", () => {
  const preload = readFileSync("windows/preload.js", "utf8");
  it("the window loads the preload, which hands the site exactly two functions and only on the site's own origin", () => {
    expect(pkg.build.files).toContain("preload.js");
    expect(main).toMatch(/preload: path\.join\(__dirname, "preload\.js"\)/);
    expect(main).toContain("--zaki-origin=");
    expect(preload).toContain('contextBridge.exposeInMainWorld("zakiDesktop"');
    expect(preload).toMatch(/window\.location\.origin === origin/);
    expect(preload.match(/ipcRenderer\.invoke\(/g)).toHaveLength(2);
    // nothing else of Node or the machine reaches the page
    expect(preload).not.toMatch(/require\("(fs|child_process|path|os)"\)|process\.env|shell\./);
  });
  it("the program answers the two calls only to the main frame of the site", () => {
    expect(main).toContain('ipcMain.handle("zaki:version"');
    expect(main).toContain('ipcMain.handle("zaki:check"');
    expect(main).toMatch(/e\.senderFrame === e\.sender\.mainFrame && new URL\(e\.senderFrame\.url\)\.origin === origin/);
    expect((main.match(/ipcMain\.handle\(/g) ?? []).length).toBe(2);
  });
  it("the site draws the line «النسخة» and the button «شيّك على تحديث» in the settings, only inside the program", () => {
    const card = readFileSync("src/components/settings/desktop-app.tsx", "utf8");
    expect(card).toContain("شيّك على تحديث");
    expect(card).toContain("النسخة");
    expect(card).toContain("zakiDesktop");
    expect(card).toContain("if (!version) return null");
    expect(readFileSync("src/app/(app)/settings/page.tsx", "utf8")).toContain("<DesktopApp />");
  });
});
