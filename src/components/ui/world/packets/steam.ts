/**
 * W3-packets-steam — the coffee's steam and the swaying trees (pure maths of time). Steam: a few wisps rising from `base`, each on its own phase, drifting a little sideways and fading in and out on the way up. Sway: a gentle rotation per object, phase by index.
 */
export const STEAM_N = 14;
/** how fast a wisp rises (cycles per second) and how high it gets (world units) */
export const STEAM_RATE = 0.45;
export const STEAM_RISE = 0.9;
/** the opacity of the strongest wisp */
export const STEAM_ALPHA = 0.4;

export interface Pt3 {
  x: number;
  y: number;
  z: number;
}

/** where in its life (0..1) wisp `i` of `n` is at time `t` */
export const steamPhase = (i: number, n: number, t: number): number => {
  const p = (i / n + t * STEAM_RATE) % 1;
  return p < 0 ? p + 1 : p;
};

/** the position of wisp `i` of `n` at time `t`, over `base` */
export function steamPosition(i: number, n: number, t: number, base: Pt3): Pt3 {
  const p = steamPhase(i, n, t);
  return { x: base.x + Math.sin(p * 9 + i) * 0.08 * p, y: base.y + p * STEAM_RISE, z: base.z + Math.cos(p * 7 + i) * 0.06 * p };
}

/** a wisp is born and dies invisible: opacity as a function of its life */
export const steamAlpha = (p: number, peak: number = STEAM_ALPHA): number => (p <= 0 || p >= 1 ? 0 : Math.sin(p * Math.PI) * peak);

/** writes the positions (xyz per wisp) and the white colours with their opacity (rgba per wisp) for time `t` */
export function fillSteam(pos: Float32Array, col: Float32Array, n: number, t: number, base: Pt3, peak: number = STEAM_ALPHA): void {
  for (let i = 0; i < n; i++) {
    const q = steamPosition(i, n, t, base);
    pos[i * 3] = q.x;
    pos[i * 3 + 1] = q.y;
    pos[i * 3 + 2] = q.z;
    col[i * 4] = col[i * 4 + 1] = col[i * 4 + 2] = 1;
    col[i * 4 + 3] = steamAlpha(steamPhase(i, n, t), peak);
  }
}

/** how far a tree leans (radians): about two degrees */
export const SWAY_Z = 0.035;
export const SWAY_X = 0.025;
/** the lean of tree `i` at time `t`, added to the rotation it was built with */
export const swayAngles = (i: number, t: number): { x: number; z: number } => ({ z: Math.sin(t * 1.1 + i) * SWAY_Z, x: Math.cos(t * 0.9 + i * 1.7) * SWAY_X });
