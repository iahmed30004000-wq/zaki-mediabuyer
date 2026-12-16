/**
 * Zaki Media Buyer for Windows (D308 ب): the site inside a window, nothing else. The window holds no logic of its own: the same session, the same pages. What it adds is the installer and the update:
 * it looks for a newer version on the repository's releases, TELLS the owner, downloads only when he presses «نزّل», and installs only when he presses «ركّب». Nothing is downloaded or installed by itself.
 * The site's address is a setting (the file `config.json` in the app's data folder, or the variable ZAKI_SITE_URL), never a secret, and only https is accepted.
 */
"use strict";

const { app, BrowserWindow, Menu, dialog, shell, session, ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const pkg = require("./package.json");

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
/** The sign-in of Meta (the site's «connect» page goes there and comes back): it stays inside the window so the session is one. Any other address opens in the browser. */
const LOGIN_HOSTS = ["facebook.com"];
const insideOk = (u) => u.origin === origin || (u.protocol === "https:" && LOGIN_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`)));

/** The site's address: the variable, then the owner's file, then the one the build was made with. Anything that is not an https address is refused. */
function siteUrl() {
  const fromFile = (() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "config.json"), "utf8")).siteUrl;
    } catch {
      return undefined;
    }
  })();
  // the variable counts only when running from source: the installed program takes the owner's file or the address it was built with
  for (const c of [app.isPackaged ? undefined : process.env.ZAKI_SITE_URL, fromFile, pkg.zaki.siteUrl]) {
    if (typeof c !== "string") continue;
    try {
      const u = new URL(c);
      if (u.protocol === "https:") return u;
    } catch {
      /* the next one */
    }
  }
  throw new Error("no https address for the site");
}

let win = null;
let origin = "";

function createWindow() {
  const url = siteUrl();
  origin = url.origin;
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 360,
    title: `Zaki Media Buyer — ${url.hostname}`,
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, preload: path.join(__dirname, "preload.js"), additionalArguments: [`--zaki-origin=${origin}`] },
  });
  // the site's own pages stay in the window; any other address opens in the browser (https only), never inside
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    // a page of the site opens in this same window (it keeps the session); anything else goes to the browser
    try {
      const u = new URL(target);
      if (u.origin === origin) void win?.loadURL(u.href);
      else openOutside(target);
    } catch {
      /* not an address: nothing opens */
    }
    return { action: "deny" };
  });
  const guard = (event, target) => {
    let ok = false;
    try {
      ok = insideOk(new URL(target));
    } catch {
      /* not an address: no */
    }
    if (!ok) {
      event.preventDefault();
      openOutside(target);
    }
  };
  win.webContents.on("will-navigate", guard);
  win.webContents.on("will-redirect", guard);
  win.webContents.on("will-frame-navigate", (event) => {
    if (!event.isMainFrame) guard(event, event.url);
  });
  win.on("closed", () => {
    win = null;
  });
  void win.loadURL(url.href);
}

function openOutside(target) {
  try {
    if (new URL(target).protocol === "https:") void shell.openExternal(target);
  } catch {
    /* not an address: nothing opens */
  }
}

// ───────── the update: tell, then ask, then ask again ─────────

let updating = false;
let prompting = false;

function setupUpdates() {
  // the packaged app only (a run from source has nothing to update)
  if (!app.isPackaged) return;
  const { autoUpdater } = require("electron-updater");
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  // the update comes from ONE fixed address (the `windows-latest` release: package.json › build.publish), the same link every build replaces: see windows/README.md
  autoUpdater.allowPrerelease = false;
  // the installer has one fixed name (no version in it): the old package for a differential download cannot be told apart, so the whole file is always downloaded
  autoUpdater.disableDifferentialDownload = true;
  let manual = false;
  const title = () => win && win.setTitle(`Zaki Media Buyer — ${new URL(origin).hostname}`);
  autoUpdater.on("update-available", async (info) => {
    if (updating || prompting) return;
    prompting = true;
    const r = await dialog.showMessageBox(win ?? undefined, { type: "info", buttons: ["نزّل", "مش هلق"], defaultId: 0, cancelId: 1, title: "نسخة أحدث", message: `في نسخة أحدث (${info.version}). بدك تنزّلها؟` });
    prompting = false;
    if (r.response === 0) {
      updating = true;
      if (win) win.setTitle("Zaki Media Buyer — عم ننزّل النسخة الجديدة…");
      void autoUpdater.downloadUpdate().catch(() => {
        updating = false;
        title();
        dialog.showErrorBox("ما نزلت النسخة", "جرّب مرة تانية بعد شوي.");
      });
    }
  });
  autoUpdater.on("update-not-available", () => {
    if (manual) void dialog.showMessageBox(win ?? undefined, { type: "info", buttons: ["تمام"], title: "التحديث", message: "عندك آخر نسخة." });
    manual = false;
  });
  autoUpdater.on("update-downloaded", async () => {
    updating = false;
    title();
    prompting = true;
    const r = await dialog.showMessageBox(win ?? undefined, { type: "question", buttons: ["ركّب وأعد التشغيل", "بعدين"], defaultId: 0, cancelId: 1, title: "النسخة جاهزة", message: "نزلت النسخة الجديدة. بدك تركّبها هلق؟" });
    prompting = false;
    // the owner pressed «ركّب»: it installs without more questions and opens again
    if (r.response === 0) autoUpdater.quitAndInstall(true, true);
  });
  autoUpdater.on("error", () => {
    updating = false;
    title();
    if (manual) dialog.showErrorBox("ما قدرنا ندوّر", "جرّب مرة تانية بعد شوي.");
    manual = false;
  });
  const check = () => void autoUpdater.checkForUpdates().catch(() => undefined);
  check();
  setInterval(check, CHECK_EVERY_MS).unref();
  checkNow = () => {
    manual = true;
    check();
  };
  // the site's «شيّك على تحديث» button: the answer in plain words (the same questions are asked in the window when there is a newer version)
  checkForSite = async () => {
    try {
      const r = await autoUpdater.checkForUpdates();
      const latest = r && r.updateInfo ? String(r.updateInfo.version) : null;
      return latest && latest !== app.getVersion() && r.isUpdateAvailable ? { state: "available", current: app.getVersion(), latest } : { state: "latest", current: app.getVersion(), latest };
    } catch {
      return { state: "error", current: app.getVersion(), latest: null };
    }
  };
}

let checkNow = () => undefined;
let checkForSite = async () => ({ state: "error", current: app.getVersion(), latest: null });

function setupMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { label: "التطبيق", submenu: [{ label: `دوّر على نسخة أحدث (النسخة ${app.getVersion()})`, click: () => checkNow() }, { type: "separator" }, { role: "quit", label: "إغلاق" }] },
      { label: "تحرير", submenu: [{ role: "undo", label: "تراجع" }, { role: "redo", label: "إعادة" }, { type: "separator" }, { role: "cut", label: "قص" }, { role: "copy", label: "نسخ" }, { role: "paste", label: "لصق" }, { role: "selectAll", label: "تحديد الكل" }] },
      { label: "عرض", submenu: [{ role: "reload", label: "تحديث الصفحة" }, { role: "togglefullscreen", label: "ملء الشاشة" }] },
    ]),
  );
}

// ───────── start ─────────

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(() => {
    app.setAppUserModelId(pkg.build.appId);
    // the window asks for nothing but notifications, and only from the site itself
    session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
      let same = false;
      try {
        same = new URL(details.requestingUrl).origin === origin;
      } catch {
        /* no */
      }
      callback(permission === "notifications" && same && details.isMainFrame !== false);
    });
    session.defaultSession.setPermissionCheckHandler((_wc, permission, requestingOrigin) => permission === "notifications" && requestingOrigin === origin);
    // the two things the site's own pages may ask (and only from the site's own main frame)
    const fromSite = (e) => {
      try {
        return e.senderFrame === e.sender.mainFrame && new URL(e.senderFrame.url).origin === origin;
      } catch {
        return false;
      }
    };
    ipcMain.handle("zaki:version", (e) => (fromSite(e) ? app.getVersion() : null));
    ipcMain.handle("zaki:check", (e) => (fromSite(e) ? (app.isPackaged ? checkForSite() : { state: "source", current: app.getVersion(), latest: null }) : null));
    setupMenu();
    createWindow();
    setupUpdates();
  });
  app.on("window-all-closed", () => app.quit());
}
