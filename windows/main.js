/**
 * Zaki Tasks for Windows (D308 ب · D335 · D336): the site inside a window, nothing else. The window holds no logic of its own: the same session, the same pages. What it adds is the installer, the update, and a way to know WHY it did not open.
 * It looks for a newer version at ONE fixed address, TELLS the owner, downloads only when he presses «نزّل», and installs only when he presses «ركّب». Nothing is downloaded or installed by itself.
 * The site's address is a setting (the file `config.json` in the app's data folder, or the variable ZAKI_SITE_URL when run from source), never a secret, and only https is accepted.
 *
 * WHY THIS FILE IS CAREFUL (D336): v1.0.0 started and showed NOTHING. electron-builder strips `build` (and `scripts`, `devDependencies`) from the package.json that goes inside the program, and v1.0.0 read `pkg.build.appId` while
 * starting: a TypeError inside `whenReady`, no window, no message. Now (1) nothing here reads anything from package.json but `zaki` (the one key that survives), (2) every failure at start is caught, written to a log file and shown in
 * plain words with the buttons «ابعت السجل» and «افتح مجلد السجل», and (3) CI installs the built program on a real Windows machine and opens it (`--smoke-test`) before anything is published.
 */
"use strict";

const { app, BrowserWindow, Menu, dialog, shell, session, ipcMain, clipboard, net, safeStorage } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const pkg = require("./package.json");
const browserSignIn = require("./browser-sign-in.js");

const NAME = "Zaki Tasks";
/** the program's id on Windows (taskbar, notifications). A constant: package.json › build does not exist inside the installed program. */
const APP_ID = "app.zaki.tasks";
const CHECK_EVERY_MS = 60 * 60 * 1000;
const LOG_MAX = 512 * 1024;
/** The sign-in of Meta (the site's «connect» page goes there and comes back): it stays inside the window so the session is one. Any other address opens in the browser. */
const LOGIN_HOSTS = ["facebook.com"];
const insideOk = (u) => u.origin === origin || (u.protocol === "https:" && LOGIN_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`)));

app.setName(NAME);

// state the handlers below read: declared first, so an early failure can never meet an undeclared name
let win = null;
let origin = "";
const smokeArg = process.argv.find((a) => a.startsWith("--smoke-test="));
const smoke = smokeArg ? smokeArg.slice("--smoke-test=".length) : null;
let smokeDone = false;
let fatalShown = false;

// ───────── the log: a file the owner can send, never anything private in it ─────────

let logPath = null;
function initLog() {
  try {
    const dir = path.join(app.getPath("userData"), "logs");
    fs.mkdirSync(dir, { recursive: true });
    logPath = path.join(dir, "zaki-tasks.log");
    if (fs.existsSync(logPath) && fs.statSync(logPath).size > LOG_MAX) fs.renameSync(logPath, `${logPath}.old`);
  } catch {
    logPath = null;
  }
}
/** one line: the time and words. An address is written without its path or query (a session token may ride there); an error with its stack. */
function log(...parts) {
  let home = "";
  let data = "";
  try {
    home = os.homedir();
    data = app.getPath("userData");
  } catch {
    /* no paths: nothing to hide */
  }
  const hide = (t) => [data, home].filter((x) => x && x.length > 3).reduce((acc, x) => acc.split(x).join("~"), t);
  const text = hide(parts
    .map((p) => (p instanceof Error ? p.stack || p.message : String(p)))
    .join(" "))
    .replace(/https?:\/\/[^\s/]+\/[^\s]*/g, (m) => m.replace(/(https?:\/\/[^\s/]+)\/[^\s]*/, "$1/…"));
  try {
    if (logPath) fs.appendFileSync(logPath, `${new Date().toISOString()} ${text}\n`);
  } catch {
    /* a log that cannot be written is not a reason to stop */
  }
}
initLog();
log(`start ${NAME} ${app.getVersion()} packaged=${app.isPackaged} ${process.platform} ${os.release()} ${process.arch} electron=${process.versions.electron}`);

const logTail = (bytes = 40_000) => {
  try {
    const buf = fs.readFileSync(logPath);
    return buf.subarray(Math.max(0, buf.length - bytes)).toString("utf8");
  } catch {
    return "";
  }
};
const header = () => `${NAME} ${app.getVersion()} · ${process.platform} ${os.release()} ${process.arch} · electron ${process.versions.electron}`;

/** The reason in plain words (for a person who is not a programmer): the page's own network codes, then the general case. */
function plainReason(err) {
  const msg = String((err && err.message) || err || "");
  const table = [
    [/ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED/, "ما في إنترنت على الكمبيوتر هلق."],
    [/ERR_NAME_NOT_RESOLVED/, "ما قدرنا نلاقي عنوان الموقع (الإنترنت أو الـDNS)."],
    [/ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET|ERR_CONNECTION_CLOSED|ERR_EMPTY_RESPONSE/, "الموقع رفض الاتصال أو قطعو. جرّب بعد شوي."],
    [/ERR_CONNECTION_TIMED_OUT|ERR_TIMED_OUT/, "الموقع تأخّر كتير بالرد."],
    [/ERR_CERT|ERR_SSL|ERR_BAD_SSL/, "شهادة أمان الموقع مش مقبولة عند الكمبيوتر. غالباً ساعة الكمبيوتر أو التاريخ غلط."],
    [/ERR_PROXY|ERR_TUNNEL/, "إعدادات الوكيل (البروكسي) أو الجدار الناري عم تمنع الاتصال."],
    [/no https address/, "عنوان الموقع بالإعداد مش صالح (لازم يبدأ بـ https)."],
  ];
  for (const [re, words] of table) if (re.test(msg)) return words;
  return `خطأ داخلي بالبرنامج: ${msg.slice(0, 200) || "غير معروف"}`;
}

/** «ابعت السجل»: the program's own log (the last part) goes to the site, which tells the owner. If it cannot be sent, it is copied and its folder opens: nothing is lost. */
async function sendLog() {
  const text = `${header()}\n${logTail()}`;
  let sent = false;
  let why = "";
  try {
    const base = origin || siteUrl().origin;
    const res = await net.fetch(new URL("/api/desktop/log", base).href, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ app: NAME, version: app.getVersion(), os: `${process.platform} ${os.release()} ${process.arch}`.replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 60), electron: process.versions.electron, text: text.slice(-6000) }),
    });
    const answer = res.ok ? await res.json().catch(() => null) : null;
    sent = !!(answer && answer.ok === true);
    if (!sent) why = `الموقع رد ${res.status}`;
  } catch (e) {
    why = plainReason(e);
  }
  log("send-log", sent ? "sent" : `not sent: ${why}`);
  if (sent) {
    await dialog.showMessageBox(win ?? undefined, { type: "info", buttons: ["تمام"], title: NAME, message: "وصل السجل. شكراً." });
    return true;
  }
  clipboard.writeText(text);
  if (logPath) shell.showItemInFolder(logPath);
  await dialog.showMessageBox(win ?? undefined, { type: "info", buttons: ["تمام"], title: NAME, message: "ما قدرنا نبعت السجل", detail: `${why}\nنسخنا السجل للحافظة وفتحنا مجلدو: الصقو بالمحادثة.` });
  return false;
}

const openLogFolder = () => {
  if (logPath) shell.showItemInFolder(logPath);
};

// ───────── when it cannot open: say why, in words, with the log ─────────

/** A failure at start (or while running) that the program cannot go on from. Written to the log, shown in plain words, with «ابعت السجل». The program closes after it only when there is no window. */
async function fatal(what, err) {
  if (fatalShown) return log("FATAL again (already shown)", what, err instanceof Error ? err : String(err));
  log("FATAL", what, err instanceof Error ? err : String(err));
  if (smoke) return smokeEnd(false, `${what}: ${plainReason(err)}`);
  fatalShown = true;
  try {
    if (!app.isReady()) await app.whenReady();
    for (;;) {
      const r = await dialog.showMessageBox(win ?? undefined, {
        type: "error",
        title: NAME,
        message: `${NAME} ما قدر يفتح`,
        detail: `${what}\n\nالسبب: ${plainReason(err)}\n\nالسجل: ${logPath ?? "—"}`,
        buttons: ["ابعت السجل", "افتح مجلد السجل", "إغلاق"],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
      });
      if (r.response === 0) await sendLog();
      else if (r.response === 1) openLogFolder();
      else break;
    }
  } catch (e) {
    log("the message could not be shown", e);
  }
  if (!win) app.exit(1);
  fatalShown = false;
}

process.on("uncaughtException", (e) => void fatal("وقف البرنامج بخطأ", e));
process.on("unhandledRejection", (e) => (win ? log("unhandled rejection", e instanceof Error ? e : String(e)) : void fatal("خطأ بالبرنامج", e)));

// ───────── the smoke test: CI installs the program on Windows and opens it ─────────

function smokeEnd(ok, note, extra = {}) {
  if (!smoke || smokeDone) return;
  smokeDone = true;
  try {
    fs.writeFileSync(smoke, JSON.stringify({ ok, note, version: app.getVersion(), packaged: app.isPackaged, platform: process.platform, windowCreated: !!win, ...extra }));
  } catch (e) {
    log("smoke file", e);
  }
  log("smoke", ok ? "ok" : "FAILED", note);
  app.exit(ok ? 0 : 1);
}

// ───────── the site's address ─────────

/** The site's address: the variable (from source only), then the owner's file, then the one the build was made with. Anything that is not an https address is refused. */
function siteUrl() {
  const fromFile = (() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "config.json"), "utf8")).siteUrl;
    } catch {
      return undefined;
    }
  })();
  // the variable counts only when running from source: the installed program takes the owner's file or the address it was built with
  for (const c of [app.isPackaged ? undefined : process.env.ZAKI_SITE_URL, fromFile, pkg.zaki && pkg.zaki.siteUrl]) {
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

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ERROR_PAGE = (reason, code) =>
  `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>${NAME}</title><body style="font-family:Segoe UI,Tahoma,sans-serif;max-width:560px;margin:12vh auto;padding:0 20px;color:#222">
<h1 style="font-size:24px">${NAME} ما قدر يفتح الموقع</h1><p style="font-size:18px;line-height:1.7">${esc(reason)}</p>
<p style="color:#666;font-size:14px">${esc(code)}</p>
<p style="margin-top:28px"><a href="zaki-action:retry" style="font-size:18px;padding:10px 18px;background:#5b3df5;color:#fff;border-radius:8px;text-decoration:none">جرّب كمان مرة</a>
 <a href="zaki-action:log" style="font-size:18px;padding:10px 18px;border:1px solid #888;color:#222;border-radius:8px;text-decoration:none;margin-inline-start:8px">ابعت السجل</a>
 <a href="zaki-action:folder" style="font-size:16px;margin-inline-start:12px;color:#444">افتح مجلد السجل</a></p></body></html>`;

function showError(reason, code) {
  if (!win) return;
  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(ERROR_PAGE(reason, code))}`).catch((e) => log("error page", e));
}

function createWindow() {
  const url = siteUrl();
  origin = url.origin;
  const icon = path.join(__dirname, "build", "icon.png");
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 360,
    title: `${NAME} — ${url.hostname}`,
    autoHideMenuBar: true,
    ...(fs.existsSync(icon) ? { icon } : {}),
    show: !smoke,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, preload: path.join(__dirname, "preload.js"), additionalArguments: [`--zaki-origin=${origin}`] },
  });
  log("window created", origin);
  // the site's own pages stay in the window; any other address opens in the browser (https only), never inside
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    // a page of the site opens in this same window (it keeps the session); anything else goes to the browser
    try {
      const u = new URL(target);
      if (u.origin === origin) win?.loadURL(u.href).catch((e) => log("loadURL", e));
      else openOutside(target);
    } catch {
      /* not an address: nothing opens */
    }
    return { action: "deny" };
  });
  const guard = (event, target) => {
    // the program's own error page has three links (retry · send the log · open the folder): they are ours, only from that page
    if (target.startsWith("zaki-action:") && win && win.webContents.getURL().startsWith("data:text/html")) {
      event.preventDefault();
      const act = target.slice("zaki-action:".length);
      if (act === "retry") win.loadURL(url.href).catch((e) => log("retry", e));
      else if (act === "log") void sendLog();
      else if (act === "folder") openLogFolder();
      return;
    }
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
  // the page did not load: say why in the window (never a white screen)
  win.webContents.on("did-fail-load", (_e, code, description, failedUrl, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3 = a navigation that was replaced by another one
    let where = "";
    try {
      where = new URL(failedUrl).origin;
    } catch {
      /* no address */
    }
    log("did-fail-load", code, description, where);
    if (smoke) return smokeEnd(true, "the window opened (the page could not load here)", { loaded: false, reason: description });
    showError(plainReason(description), description);
  });
  win.webContents.on("did-finish-load", () => {
    if (smoke && win && !win.webContents.getURL().startsWith("data:")) smokeEnd(true, "the window opened and the page loaded", { loaded: true });
  });
  win.webContents.on("render-process-gone", (_e, d) => void fatal("نافذة البرنامج وقفت", new Error(`render-process-gone ${d.reason}`)));
  win.on("closed", () => {
    win = null;
  });
  win.loadURL(url.href).catch((e) => log("loadURL", e)); // a page that cannot load is told by did-fail-load, not by this promise
}

function openOutside(target) {
  try {
    if (new URL(target).protocol === "https:") void shell.openExternal(target);
  } catch {
    /* not an address: nothing opens */
  }
}

// ───────── «ادخل من المتصفح»: the sign-in through the default browser (D337) ─────────

/** the site's cookie of a program that signed in through the browser (the name the site gives it) and the file that keeps a copy of it, sealed with Windows' own vault (DPAPI, through safeStorage) */
const SESSION_COOKIE = "mb_session";
const RENEW_EVERY_MS = 12 * 60 * 60 * 1000;
const sessionFile = () => path.join(app.getPath("userData"), "app-session.bin");
let signingIn = null;
/** the site's address before the window exists (the sealed copy is put back before the first window) */
const siteOrigin = () => origin || siteUrl().origin;

/** One request to the site from the program itself (never from a page): it shares the window's cookie jar, so the cookie the site sets lands where the window reads it. */
function sitePost(pathname, body) {
  return new Promise((resolve, reject) => {
    const req = net.request({ method: "POST", url: new URL(pathname, siteOrigin()).href, session: session.defaultSession, useSessionCookies: true, redirect: "error" });
    const timer = setTimeout(() => {
      req.abort();
      reject(new Error("timeout"));
    }, 20_000);
    req.setHeader("content-type", "application/json");
    req.on("response", (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        clearTimeout(timer);
        let json = null;
        try {
          json = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
          /* no body */
        }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    req.end(body ? JSON.stringify(body) : undefined);
  });
}

const readCookie = async () => (await session.defaultSession.cookies.get({ url: siteOrigin(), name: SESSION_COOKIE }))[0] || null;

/** a copy of the program's session cookie, sealed with the vault of this Windows account. Without the vault nothing is written (the window's own cookie store still keeps it). */
async function saveSession() {
  try {
    const c = await readCookie();
    if (!c) return forgetSession();
    if (!safeStorage.isEncryptionAvailable()) {
      // no vault: no copy, and an older copy is not left behind
      forgetSession();
      return log("no secure storage: the session is kept by the window only");
    }
    const sealed = safeStorage.encryptString(JSON.stringify({ v: c.value, exp: c.expirationDate || null }));
    fs.writeFileSync(sessionFile(), sealed, { mode: 0o600 });
  } catch (e) {
    log("save session", e);
  }
}

function forgetSession() {
  try {
    fs.rmSync(sessionFile(), { force: true });
  } catch (e) {
    log("forget session", e);
  }
}

/** At start: if the window's own store lost the cookie but the sealed copy is here, put it back. Only the program's own origin, https, httpOnly. */
async function restoreSession() {
  try {
    if (!fs.existsSync(sessionFile()) || (await readCookie()) || !safeStorage.isEncryptionAvailable()) return;
    const data = JSON.parse(safeStorage.decryptString(fs.readFileSync(sessionFile())));
    if (typeof data.v !== "string" || !data.v || (data.exp && data.exp * 1000 < Date.now())) return forgetSession();
    await session.defaultSession.cookies.set({ url: siteOrigin(), name: SESSION_COOKIE, value: data.v, path: "/", secure: true, httpOnly: true, sameSite: "lax", ...(data.exp ? { expirationDate: data.exp } : {}) });
    log("session restored from the secure copy");
  } catch (e) {
    log("restore session", e);
    forgetSession();
  }
}

/** The program is in use: the site pushes the session forward. A 401 means the device was pulled (or the person signed out everywhere): the copy is erased, the window shows the sign-in. */
async function renewSession() {
  try {
    if (!(await readCookie())) return forgetSession();
    const r = await sitePost("/api/auth/app-sign-in/renew");
    if (r.status === 401) {
      log("renew: the device was pulled");
      return forgetSession();
    }
    // only a program's own session is copied (an e-mail sign-in answers 200 with renewed:false)
    if (r.status === 200 && r.json && r.json.renewed === true) await saveSession();
  } catch (e) {
    log("renew failed", e); // no network is not a sign-out: nothing is erased
  }
}

/** The whole round trip. Always settles with a state the site's page can show in words: ok · cancelled · denied · error. */
function signInWithBrowser() {
  if (signingIn) return signingIn.promise;
  // «job» is the one in flight BEFORE the body runs, so a throw at its first line cannot leave a finished job behind
  const job = {
    cancelled: false,
    stop: () => undefined,
    cancel() {
      job.cancelled = true;
      job.stop();
    },
  };
  signingIn = job;
  job.promise = (async () => {
    await null;
    let loop = null;
    try {
      const pkce = browserSignIn.makePkce();
      loop = await browserSignIn.startLoopback(pkce.state);
      job.stop = loop.cancel;
      // «إلغاء» pressed while the listener was still starting: the browser never opens
      if (job.cancelled) throw new Error("cancelled");
      const target = browserSignIn.askUrl(siteOrigin(), { challenge: pkce.challenge, state: pkce.state, redirect: loop.redirect });
      log("browser sign-in: opening the browser on port", loop.port);
      await shell.openExternal(target);
      const got = await loop.result;
      if (got.denied) return { state: "denied" };
      const r = await sitePost("/api/auth/app-sign-in/exchange", { code: got.code, verifier: pkce.verifier, redirect: loop.redirect });
      if (r.status !== 200) {
        log("browser sign-in: the site said", r.status);
        return { state: "error", message: r.status === 401 ? "الموقع ما قبل الرمز (انتهى أو انستعمل). جرّب من جديد." : "الموقع ما رد بشكل صحيح. جرّب بعد شوي." };
      }
      await saveSession();
      win?.show();
      win?.focus();
      log("browser sign-in: done");
      return { state: "ok" };
    } catch (e) {
      const msg = e && e.message;
      if (msg === "cancelled") return { state: "cancelled" };
      log("browser sign-in failed", e instanceof Error ? e : String(e));
      return { state: "error", message: msg === "timeout" ? "ما صار رد بالوقت المحدد. جرّب من جديد." : plainReason(e) };
    } finally {
      if (loop) loop.cancel();
      if (signingIn === job) signingIn = null;
    }
  })();
  return job.promise;
}

// ───────── the update: ONE question, then it downloads, installs and opens again by itself ─────────

let updating = false;
let prompting = false;
// «مش هلق» is remembered until the program is opened again (the hourly look stays quiet; the menu and the site's button still ask)
let declined = false;

function setupUpdates() {
  // the packaged app only (a run from source has nothing to update)
  if (!app.isPackaged) return;
  const { autoUpdater } = require("electron-updater");
  // the smoke test only proves the module is inside the program: it asks nothing from the network
  if (smoke) return;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  // the update comes from ONE fixed address (the `windows-latest` release: package.json › build.publish), the same link every build replaces: see windows/README.md
  autoUpdater.allowPrerelease = false;
  // the installer has one fixed name (no version in it): the old package for a differential download cannot be told apart, so the whole file is always downloaded
  autoUpdater.disableDifferentialDownload = true;
  let manual = false;
  const title = () => win && win.setTitle(`${NAME} — ${new URL(origin).hostname}`);
  autoUpdater.on("update-available", async (info) => {
    if (updating || prompting) return;
    if (declined && !manual) return;
    prompting = true;
    const r = await dialog.showMessageBox(win ?? undefined, { type: "info", buttons: ["نزّل وثبّت", "مش هلق"], defaultId: 0, cancelId: 1, title: "تحديث جديد", message: `في تحديث جديد (النسخة ${info.version}) — نزّله؟` });
    prompting = false;
    manual = false;
    if (r.response === 0) {
      updating = true;
      if (win) win.setTitle(`${NAME} — عم ننزّل النسخة الجديدة…`);
      void autoUpdater.downloadUpdate().catch((e) => {
        log("download failed", e);
        updating = false;
        title();
        dialog.showErrorBox("ما نزلت النسخة", "جرّب مرة تانية بعد شوي.");
      });
    } else {
      declined = true;
    }
  });
  autoUpdater.on("update-not-available", () => {
    if (manual) void dialog.showMessageBox(win ?? undefined, { type: "info", buttons: ["تمام"], title: "التحديث", message: "عندك آخر نسخة." });
    manual = false;
  });
  autoUpdater.on("update-downloaded", () => {
    updating = false;
    title();
    // the owner already said «نزّل وثبّت»: it installs without more questions and opens again
    autoUpdater.quitAndInstall(true, true);
  });
  autoUpdater.on("error", (e) => {
    log("updater", e);
    updating = false;
    title();
    if (manual) dialog.showErrorBox("ما قدرنا ندوّر", "جرّب مرة تانية بعد شوي.");
    manual = false;
  });
  const check = () => void autoUpdater.checkForUpdates().catch((e) => log("check failed", e));
  check();
  setInterval(check, CHECK_EVERY_MS).unref();
  checkNow = () => {
    manual = true;
    check();
  };
  // the site's «شيّك على تحديث» button: the answer in plain words (the same questions are asked in the window when there is a newer version)
  checkForSite = async () => {
    // pressing the button is asking: «مش هلق» of an earlier look no longer keeps it quiet
    declined = false;
    try {
      const r = await autoUpdater.checkForUpdates();
      const latest = r && r.updateInfo ? String(r.updateInfo.version) : null;
      return latest && latest !== app.getVersion() && r.isUpdateAvailable ? { state: "available", current: app.getVersion(), latest } : { state: "latest", current: app.getVersion(), latest };
    } catch (e) {
      log("check for site failed", e);
      return { state: "error", current: app.getVersion(), latest: null };
    }
  };
}

let checkNow = () => undefined;
let checkForSite = async () => ({ state: "error", current: app.getVersion(), latest: null });

function setupMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "التطبيق",
        submenu: [
          { label: `دوّر على نسخة أحدث (النسخة ${app.getVersion()})`, click: () => checkNow() },
          { label: "ابعت السجل", click: () => void sendLog() },
          { label: "افتح مجلد السجل", click: () => openLogFolder() },
          { type: "separator" },
          { role: "quit", label: "إغلاق" },
        ],
      },
      { label: "تحرير", submenu: [{ role: "undo", label: "تراجع" }, { role: "redo", label: "إعادة" }, { type: "separator" }, { role: "cut", label: "قص" }, { role: "copy", label: "نسخ" }, { role: "paste", label: "لصق" }, { role: "selectAll", label: "تحديد الكل" }] },
      { label: "عرض", submenu: [{ role: "reload", label: "تحديث الصفحة" }, { role: "togglefullscreen", label: "ملء الشاشة" }] },
    ]),
  );
}

// ───────── start ─────────

if (!smoke && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app
    .whenReady()
    .then(async () => {
      app.setAppUserModelId(APP_ID);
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
      ipcMain.handle("zaki:browser-sign-in", (e) => (fromSite(e) ? signInWithBrowser() : { state: "error", message: "غير مسموح" }));
      ipcMain.handle("zaki:browser-sign-in-cancel", (e) => {
        if (fromSite(e) && signingIn) signingIn.cancel();
        return true;
      });
      setupMenu();
      // the sealed copy of the session first (so the first page already knows the person), then the window; the renewal runs behind it
      if (!smoke) await restoreSession();
      // a sign-out inside the window removes the cookie: the sealed copy goes with it (a cookie replaced by a new sign-in is «overwrite», not this)
      session.defaultSession.cookies.on("changed", (_e, cookie, cause, removed) => {
        if (removed && cause === "explicit" && cookie.name === SESSION_COOKIE) forgetSession();
      });
      createWindow();
      if (!smoke) {
        void renewSession();
        setInterval(() => void renewSession(), RENEW_EVERY_MS).unref();
      }
      setupUpdates();
      if (smoke) setTimeout(() => smokeEnd(false, "no answer from the window in 60 seconds"), 60_000).unref();
    })
    .catch((e) => void fatal("البرنامج وقف وهو عم يفتح", e));
  app.on("window-all-closed", () => app.quit());
}
