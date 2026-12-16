/**
 * Zaki Media Buyer for Windows (D308 ب): the site inside a window, nothing else. The window holds no logic of its own: the same session, the same pages. What it adds is the installer and the update:
 * it looks for a newer version on the repository's releases, TELLS the owner, downloads only when he presses «نزّل», and installs only when he presses «ركّب». Nothing is downloaded or installed by itself.
 * The site's address is a setting (the file `config.json` in the app's data folder, or the variable ZAKI_SITE_URL), never a secret, and only https is accepted.
 */
"use strict";

const { app, BrowserWindow, Menu, dialog, shell, session } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const pkg = require("./package.json");

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/** The site's address: the variable, then the owner's file, then the one the build was made with. Anything that is not an https address is refused. */
function siteUrl() {
  const fromFile = (() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "config.json"), "utf8")).siteUrl;
    } catch {
      return undefined;
    }
  })();
  for (const c of [process.env.ZAKI_SITE_URL, fromFile, pkg.zaki.siteUrl]) {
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
    title: "Zaki Media Buyer",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true },
  });
  // the site's own pages stay in the window; any other address opens in the browser (https only), never inside
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    openOutside(target);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, target) => {
    if (new URL(target).origin !== origin) {
      event.preventDefault();
      openOutside(target);
    }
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

function setupUpdates() {
  // the packaged app only (a run from source has nothing to update)
  if (!app.isPackaged) return;
  const { autoUpdater } = require("electron-updater");
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = true;
  autoUpdater.on("update-available", async (info) => {
    if (updating) return;
    const r = await dialog.showMessageBox(win ?? undefined, { type: "info", buttons: ["نزّل", "مش هلق"], defaultId: 0, cancelId: 1, title: "نسخة أحدث", message: `في نسخة أحدث (${info.version}). بدك تنزّلها؟` });
    if (r.response === 0) {
      updating = true;
      if (win) win.setTitle("Zaki Media Buyer — عم ننزّل النسخة الجديدة…");
      void autoUpdater.downloadUpdate().catch(() => {
        updating = false;
        if (win) win.setTitle("Zaki Media Buyer");
        dialog.showErrorBox("ما نزلت النسخة", "جرّب مرة تانية بعد شوي.");
      });
    }
  });
  autoUpdater.on("update-downloaded", async () => {
    updating = false;
    if (win) win.setTitle("Zaki Media Buyer");
    const r = await dialog.showMessageBox(win ?? undefined, { type: "question", buttons: ["ركّب وأعد التشغيل", "بعدين"], defaultId: 0, cancelId: 1, title: "النسخة جاهزة", message: "نزلت النسخة الجديدة. بدك تركّبها هلق؟" });
    if (r.response === 0) autoUpdater.quitAndInstall();
  });
  autoUpdater.on("error", () => {
    updating = false;
  });
  const check = () => void autoUpdater.checkForUpdates().catch(() => undefined);
  check();
  setInterval(check, CHECK_EVERY_MS).unref();
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: "التطبيق", submenu: [{ label: "دوّر على نسخة أحدث", click: check }, { type: "separator" }, { role: "quit", label: "إغلاق" }] }, { label: "عرض", submenu: [{ role: "reload", label: "تحديث الصفحة" }, { role: "togglefullscreen", label: "ملء الشاشة" }] }]));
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
      callback(permission === "notifications" && same);
    });
    createWindow();
    setupUpdates();
  });
  app.on("window-all-closed", () => app.quit());
}
