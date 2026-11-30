/**
 * LANE W3-screens-canvas — the canvas screens (`w3Screen` / `scrDraw`): every `ScreenSlot` of every room and of the office gets a canvas texture on a basic material. Per room (one texture for the room's monitor and its standing workstations): `out` (red, flashing,
 * «انقطع الاتصال») while the snapshot lists an outage on the system, `fix` (green tick, «رجع شغّال») just after a fix, `work` (fast scroll in the working desk's colour) while a desk works there, else `idle` (slow scroll) — `roomPhase` says which, nothing re-derives it.
 * The office desks' monitors are bars and a line (idle / working); the office TV is a calm summary of the real counts. Repainted at ≈12 fps, only while the world is drawing, the tab is open and a slot of the texture is on screen (under reduced motion: once per change).
 * Slots are read every frame (other lanes add them after `init`). The textures and the materials made here are disposed with the world.
 */
import * as THREE from "three";
import { canvasTexture, fontFace } from "../draw";
import { SCREEN_H, SCREEN_W, frameClock, homeColor, homeMode, mustPaint, officeSummary, roomScreen } from "../screens/logic";
import { paintHome, paintMode, paintTv, type PaintOpts } from "../screens/paint";
import type { ScreenSlot, WorldContext, WorldModule } from "../types";

interface Face {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  /** the slots wearing this texture */
  meshes: Set<THREE.Mesh>;
  /** what was painted last (a repaint under reduced motion waits for this to change) */
  last?: string;
  /** painted at least once */
  fresh: boolean;
}
interface Bound {
  face: Face;
  /** the material was ours (made here) and not another lane's */
  own: boolean;
  mat: THREE.MeshBasicMaterial;
}

const faces = new Map<string, Face>();
const bound = new Map<THREE.Mesh, Bound>();
let acc = 0;
const frustum = new THREE.Frustum();
const pv = new THREE.Matrix4();

function faceOf(id: string): Face {
  let f = faces.get(id);
  if (!f) {
    const canvas = document.createElement("canvas");
    canvas.width = SCREEN_W;
    canvas.height = SCREEN_H;
    f = { canvas, g: canvas.getContext("2d")!, tex: canvasTexture(canvas), meshes: new Set(), fresh: false };
    faces.set(id, f);
  }
  return f;
}

/** Puts the face's texture on the slot's mesh (a basic material: the slot's own when it is one, else one made here). */
function bind(slot: ScreenSlot, f: Face): void {
  const mesh = slot.mesh;
  const have = bound.get(mesh);
  if (have?.face === f) return;
  if (have) unbind(mesh);
  const cur = mesh.material;
  const isBasic = !Array.isArray(cur) && (cur as THREE.MeshBasicMaterial).isMeshBasicMaterial;
  const mat = isBasic ? (cur as THREE.MeshBasicMaterial) : new THREE.MeshBasicMaterial();
  if (!isBasic) mesh.material = mat;
  mat.map = f.tex;
  mat.color.set("#ffffff");
  mat.needsUpdate = true;
  f.meshes.add(mesh);
  f.fresh = false;
  bound.set(mesh, { face: f, own: !isBasic, mat });
}

function unbind(mesh: THREE.Mesh): void {
  const b = bound.get(mesh);
  if (!b) return;
  b.face.meshes.delete(mesh);
  if (b.mat.map === b.face.tex) b.mat.map = null;
  if (b.own) b.mat.dispose();
  bound.delete(mesh);
}

/** The id of the face a slot wears: the TV and the office desks have their own, a room's monitors share the room's. */
function faceId(slot: ScreenSlot, owner: string): string {
  if (slot.kind === "tv") return "tv";
  if (owner === "home") return "home";
  return `room:${owner}`;
}

/** Binds every slot the other lanes have put in the world so far (cheap: a few dozen meshes; called every frame so a late one is not missed). */
function sync(ctx: WorldContext): void {
  for (const r of Object.values(ctx.rooms)) for (const s of r.screens) bind(s, faceOf(faceId(s, r.key)));
  if (ctx.home) for (const s of ctx.home.screens) bind(s, faceOf(faceId(s, "home")));
}

const onScreen = (f: Face, ctx: WorldContext): boolean => {
  for (const m of f.meshes) if (frustum.intersectsObject(m)) return true;
  return false;
};

export const screensModule: WorldModule = {
  id: "screens",

  init(ctx) {
    acc = 0;
    sync(ctx);
  },

  update(ctx, dt, t) {
    if (typeof document === "undefined") return;
    sync(ctx);
    const reduced = ctx.opts.reducedMotion;
    const clock = frameClock(acc, dt, !ctx.paused && !document.hidden);
    acc = clock.acc;
    const painting = [...faces.values()].some((f) => !f.fresh) || clock.due;
    if (!painting) return;
    ctx.camera.updateMatrixWorld();
    pv.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv);
    const o: PaintOpts = { t, font: fontFace(), reduced };
    const world = ctx.state;
    for (const [id, f] of faces) {
      if (!f.meshes.size) continue;
      let key: string;
      let draw: () => void;
      if (id === "tv") {
        const s = officeSummary(world);
        key = `tv|${s.working}|${s.outages}`;
        draw = () => paintTv(f.g, s, o);
      } else if (id === "home") {
        const mode = homeMode(world);
        const col = homeColor(world);
        key = `home|${mode}|${col}`;
        draw = () => paintHome(f.g, mode, col, o);
      } else {
        const rk = id.slice(5);
        const room = ctx.rooms[rk];
        if (!room) continue;
        const sc = roomScreen(world, rk, room.color);
        key = `${sc.mode}|${sc.color}`;
        draw = () => paintMode(f.g, sc.mode, sc.color, o);
      }
      // a texture nobody sees (off-screen) waits; one that was never painted is painted at once
      if (f.fresh && !onScreen(f, ctx)) continue;
      if (!mustPaint(reduced, clock.due, key, f.fresh ? f.last : undefined)) continue;
      draw();
      f.last = key;
      f.fresh = true;
      f.tex.needsUpdate = true;
    }
  },

  dispose() {
    for (const m of [...bound.keys()]) unbind(m);
    for (const f of faces.values()) f.tex.dispose();
    faces.clear();
    acc = 0;
  },
};
