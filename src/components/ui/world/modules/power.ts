/**
 * LANE W3-power-pulses — the electricity and the look of an outage or a fix: the cable from the pole to the panel with moving pulses (fast and in the desk's colour while somebody works there, slow and yellow in the calm), the overhead lines between the poles of a row,
 * the floor light. An outage (`roomPhase` = `outage`) turns the floor red and flickering, the cable red, stops the pulses and throws sparks at the panel; a fix shows the green ring on the floor and
 * a green cable for `WORLD_FIX_SHOW_S`, then calm. The sign (`⚡ انقطعت الوصلة` / `✓ رجعت الوصلة`) is W1's, not drawn here. Everything is driven by `ctx.state` through `roomPhase`; changes of phase are eased; reduced motion = no sparks, no flicker, snapped colours.
 * The rack LEDs, the lamp, the panel LED are the props lane's (`room-props.ts` drives them from `roomPhase`); this module never touches them. The pole and the panel are the props lane's (`room.props.pole` / `panel`, read every frame, because they are filled after this module's init): until they exist there is no cable. The numbers are in `../power/model.ts` (pure, tested).
 */
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, DoubleSide, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, Points, PointsMaterial, QuadraticBezierCurve3, RingGeometry, SphereGeometry, TubeGeometry, Vector3 } from "three";
import { roomPhase, type RoomPhase, type RoomState } from "@/core/world-state";
import type { WorldSnapshot } from "@/core/world";
import { mat } from "../draw";
import {
  CALM,
  PULSE_IDLE,
  advancePulse,
  approachHex,
  cablePoints,
  easeMix,
  FIX_GREEN,
  lookOf,
  newSparkPool,
  overheadSpans,
  polesSig,
  pulseOpacity,
  pulseU,
  ringAt,
  stepSparks,
  toneGlow,
  TONE_RATE,
  type Mix,
  type SparkPool,
  type Vec3,
} from "../power/model";
import type { RoomHandle, WorldContext, WorldModule } from "../types";

const PULSES = 3;
const WIRE = "#2A2F48";

interface Cable {
  sig: string;
  curve: CatmullRomCurve3;
  tube: Mesh;
  pulses: Mesh[];
}
interface RoomPower {
  mix: Mix;
  tone: string;
  base: number;
  phase: RoomPhase;
  fixSince: number;
  cable: Cable | null;
  wire: MeshStandardMaterial;
  ring: Mesh;
  sparks: Points;
  pool: SparkPool;
}
interface Lines {
  sig: string;
  meshes: Mesh[];
}

const v3 = (p: Vec3): Vector3 => new Vector3(p.x, p.y, p.z);

/** One world's power state (kept per context, so two worlds on a page never share a cable). */
interface PowerState {
  rooms: Record<string, RoomPower>;
  lines: Lines;
  wireMat: MeshStandardMaterial | null;
  phases: { state: WorldSnapshot | null; by: Record<string, RoomState> };
}
const states = new WeakMap<WorldContext, PowerState>();
const stateOf = (ctx: WorldContext): PowerState => {
  let s = states.get(ctx);
  if (!s) states.set(ctx, (s = { rooms: {}, lines: { sig: "", meshes: [] }, wireMat: null, phases: { state: null, by: {} } }));
  return s;
};

function roomPower(ctx: WorldContext, r: RoomHandle): RoomPower {
  const { rooms } = stateOf(ctx);
  const hit = rooms[r.key];
  if (hit) return hit;
  const wire = mat(WIRE, { emissive: "#000000", roughness: 0.6 });
  const ring = new Mesh(new RingGeometry(0.86, 1, 56), new MeshBasicMaterial({ color: FIX_GREEN, transparent: true, opacity: 0, side: DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(r.x, 0.44, r.z);
  ring.visible = false;
  r.group.add(ring);
  const pool = newSparkPool();
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(pool.pos, 3));
  const sparks = new Points(geo, new PointsMaterial({ color: "#FF9F1A", size: 0.17, transparent: true, depthWrite: false }));
  sparks.frustumCulled = false;
  sparks.visible = false;
  ctx.scene.add(sparks);
  const made: RoomPower = { mix: { ...CALM }, tone: r.color, base: 0, phase: "idle", fixSince: 0, cable: null, wire, ring, sparks, pool };
  rooms[r.key] = made;
  return made;
}

function dropCable(r: RoomHandle, rp: RoomPower): void {
  if (!rp.cable) return;
  r.group.remove(rp.cable.tube);
  rp.cable.tube.geometry.dispose();
  for (const p of rp.cable.pulses) {
    r.group.remove(p);
    p.geometry.dispose();
    (p.material as Material).dispose();
  }
  rp.cable = null;
}

/** The cable exists when the props lane has given the pole and the panel; rebuilt if either moves. */
function ensureCable(r: RoomHandle, rp: RoomPower): void {
  const { pole, panel } = r.props;
  if (!pole || !panel) {
    dropCable(r, rp);
    return;
  }
  const sig = [pole.x, pole.y, pole.z, panel.x, panel.y, panel.z, r.z, r.d].map((n) => n.toFixed(3)).join(",");
  if (rp.cable?.sig === sig) return;
  dropCable(r, rp);
  const curve = new CatmullRomCurve3(cablePoints(pole, panel, r.z - r.d / 2).map(v3));
  const tube = new Mesh(new TubeGeometry(curve, 40, 0.028, 6, false), rp.wire);
  tube.castShadow = true;
  r.group.add(tube);
  const pulses: Mesh[] = [];
  for (let i = 0; i < PULSES; i++) {
    const m = new Mesh(new SphereGeometry(0.07, 10, 8), new MeshBasicMaterial({ color: PULSE_IDLE, transparent: true }));
    r.group.add(m);
    pulses.push(m);
  }
  rp.cable = { sig, curve, tube, pulses };
}

function dropLines(ctx: WorldContext): void {
  const s = stateOf(ctx);
  for (const m of s.lines.meshes) {
    ctx.scene.remove(m);
    m.geometry.dispose();
  }
  s.lines = { sig: s.lines.sig, meshes: [] };
}
/** The overhead lines between the poles of a row; rebuilt when a pole appears or moves. */
function ensureLines(ctx: WorldContext): void {
  const s = stateOf(ctx);
  const poles: Vec3[] = [];
  for (const r of Object.values(ctx.rooms)) if (r.props.pole) poles.push(r.props.pole);
  const sig = polesSig(poles);
  if (sig === s.lines.sig) return;
  dropLines(ctx);
  s.wireMat ??= mat(WIRE);
  for (const sp of overheadSpans(poles)) {
    const m = new Mesh(new TubeGeometry(new QuadraticBezierCurve3(v3(sp.a), v3(sp.mid), v3(sp.b)), 20, 0.02, 5, false), s.wireMat);
    ctx.scene.add(m);
    s.lines.meshes.push(m);
  }
  s.lines.sig = sig;
}

function phasesOf(ctx: WorldContext): Record<string, RoomState> {
  const s = stateOf(ctx);
  if (s.phases.state === ctx.state) return s.phases.by;
  const by: Record<string, RoomState> = {};
  for (const k of Object.keys(ctx.rooms)) by[k] = roomPhase(ctx.state, k);
  s.phases = { state: ctx.state, by };
  return by;
}

export const powerModule: WorldModule = {
  id: "power",
  init(ctx) {
    states.delete(ctx);
    for (const r of Object.values(ctx.rooms)) roomPower(ctx, r);
  },
  update(ctx, dt, t) {
    const reduced = ctx.opts.reducedMotion;
    const by = phasesOf(ctx);
    ensureLines(ctx);
    for (const r of Object.values(ctx.rooms)) {
      const rp = roomPower(ctx, r);
      const st = by[r.key] ?? roomPhase(ctx.state, r.key);
      if (st.phase === "fix" && rp.phase !== "fix") rp.fixSince = t;
      rp.phase = st.phase;
      // the colour the floor and the cable take: the first worker's tone; kept (and eased from) while the phase changes
      if (st.phase === "working") {
        const desk = ctx.state.desks.find((d) => d.key === st.workers[0]);
        rp.tone = approachHex(rp.tone, toneGlow(desk?.tone) ?? r.color, dt, reduced ? Infinity : TONE_RATE);
      }
      rp.mix = easeMix(rp.mix, st.phase, dt, reduced);
      const look = lookOf(rp.mix, rp.tone, t, reduced);

      r.floorMat.emissive.set(look.tint);
      r.floorMat.emissiveIntensity = look.floorI;

      ensureCable(r, rp);
      rp.wire.emissive.set(look.tint);
      rp.wire.emissiveIntensity = look.cableI;
      if (rp.cable) {
        rp.base = advancePulse(rp.base, dt, reduced ? 0 : look.pulseSpeed);
        rp.cable.pulses.forEach((m, i) => {
          const u = pulseU(rp.base, i, PULSES);
          const o = pulseOpacity(look.pulseOpacity, u);
          m.visible = o > 0.02;
          if (!m.visible) return;
          m.position.copy(rp.cable!.curve.getPointAt(u));
          const mm = m.material as MeshBasicMaterial;
          mm.color.set(look.pulseColor);
          mm.opacity = o;
        });
      }

      // the green ring of a fix
      const ring = ringAt(t - rp.fixSince, Math.max(r.w, r.d), reduced);
      const ringMat = rp.ring.material as MeshBasicMaterial;
      ringMat.opacity = ring.opacity * look.ring;
      rp.ring.visible = ringMat.opacity > 0.01;
      rp.ring.scale.setScalar(ring.scale);

      // sparks at the panel
      rp.sparks.visible = look.sparks;
      if (look.sparks) {
        const at = r.props.panel ?? { x: r.x, y: 1.6, z: r.z - r.d / 2 + 0.35 };
        stepSparks(rp.pool, at, dt, Math.random);
        (rp.sparks.geometry.attributes.position as BufferAttribute).needsUpdate = true;
        (rp.sparks.material as PointsMaterial).opacity = look.out;
      }
    }
  },
  dispose(ctx) {
    const s = stateOf(ctx);
    dropLines(ctx);
    s.wireMat?.dispose();
    for (const [k, rp] of Object.entries(s.rooms)) {
      const r = ctx.rooms[k];
      if (r) {
        dropCable(r, rp);
        r.group.remove(rp.ring);
      }
      rp.ring.geometry.dispose();
      (rp.ring.material as Material).dispose();
      ctx.scene.remove(rp.sparks);
      rp.sparks.geometry.dispose();
      (rp.sparks.material as Material).dispose();
      rp.wire.dispose();
    }
    states.delete(ctx);
  },
};
