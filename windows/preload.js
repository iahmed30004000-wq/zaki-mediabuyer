/**
 * What the site may ask of the program (D335): the version it runs and «شيّك على تحديث». Nothing else. It exists only for the site's own pages (the origin the program was started with): any other page the window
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
  });
}
