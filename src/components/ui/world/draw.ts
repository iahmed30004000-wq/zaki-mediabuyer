/**
 * LEGO · W1 — drawing helpers of the 3D world (the mockup's `w3Mat` · `w3Box` · `textSprite` · `signTex` · `skyTex`): small meshes, text on a canvas turned into a sprite, the sign of a room. three.js is colour-managed now, so a hex colour is
 * written as it is (the mockup's `convertSRGBToLinear` of r128 is not needed), and a canvas texture is tagged sRGB.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/** The face of the site for what is drawn on a canvas (Changa, from the page's own font variable). */
export function fontFace(): string {
  if (typeof document === "undefined") return "sans-serif";
  const v = getComputedStyle(document.documentElement).getPropertyValue("--font-changa").trim();
  return `${v ? `${v}, ` : ""}"Changa", "IBM Plex Sans Arabic", sans-serif`;
}

export function mat(color: string, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.04, ...o, color });
}
export const mix = (a: string, b: string, t: number): THREE.Color => new THREE.Color(a).lerp(new THREE.Color(b), t);
export const mixHex = (a: string, b: string, t: number): string => `#${mix(a, b, t).getHexString()}`;

export function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, cast = true): THREE.Mesh {
  const g = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  g.position.set(x, y, z);
  g.castShadow = cast;
  g.receiveShadow = true;
  return g;
}
export function cyl(rt: number, rb: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 20): THREE.Mesh {
  const g = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  g.position.set(x, y, z);
  g.castShadow = true;
  g.receiveShadow = true;
  return g;
}
export function sph(r: number, m: THREE.Material, x: number, y: number, z: number, ws = 24, hs = 18): THREE.Mesh {
  const g = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), m);
  g.position.set(x, y, z);
  g.castShadow = true;
  return g;
}
export function rbox(w: number, h: number, d: number, r: number, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const g = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01)), m);
  g.position.set(x, y, z);
  g.castShadow = true;
  g.receiveShadow = true;
  return g;
}

export function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const canvasTexture = (c: HTMLCanvasElement): THREE.CanvasTexture => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

export interface TextOpts {
  fs?: number;
  bg?: string;
  fg?: string;
  pad?: number;
  h?: number;
  icon?: HTMLImageElement | null;
}

/** A line of text on a pill, as a sprite that always faces the camera. */
export function textSprite(txt: string, o: TextOpts = {}): THREE.Sprite {
  const { fs = 44, bg = "#ffffff", fg = "#171A2B", pad = 22, h = 0.9, icon = null } = o;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  const font = `800 ${fs}px ${fontFace()}`;
  ctx.font = font;
  const tw = Math.ceil(ctx.measureText(txt).width) + pad * 2 + (icon ? fs + 10 : 0);
  c.width = tw;
  c.height = Math.round(fs * 1.7);
  ctx.font = font;
  ctx.direction = "rtl";
  rr(ctx, 2, 2, c.width - 4, c.height - 4, c.height / 2 - 2);
  ctx.fillStyle = bg;
  ctx.fill();
  if (icon) ctx.drawImage(icon, pad - 4, (c.height - fs) / 2, fs, fs);
  ctx.fillStyle = fg;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(txt, c.width - pad, c.height / 2 + 3);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTexture(c), depthTest: true, transparent: true }));
  s.scale.set((h * c.width) / c.height, h, 1);
  s.renderOrder = 5;
  return s;
}

/** An SVG string as an image (an icon drawn in a colour), or null when it cannot be made. */
export function svgImage(svg: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
/** A picture from an address of the site (a logo, an avatar), once. */
export function loadImage(url: string): Promise<HTMLImageElement | null> {
  const hit = imgCache.get(url);
  if (hit) return hit;
  const p = new Promise<HTMLImageElement | null>((res) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = url;
  });
  imgCache.set(url, p);
  return p;
}

/** The sign of a room: a white plate with the room's colour around it, the logo (or the icon on the colour) at the start, and the name. */
export function signTexture(name: string, col: string, icon: HTMLImageElement | null, logo: HTMLImageElement | null): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 150;
  const ctx = c.getContext("2d")!;
  rr(ctx, 4, 4, 504, 142, 30);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = col;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(436, 75, 46, 0, 7);
  ctx.fillStyle = logo ? "#ffffff" : col;
  ctx.fill();
  if (logo) {
    ctx.save();
    ctx.clip();
    ctx.drawImage(logo, 394, 33, 84, 84);
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.strokeStyle = col;
    ctx.stroke();
  } else if (icon) ctx.drawImage(icon, 404, 43, 64, 64);
  ctx.font = `800 50px ${fontFace()}`;
  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#171A2B";
  let n = name;
  while (ctx.measureText(n).width > 330 && n.length > 4) n = n.slice(0, -1);
  ctx.fillText(n === name ? n : `${n}…`, 372, 80);
  return canvasTexture(c);
}

/** The sky behind the world: a gradient, deep blue at night. */
export function skyTexture(dark: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 2;
  c.height = 256;
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, dark ? "#0E1338" : "#7FC4FF");
  g.addColorStop(1, dark ? "#2A2E5A" : "#E9F4FF");
  x.fillStyle = g;
  x.fillRect(0, 0, 2, 256);
  return canvasTexture(c);
}
