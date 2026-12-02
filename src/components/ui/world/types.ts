/**
 * WORLD · Phase 0 — THE CONTRACTS OF THE 3D WORLD (docs/lego/world-pack/LANES.md). A lane never imports another lane's file: it implements one of these interfaces in its own file and reads/writes the shared `WorldContext`. The host (`host.ts`) builds the context,
 * runs every module's `init` once in the order of `modules/index.ts`, then every module's `update` each frame, and walks the characters (`characters/driver.ts`). Owned by Phase 0 only: change a line here and every lane's PR is affected.
 */
import type { Group, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import type { MapLayout } from "@/core/world-map";
import type { Phase, Walker } from "@/core/world-walk";
import type { WorldDeskView, WorldSnapshot } from "@/core/world";

/** A screen slot: a plane with a basic material the screens module paints (a room's desk, a standing workstation, the office TV). */
export interface ScreenSlot {
  mesh: Mesh;
  /** `desk` the room's own monitor · `station` one of the three standing workstations · `tv` the office TV · `home` an office desk's monitor */
  kind: "desk" | "station" | "tv" | "home";
}

/** The parts of a room the props lane builds and the power / outage visuals drive. All in world coordinates. */
export interface RoomProps {
  /** the server rack's LEDs, in order (twelve) */
  leds: MeshStandardMaterial[];
  /** the desk lamp's bulb */
  bulb: MeshStandardMaterial | null;
  /** the power panel's LED */
  panelLed: MeshStandardMaterial | null;
  /** the power panel (where the cable ends) */
  panel: Vector3 | null;
  /** the pole outside the room's back wall (where the cable starts and the overhead lines are tied) */
  pole: Vector3 | null;
}

/** A room of the world (one system). Created by `modules/rooms.ts` (shell, floor, walls, sign, the room's own desk); the other modules add to it. */
export interface RoomHandle {
  key: string;
  color: string;
  /** the centre and size of the room in world units */
  x: number;
  z: number;
  w: number;
  d: number;
  group: Group;
  /** the floor's inner panel (its emissive is the floor light: work colour, outage red) */
  floorMat: MeshStandardMaterial;
  /** the glowing brand panel on the back wall */
  brandMat: MeshStandardMaterial;
  /** the angled sign; `paintSign` repaints it (name, logo or icon) */
  sign: Mesh;
  screens: ScreenSlot[];
  props: RoomProps;
}

export interface HomeHandle {
  group: Group;
  x: number;
  z: number;
  w: number;
  d: number;
  screens: ScreenSlot[];
}

/** What a character rig is told every frame. */
export interface Pose {
  phase: Phase;
  /** moved this frame (walking) */
  moving: boolean;
  /** seconds since the world started */
  t: number;
  dt: number;
  /** a bubble over his head: working (the piece's icon), waiting, or the door is shut */
  bubble: { kind: "work" | "wait" | "bad"; icon: string | null; text: string } | null;
  desk: WorldDeskView;
}

/** One character in the world: a 3D model of a person or a bot, or a picture that walks. */
export interface CharacterRig {
  /** the group the host puts in the scene and moves/turns (its origin is on the floor) */
  object: Object3D;
  /** drawn height in world units (the name tag and the bubble sit above it) */
  height: number;
  /** the rig draws its own name tag and bubble (the picture characters); else the driver puts them on */
  labelled?: boolean;
  update(pose: Pose): void;
  /** the hit area for taps (userData.k is the desk key) */
  hit: Object3D;
  dispose(): void;
}

export interface CharacterFactory {
  id: string;
  /** does this factory draw this desk? (the first factory that accepts builds it) */
  accepts(desk: WorldDeskView): boolean;
  build(desk: WorldDeskView, ctx: WorldContext): Promise<CharacterRig | null>;
}

export interface CharHandle {
  key: string;
  rig: CharacterRig;
  walker: Walker;
  /** false while the rig is only the placeholder standing in for a character that is still coming */
  ready: boolean;
}

/** The camera as the camera module drives it. */
export interface CameraControls {
  zoomBy(f: number): void;
  goHome(): void;
  /** look at a room (a tap on a list, a new outage) */
  lookAt(roomKey: string): void;
}

export interface WorldOptions {
  host: HTMLElement;
  dark: boolean;
  /** the owner asked for less motion: nothing drifts, nothing loops without a reason */
  reducedMotion: boolean;
  onRoom?: (key: string) => void;
  onDesk?: (key: string) => void;
  /** the icon of a lucide name as a white svg string (the world draws it on a canvas) */
  iconSvg: (name: string) => string;
}

export interface WorldContext {
  opts: WorldOptions;
  /** the canvas the world draws on: it exists from the start, the renderer (T3a: it may arrive later than the rest of the engine) is made on it */
  canvas: HTMLCanvasElement;
  /** only from `WorldModule.attach` on (and in `update`): a module's `init` builds the scene and never touches it */
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  layout: MapLayout;
  /** the latest snapshot of the site (replaced by `host.setState`; read it every frame, never keep a copy) */
  state: WorldSnapshot;
  rooms: Record<string, RoomHandle>;
  home: HomeHandle | null;
  chars: Record<string, CharHandle>;
  /** named points other modules need: `steam` (the coffee bar) … */
  anchors: Record<string, Vector3>;
  /** objects a tap can hit (`userData.room` or `userData.k`) */
  hits: Object3D[];
  /** the trees' leaf groups: the packets/steam module sways them */
  sway: Object3D[];
  /** set by the camera module */
  controls: CameraControls | null;
  /** seconds since the world started */
  time: number;
  /** a module asks the host to stop or start drawing (hidden tab, off-screen) */
  setPaused(paused: boolean): void;
  paused: boolean;
  /** the models and pictures the assets lane lists */
  assets: { models: Record<string, string>; chars: Record<string, string> };
}

export interface WorldModule {
  id: string;
  /** builds the module's part of the scene. The renderer may not be here yet (T3a): `ctx.renderer` throws until `attach` */
  init?(ctx: WorldContext): void | Promise<void>;
  /** the renderer is here (called once, in the modules' order, after every first-frame `init`): set it up and start what needs it */
  attach?(ctx: WorldContext): void;
  update?(ctx: WorldContext, dt: number, t: number): void;
  dispose?(ctx: WorldContext): void;
}
