/**
 * LANE W1-scene-env — the angled sign of a room, painted on a canvas: the room's colour around a white plate, the logo (or the icon on the colour) at the start and the name. In an outage the plate turns red and says «⚡ انقطعت الوصلة»; after a fix it turns green and
 * says «✓ رجعت الوصلة». One canvas and one texture per sign; a repaint only draws on it again. The rooms module calls `paintSign` when the mode changes, and `refreshSign` when the name, the logo or the icon changes.
 */
import { CanvasTexture, MeshBasicMaterial } from "three";
import { canvasTexture, fontFace, loadImage, rr, svgImage } from "../draw";
import type { RoomHandle, WorldContext } from "../types";
import { SIGN_PLATE, SIGN_TEXT, type SignMode } from "./sign-mode";

export type { SignMode };

interface SignState {
  canvas: HTMLCanvasElement;
  tex: CanvasTexture;
  name: string;
  icon: HTMLImageElement | null;
  logo: HTMLImageElement | null;
  mode: SignMode;
  /** a newer refresh has started: the older one drops its pictures */
  token: number;
}
const STATES = new WeakMap<RoomHandle, SignState>();

export const SIGN_W = 512;
export const SIGN_H = 150;

/** Draws the sign on a canvas (the same plate as `signTexture` of the helpers in `normal` mode). */
export function drawSign(c: CanvasRenderingContext2D, name: string, col: string, icon: HTMLImageElement | null, logo: HTMLImageElement | null, mode: SignMode): void {
  c.clearRect(0, 0, SIGN_W, SIGN_H);
  const alarm = mode !== "normal";
  const plate = alarm ? SIGN_PLATE[mode] : "#ffffff";
  rr(c, 4, 4, 504, 142, 30);
  c.fillStyle = plate;
  c.fill();
  c.lineWidth = 6;
  c.strokeStyle = alarm ? "#ffffff" : col;
  c.stroke();
  c.beginPath();
  c.arc(436, 75, 46, 0, 7);
  c.fillStyle = logo ? "#ffffff" : col;
  c.fill();
  if (logo) {
    c.save();
    c.clip();
    c.drawImage(logo, 394, 33, 84, 84);
    c.restore();
    c.lineWidth = 4;
    c.strokeStyle = col;
    c.stroke();
  } else if (icon) c.drawImage(icon, 404, 43, 64, 64);
  c.direction = "rtl";
  c.textAlign = "right";
  c.textBaseline = "middle";
  const fit = (txt: string, px: number, max: number): string => {
    c.font = `800 ${px}px ${fontFace()}`;
    let n = txt;
    while (c.measureText(n).width > max && n.length > 4) n = n.slice(0, -1);
    return n === txt ? n : `${n}…`;
  };
  if (!alarm) {
    c.fillStyle = "#171A2B";
    const n = fit(name, 50, 330);
    c.fillText(n, 372, 80);
    return;
  }
  c.fillStyle = "rgba(255,255,255,0.88)";
  c.fillText(fit(name, 32, 330), 372, 44);
  c.fillStyle = "#ffffff";
  c.fillText(fit(SIGN_TEXT[mode], 46, 330), 372, 100);
}

function repaint(room: RoomHandle, st: SignState): void {
  const c = st.canvas.getContext("2d");
  if (!c) return;
  drawSign(c, st.name, room.color, st.icon, st.logo, st.mode);
  st.tex.needsUpdate = true;
}

/** Puts a blank sign on the room's mesh (the name only, until `refreshSign` brings the pictures). Called once per room. */
export function initSign(room: RoomHandle, name: string): void {
  const canvas = document.createElement("canvas");
  canvas.width = SIGN_W;
  canvas.height = SIGN_H;
  const tex = canvasTexture(canvas);
  const st: SignState = { canvas, tex, name, icon: null, logo: null, mode: "normal", token: 0 };
  STATES.set(room, st);
  const m = room.sign.material as MeshBasicMaterial;
  m.map = tex;
  m.needsUpdate = true;
  room.sign.userData.repaint = () => repaint(room, st);
  repaint(room, st);
}

/** The mode the sign shows now (`normal` for a room that has no sign yet). */
export function signModeOf(room: RoomHandle): SignMode {
  return STATES.get(room)?.mode ?? "normal";
}

/** Shows the sign in a mode; draws only when the mode really changed. Returns whether it drew. */
export function paintSign(room: RoomHandle, _ctx: WorldContext, mode: SignMode): boolean {
  const st = STATES.get(room);
  if (!st || st.mode === mode) return false;
  st.mode = mode;
  repaint(room, st);
  return true;
}

/** The name, logo or icon changed: loads the pictures again and paints. `logoUrl` wins; the icon is drawn when there is no logo. */
export async function refreshSign(room: RoomHandle, ctx: WorldContext, name: string, icon: string, logoUrl: string | null): Promise<void> {
  const st = STATES.get(room);
  if (!st) return;
  const token = ++st.token;
  st.name = name;
  repaint(room, st);
  const [ic, lg] = await Promise.all([logoUrl ? Promise.resolve(null) : svgImage(ctx.opts.iconSvg(icon)), logoUrl ? loadImage(logoUrl) : Promise.resolve(null)]);
  if (st.token !== token) return;
  st.icon = ic;
  st.logo = lg;
  // a logo that cannot be loaded falls back to the icon
  if (logoUrl && !lg) st.icon = await svgImage(ctx.opts.iconSvg(icon));
  if (st.token !== token) return;
  repaint(room, st);
}

/** Paints the sign again as it is (the face of the site arrived late). */
export function repaintSign(room: RoomHandle): void {
  const st = STATES.get(room);
  if (st) repaint(room, st);
}

export function disposeSign(room: RoomHandle): void {
  const st = STATES.get(room);
  if (!st) return;
  st.token++;
  st.tex.dispose();
  STATES.delete(room);
}
