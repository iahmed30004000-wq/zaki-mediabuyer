/**
 * LEGO · W1/W3 — THE SCREENS OF THE WORLD (the mockup's `w3Screen` / `scrDraw`): a canvas texture on every monitor. Idle is a slow scroll of lines; work scrolls fast and shows a progress bar; an outage is red and flashing with «انقطع الاتصال»;
 * a fix is green with a tick and «رجع شغّال». The home office's screens are bars and a line. Drawing is a function of the time it is given and of the state the site gave: nothing is random-driven activity.
 */
import * as THREE from "three";
import { canvasTexture, fontFace } from "./draw";

export interface Screen {
  c: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  col: string;
  home: boolean;
  nx: number;
}

export function makeScreen(col: string, home = false, nx = 0.1): Screen {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 150;
  return { c, ctx: c.getContext("2d")!, tex: canvasTexture(c), col, home, nx };
}

export type ScreenMode = "idle" | "work" | "out" | "fix";

const W = 256;
const H = 150;

export function drawScreen(S: Screen, mode: ScreenMode, t: number, ac?: string): void {
  const x = S.ctx;
  x.direction = "rtl";
  if (mode === "out") {
    const on = Math.floor(t * 4) % 2;
    x.fillStyle = on ? "#C21A22" : "#3A0A0E";
    x.fillRect(0, 0, W, H);
    for (let i = 0; i < 14; i++) {
      x.fillStyle = `rgba(255,255,255,${0.18 * ((Math.sin(t * 7 + i * 12.9) + 1) / 2)})`;
      x.fillRect(0, ((i * 37 + t * 90) % H), W, 1 + (i % 3));
    }
    x.fillStyle = "#FFD35A";
    x.beginPath();
    x.moveTo(128, 18);
    x.lineTo(166, 86);
    x.lineTo(90, 86);
    x.closePath();
    x.fill();
    x.fillStyle = "#3A0A0E";
    x.fillRect(124, 38, 8, 28);
    x.fillRect(124, 72, 8, 8);
    x.font = `800 25px ${fontFace()}`;
    x.fillStyle = "#fff";
    x.textAlign = "center";
    x.fillText("انقطع الاتصال", 128, 124);
    S.tex.needsUpdate = true;
    return;
  }
  if (mode === "fix") {
    x.fillStyle = "#0F7A4E";
    x.fillRect(0, 0, W, H);
    x.strokeStyle = "#fff";
    x.lineWidth = 12;
    x.lineCap = "round";
    x.beginPath();
    x.moveTo(98, 72);
    x.lineTo(120, 94);
    x.lineTo(160, 50);
    x.stroke();
    x.font = `800 25px ${fontFace()}`;
    x.fillStyle = "#fff";
    x.textAlign = "center";
    x.fillText("رجع شغّال", 128, 132);
    S.tex.needsUpdate = true;
    return;
  }
  const col = ac ?? S.col;
  const work = mode === "work";
  x.fillStyle = "#11152A";
  x.fillRect(0, 0, W, H);
  x.fillStyle = col;
  x.fillRect(0, 0, W, 14);
  x.fillStyle = "rgba(255,255,255,.85)";
  [0, 1, 2].forEach((i) => {
    x.beginPath();
    x.arc(W - 10 - i * 12, 7, 3.4, 0, 7);
    x.fill();
  });
  if (S.home) {
    const n = 7;
    for (let i = 0; i < n; i++) {
      const h = 24 + 52 * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 1.7 + S.nx * 9));
      const bx = 18 + i * 32;
      x.fillStyle = i % 2 ? "#7CF3FF" : "#6C7BF5";
      x.fillRect(bx, H - 12 - h, 20, h);
    }
    x.strokeStyle = "#FFD35A";
    x.lineWidth = 3;
    x.beginPath();
    for (let i = 0; i <= 24; i++) {
      const px = 10 + i * 10;
      const py = 48 - 18 * Math.sin(t * 0.9 + i * 0.5);
      if (i) x.lineTo(px, py);
      else x.moveTo(px, py);
    }
    x.stroke();
    S.tex.needsUpdate = true;
    return;
  }
  const sp = work ? 46 : 10;
  const base = t * sp;
  const off = base % 13;
  const r0 = Math.floor(base / 13);
  for (let i = 0; i < 10; i++) {
    const y = 24 + i * 13 - off;
    if (y < 18 || y > H - 18) continue;
    const ri = r0 + i;
    const w = 26 + ((ri * 73) % 97) * 1.15;
    const ind = ((ri * 31) % 4) * 12;
    x.fillStyle = ["#8FA3D9", col, "#7CFFD4", "#FFD35A"][(ri * 7) % 4]!;
    x.globalAlpha = work ? 0.95 : 0.6;
    x.fillRect(W - 12 - ind - w, y, w, 6);
    x.globalAlpha = 1;
  }
  x.fillStyle = "rgba(255,255,255,.08)";
  x.fillRect(0, H - 14, W, 14);
  if (work) {
    const p = (t * 0.35) % 1;
    x.fillStyle = col;
    x.fillRect(W - W * p, H - 14, W * p, 14);
    if (Math.floor(t * 3) % 2) {
      x.fillStyle = "#fff";
      x.fillRect(16, 30, 8, 14);
    }
  }
  S.tex.needsUpdate = true;
}
