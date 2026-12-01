/**
 * LANE W1-camera-input — the camera and the hands: drag to pan, the wheel / a pinch to zoom from 0.6 to 3 (1.75 to start), the pitch lowers as you zoom in (`dist = 36/zoom`, height `dist × max(.46, .86 − .16 × (zoom − 1))`), a slow drift unless
 * `ctx.opts.reducedMotion`, taps that raycast `ctx.hits` (`userData.k` → `opts.onDesk`, `userData.room` → `opts.onRoom`), and `ctx.controls` (zoomBy / goHome / lookAt, which fly with easing). The sun follows the camera («sun» in the scene).
 * The camera never moves by itself: not on a new outage either (only `lookAt`, when someone calls it). All the maths is in `@/core/world-camera` (tested); this file only wires it to the pointer and to three.js.
 */
import { DirectionalLight, Object3D, Raycaster, Vector2 } from "three";
import {
  cameraPose,
  clampZoom,
  easeView,
  homeView,
  isTap,
  panByDrag,
  pinchZoom,
  roomView,
  sunPose,
  wheelFactor,
  type CamView,
} from "@/core/world-camera";
import { wx, wz } from "@/core/world-map";
import type { WorldContext, WorldModule } from "../types";

interface Live {
  /** one frame: ease towards the target, put the camera and the sun */
  step: (dt: number, t: number) => void;
  off: () => void;
}
/** one camera per world (the host builds one context per world) */
const lives = new WeakMap<WorldContext, Live>();

/** A hit object's room or desk: its own `userData`, else the nearest parent's. */
function tagOf(o: Object3D | null): { room?: string; k?: string } | null {
  for (let n: Object3D | null = o; n; n = n.parent) {
    const u = n.userData as { room?: unknown; k?: unknown };
    if (typeof u.k === "string") return { k: u.k };
    if (typeof u.room === "string") return { room: u.room };
  }
  return null;
}

function start(ctx: WorldContext): Live {
  const { layout, camera, renderer } = ctx;
  const el = renderer.domElement;
  const host = ctx.opts.host;
  const reduced = ctx.opts.reducedMotion;
  const home = homeView(layout);
  const cur: CamView = { ...home };
  const target: CamView = { ...home };
  let sun: DirectionalLight | null = null;

  const pts = new Map<number, { x: number; y: number }>();
  /** a single-finger drag: where it started and the view then */
  let down: { id: number; x: number; y: number; vx: number; vz: number } | null = null;
  let moved = 0;
  let pinched = false;
  let pinch: { dist: number; zoom: number } | null = null;

  const spread = (): number => {
    const [a, b] = [...pts.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const jump = (v: Partial<CamView>) => {
    Object.assign(cur, v);
    Object.assign(target, v);
  };
  const rebase = () => {
    // one finger left after a pinch (or a new one arrived): the drag goes on from where it is now, nothing jumps
    const [[id, p]] = [...pts.entries()] as [[number, { x: number; y: number }]];
    down = { id, x: p.x, y: p.y, vx: cur.x, vz: cur.z };
  };

  const onDown = (e: PointerEvent) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer that is already gone */
    }
    if (pts.size === 1) {
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: cur.x, vz: cur.z };
      moved = 0;
      pinched = false;
      Object.assign(target, cur); // whatever was flying stops where it is
    } else if (pts.size === 2) {
      pinched = true;
      down = null;
      pinch = { dist: spread(), zoom: cur.zoom };
    }
  };
  const onMove = (e: PointerEvent) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pts.size >= 2 && pinch) {
      jump({ zoom: pinchZoom(pinch.zoom, pinch.dist, spread()) });
      return;
    }
    if (!down || down.id !== e.pointerId) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
    jump(panByDrag(layout, { x: down.vx, z: down.vz }, dx, dy, cur.zoom));
  };
  const onUp = (e: PointerEvent) => {
    const had = pts.delete(e.pointerId);
    try {
      el.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    if (!had) return;
    if (pts.size === 1) {
      pinch = null;
      rebase();
      return;
    }
    const was = down;
    down = null;
    pinch = null;
    if (!was || was.id !== e.pointerId || e.type === "pointercancel" || !isTap(moved, pinched)) return;
    tap(e);
  };
  const tap = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const ndc = new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const rc = new Raycaster();
    rc.setFromCamera(ndc, camera);
    const hit = rc.intersectObjects(ctx.hits, true)[0];
    const tag = hit ? tagOf(hit.object) : null;
    if (!tag) return;
    if (tag.k) ctx.opts.onDesk?.(tag.k);
    else if (tag.room) ctx.opts.onRoom?.(tag.room);
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    target.zoom = clampZoom(target.zoom * wheelFactor(e.deltaY));
  };

  const prevHost = host.style.touchAction;
  const prevEl = el.style.touchAction;
  host.style.touchAction = "none";
  el.style.touchAction = "none";
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
  el.addEventListener("pointercancel", onUp);
  el.addEventListener("wheel", onWheel, { passive: false });

  ctx.controls = {
    zoomBy: (f) => {
      target.zoom = clampZoom(target.zoom * (Number.isFinite(f) && f > 0 ? f : 1));
    },
    goHome: () => Object.assign(target, homeView(layout)),
    lookAt: (key) => {
      const r = ctx.rooms[key];
      const rect = key === "home" ? layout.home : layout.rooms[key];
      const at = r ? { x: r.x, z: r.z } : rect ? { x: wx(rect.x + rect.w / 2), z: wz(rect.y + rect.h / 2) } : null;
      if (at) Object.assign(target, roomView(layout, at, target.zoom));
    },
  };

  return {
    step: (dt, t) => {
      Object.assign(cur, easeView(cur, target, dt, reduced));
      const pose = cameraPose(cur, t, reduced);
      camera.position.set(...pose.position);
      camera.lookAt(...pose.target);
      // the sun is looked up lazily (the env module owns it)
      sun ??= (ctx.scene.getObjectByName("sun") as DirectionalLight | undefined) ?? null;
      if (sun) {
        const s = sunPose(cur);
        sun.position.set(...s.position);
        sun.target.position.set(...s.target);
        sun.target.updateMatrixWorld();
      }
    },
    off: () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", onWheel);
      host.style.touchAction = prevHost;
      el.style.touchAction = prevEl;
      ctx.controls = null;
    },
  };
}

export const cameraModule: WorldModule = {
  id: "camera",
  init(ctx) {
    lives.get(ctx)?.off();
    const l = start(ctx);
    lives.set(ctx, l);
    l.step(0, 0); // the first frame is already in place: nothing flies in from nowhere
  },
  update(ctx, dt, t) {
    lives.get(ctx)?.step(dt, t);
  },
  dispose(ctx) {
    lives.get(ctx)?.off();
    lives.delete(ctx);
  },
};
