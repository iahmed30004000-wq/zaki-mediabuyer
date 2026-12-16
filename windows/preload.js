/**
 * What the site may ask of the program (D335, D337): the version it runs, «شيّك على تحديث» and «ادخل من المتصفح». Nothing else. It exists only for the site's own pages (the origin the program was started with): any other page the window
 * shows (the sign-in of Meta) gets nothing. The page never gets Node, a file or a path: two functions that return plain words.
 */
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const arg = process.argv.find((a) => a.startsWith("--zaki-origin="));
const origin = arg ? arg.slice("--zaki-origin=".length) : "";

if (origin && window.location.origin === origin) {
  contextBridge.exposeInMainWorld("zakiDesktop", {
    version: () => ipcRenderer.invoke("zaki:version"),
    check: () => ipcRenderer.invoke("zaki:check"),
    // «ادخل من المتصفح» (D337): opens the default browser on the site's approval page and answers { state: ok | cancelled | denied | error, message? }
    signInWithBrowser: () => ipcRenderer.invoke("zaki:browser-sign-in"),
    cancelBrowserSignIn: () => ipcRenderer.invoke("zaki:browser-sign-in-cancel"),
  });
}
