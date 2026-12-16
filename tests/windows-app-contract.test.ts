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

describe("the update asks ONE question, then installs by itself", () => {
  it("nothing is downloaded or installed by itself", () => {
    expect(main).toMatch(/autoDownload = false/);
    expect(main).toMatch(/autoInstallOnAppQuit = false/);
    // the download starts only inside the answer to «نزّل وثبّت»; the install follows the download (no second question) and opens the program again
    expect(main).toMatch(/response === 0\) \{\s*updating = true/);
    expect(main).toMatch(/update-downloaded", \(\) => \{[\s\S]*?autoUpdater\.quitAndInstall\(true, true\)/);
    expect(main).toContain('buttons: ["نزّل وثبّت", "مش هلق"]');
    expect(main).toContain("في تحديث جديد (النسخة ${info.version}) — نزّله؟");
    // «مش هلق» is asked again at the next opening (the flag lives in memory only)
    expect(main).toMatch(/let declined = false/);
    expect(main).not.toMatch(/checkForUpdatesAndNotify/);
    expect(main).toMatch(/allowPrerelease = false/);
    expect(main).toMatch(/disableDifferentialDownload = true/);
    expect(main).toMatch(/quitAndInstall\(true, true\)/);
  });
  it("it looks at ONE fixed address (the `windows-latest` release every build replaces), on open and every hour, in the packaged app only", () => {
    expect(pkg.build.publish).toEqual([{ provider: "generic", url: `https://github.com/${pkg.zaki.updateRepo}/releases/download/windows-latest` }]);
    // the installer's name never carries a version: the link to it never changes
    expect(pkg.build.artifactName).toBe("zaki-tasks-setup.${ext}");
    expect(main).toMatch(/CHECK_EVERY_MS = 60 \* 60 \* 1000/);
    expect(main).toMatch(/if \(!app\.isPackaged\) return/);
  });
  it("an installer a person can choose the folder of, for the current user, built for Windows", () => {
    expect(pkg.build.win.target).toEqual(["nsis"]);
    expect(pkg.build.nsis.oneClick).toBe(false);
    expect(pkg.build.appId).toBe("app.zaki.tasks");
  });
  it("the packages are pinned (no range) and carry no secret", () => {
    for (const v of [...Object.values(pkg.dependencies), ...Object.values(pkg.devDependencies)]) expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    expect(JSON.stringify(pkg) + main).not.toMatch(/CSC_|GH_TOKEN|GITHUB_TOKEN|password\s*[:=]|apiKey/i);
  });
});

describe("what the site may ask of the program (D335): the version and a check, from its own pages only", () => {
  const preload = readFileSync("windows/preload.js", "utf8");
  it("the window loads the preload, which hands the site exactly four functions (version, check, and D337's sign-in through the browser and its cancel) and only on the site's own origin", () => {
    expect(pkg.build.files).toContain("preload.js");
    expect(main).toMatch(/preload: path\.join\(__dirname, "preload\.js"\)/);
    expect(main).toContain("--zaki-origin=");
    expect(preload).toContain('contextBridge.exposeInMainWorld("zakiDesktop"');
    expect(preload).toMatch(/window\.location\.origin === origin/);
    expect(preload.match(/ipcRenderer\.invoke\(/g)).toHaveLength(4);
    // nothing else of Node or the machine reaches the page
    expect(preload).not.toMatch(/require\("(fs|child_process|path|os)"\)|process\.env|shell\./);
  });
  it("the program answers the four calls only to the main frame of the site", () => {
    expect(main).toContain('ipcMain.handle("zaki:version"');
    expect(main).toContain('ipcMain.handle("zaki:check"');
    expect(main).toMatch(/e\.senderFrame === e\.sender\.mainFrame && new URL\(e\.senderFrame\.url\)\.origin === origin/);
    expect((main.match(/ipcMain\.handle\(/g) ?? []).length).toBe(4);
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

describe("why v1.0.0 did not open, and what keeps it from happening again (D336)", () => {
  // the code only (the comments tell this very story and name the key)
  const code = main.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const keys = new Set([...code.matchAll(/\bpkg\.(\w+)/g)].map((m) => m[1]));
  it("main.js reads from package.json ONLY what survives electron-builder (`zaki`): `build`, `scripts` and `devDependencies` are removed from the copy inside the program, so pkg.build.appId threw at start and no window opened", () => {
    expect([...keys]).toEqual(["zaki"]);
    expect(code).not.toMatch(/pkg\.build|pkg\.scripts|pkg\.devDependencies/);
    expect(main).toMatch(/const APP_ID = "app\.zaki\.tasks"/);
    expect(pkg.build.appId).toBe("app.zaki.tasks");
  });
  it("a failure at start is caught: a log file, the reason in plain words, and the buttons «ابعت السجل» and «افتح مجلد السجل»", () => {
    expect(main).toMatch(/\.catch\(\(e\) => void fatal\(/);
    expect(main).toContain('process.on("uncaughtException"');
    expect(main).toContain('process.on("unhandledRejection"');
    expect(main).toContain("ابعت السجل");
    expect(main).toContain("افتح مجلد السجل");
    expect(main).toContain("/api/desktop/log");
    expect(main).toContain("did-fail-load");
    // a page that does not load shows a page with the reason, never a white window
    expect(main).toContain("ERROR_PAGE");
  });
  it("the program is called Zaki Tasks: the window, the installer, the shortcut, the icon", () => {
    expect(main).toContain('const NAME = "Zaki Tasks"');
    expect((pkg as unknown as { build: { productName: string; win: { icon: string } } }).build.productName).toBe("Zaki Tasks");
    expect((pkg as unknown as { build: { win: { icon: string } } }).build.win.icon).toBe("build/icon.ico");
    expect(readFileSync("windows/build/icon.ico").subarray(0, 4).toString("hex")).toBe("00000100");
    expect(readFileSync("android/app/src/main/res/values/strings.xml", "utf8")).toContain("<string name=\"app_name\">Zaki Tasks</string>");
    expect(JSON.parse(readFileSync("android/update.json", "utf8")).apk).toBe("zaki-tasks.apk");
  });
  it("CI opens the installed program (--smoke-test) before anything is published: the program answers it with a file and an exit code, and the log never keeps an address's path", () => {
    expect(main).toContain("--smoke-test=");
    expect(main).toMatch(/app\.exit\(ok \? 0 : 1\)/);
    expect(main).toMatch(/https\?:\\\/\\\/\[\^\\s\/\]\+/);
  });
});

