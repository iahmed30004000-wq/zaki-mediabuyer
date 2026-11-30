/**
 * LANE W3-screens-canvas — the painters (the mockup's `scrDraw`, with the random taken out): one canvas 256×150, painted by mode. Idle is a slow scroll of rows of the room's colour, work a fast scroll with a caret and a progress bar, out is red and flashing with «انقطع الاتصال»,
 * fix is green with a tick and «رجع شغّال». The office monitors are bars and a line; the office TV is a calm summary of the counts.
 */
import { rr } from "../draw";
import { SCREEN_H as H, SCREEN_W as W, ROW_H, caretOn, outFlash, rowShape, scrollState, workProgress, type HomeMode, type OfficeSummary, type ScreenMode } from "./logic";

type G = CanvasRenderingContext2D;
export interface PaintOpts {
  t: number;
  /** the canvas font face (`fontFace()` of draw.ts, read once per pass) */
  font: string;
  reduced: boolean;
}

const BG = "#11152A";
const TINTS = ["#8FA3D9", "", "#7CFFD4", "#FFD35A"] as const;

function chrome(x: G, col: string): void {
  x.fillStyle = BG;
  x.fillRect(0, 0, W, H);
  x.fillStyle = col;
  x.fillRect(0, 0, W, 14);
  x.fillStyle = "rgba(255,255,255,.85)";
  for (let i = 0; i < 3; i++) {
    x.beginPath();
    x.arc(W - 10 - i * 12, 7, 3.4, 0, 7);
    x.fill();
  }
}

export function paintOutage(x: G, o: PaintOpts): void {
  const t = o.reduced ? 0 : o.t;
  x.direction = "rtl";
  x.fillStyle = outFlash(t, o.reduced) ? "#C21A22" : "#3A0A0E";
  x.fillRect(0, 0, W, H);
  for (let i = 0; i < 14; i++) {
    x.fillStyle = `rgba(255,255,255,${0.18 * ((Math.sin(t * 7 + i * 12.9) + 1) / 2)})`;
    x.fillRect(0, (i * 37 + t * 90) % H, W, 1 + (i % 3));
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
  x.font = `800 25px ${o.font}`;
  x.fillStyle = "#fff";
  x.textAlign = "center";
  x.fillText("انقطع الاتصال", 128, 124);
}

export function paintFix(x: G, o: PaintOpts): void {
  x.direction = "rtl";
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
  x.font = `800 25px ${o.font}`;
  x.fillStyle = "#fff";
  x.textAlign = "center";
  x.fillText("رجع شغّال", 128, 132);
}

/** A room's monitor: rows scrolling (slow when idle, fast and in the working desk's colour when a desk works), the progress bar and the caret while working. */
export function paintRoom(x: G, mode: "idle" | "work", col: string, o: PaintOpts): void {
  const t = o.reduced ? 0 : o.t;
  const work = mode === "work";
  x.direction = "rtl";
  chrome(x, col);
  const { off, row0 } = scrollState(mode, t);
  for (let i = 0; i < 10; i++) {
    const y = 24 + i * ROW_H - off;
    if (y < 18 || y > H - 18) continue;
    const r = rowShape(row0 + i);
    x.fillStyle = TINTS[r.tint] || col;
    x.globalAlpha = work ? 0.95 : 0.6;
    x.fillRect(W - 12 - r.ind - r.w, y, r.w, 6);
    x.globalAlpha = 1;
  }
  x.fillStyle = "rgba(255,255,255,.08)";
  x.fillRect(0, H - 14, W, 14);
  if (work) {
    const p = workProgress(t);
    x.fillStyle = col;
    x.fillRect(W - W * p, H - 14, W * p, 14);
    if (caretOn(t)) {
      x.fillStyle = "#fff";
      x.fillRect(16, 30, 8, 14);
    }
  }
}

/** An office desk's monitor: bars and a line (slow when the office is idle, quicker and in the working desk's colour when a desk is working somewhere). */
export function paintHome(x: G, mode: HomeMode, col: string, o: PaintOpts): void {
  const t = o.reduced ? 0 : o.t;
  const k = mode === "work" ? 2.4 : 1;
  x.direction = "rtl";
  chrome(x, mode === "work" ? col : "#4D6BDB");
  for (let i = 0; i < 7; i++) {
    const h = 24 + 52 * (0.5 + 0.5 * Math.sin(t * 1.3 * k + i * 1.7 + 0.9));
    x.fillStyle = i % 2 ? "#7CF3FF" : "#6C7BF5";
    x.fillRect(18 + i * 32, H - 12 - h, 20, h);
  }
  x.strokeStyle = "#FFD35A";
  x.lineWidth = 3;
  x.beginPath();
  for (let i = 0; i <= 24; i++) {
    const px = 10 + i * 10;
    const py = 48 - 18 * Math.sin(t * 0.9 * k + i * 0.5);
    if (i) x.lineTo(px, py);
    else x.moveTo(px, py);
  }
  x.stroke();
}

function tile(x: G, cx: number, label: string, n: number, color: string, o: PaintOpts): void {
  x.fillStyle = "rgba(255,255,255,.07)";
  rr(x, cx - 50, 30, 100, 82, 10);
  x.fill();
  x.textAlign = "center";
  x.fillStyle = color;
  x.font = `800 52px ${o.font}`;
  x.fillText(String(n), cx, 84);
  x.fillStyle = "#8FA3D9";
  x.font = `800 19px ${o.font}`;
  x.fillText(label, cx, 105);
}

/** The office TV: two calm tiles of real counts (desks working now, outages now) and one line on how it is. */
export function paintTv(x: G, s: OfficeSummary, o: PaintOpts): void {
  x.direction = "rtl";
  chrome(x, "#4D6BDB");
  tile(x, W - 72, "شغّالين هلق", s.working, s.working ? "#7CFFD4" : "#8FA3D9", o);
  tile(x, 72, "انقطاع", s.outages, s.outages ? "#FF5A5F" : "#8FA3D9", o);
  x.textAlign = "center";
  x.fillStyle = s.outages ? "#FF8A8E" : "#7CFFD4";
  x.font = `800 19px ${o.font}`;
  x.fillText(s.outages ? "في وصلة مقطوعة" : "كله ماشي", W / 2, 135);
}

/** Paints the canvas for a mode (the room's idle/work/out/fix). */
export function paintMode(x: G, mode: ScreenMode, col: string, o: PaintOpts): void {
  if (mode === "out") paintOutage(x, o);
  else if (mode === "fix") paintFix(x, o);
  else paintRoom(x, mode, col, o);
}
