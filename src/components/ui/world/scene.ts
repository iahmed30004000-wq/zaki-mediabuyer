/**
 * LEGO · W1 — THE 3D WORLD (the mockup's `w3d`, ported): sky, ground, streets, trees and lamps; the office with its rug, TV, desks, sofa and coffee bar with steam; a room for every system with its angled sign. The camera pans by dragging, zooms by wheel or the
 * buttons (0.6 → 3, 1.75 to start) and lowers its pitch as it zooms in. Same lights (hemisphere + a sun with soft shadows), ACES tone mapping and sRGB output as the mockup — with the intensities of the mockup's r128 times π, which is how today's three.js
 * writes the same light. It draws nothing the site did not say: the characters and the lights of the rooms are added by the modules that follow this one (`characters.ts`, `fx.ts`) through `addTicker`.
 */
import * as THREE from "three";
import { MW, doorPt, mapLayout, sectionsFor, spotIn, wx, wz, U, systemColor, type MapLayout } from "@/core/world-map";
import { box, canvasTexture, cyl, loadImage, mat, mix, mixHex, rbox, rr, signTexture, skyTexture, sph, svgImage, textSprite, fontFace } from "./draw";
import { drawScreen, makeScreen, type Screen } from "./screens";

export interface WorldSystemIn {
  key: string;
  name: string;
  /** the room's colour; the site's brand colour for the starter systems */
  color?: string;
  /** the icon as an svg string in white (drawn on the sign) */
  iconSvg?: string | null;
  /** a logo the owner put on the room's sign */
  logoUrl?: string | null;
}

export interface WorldOptions {
  host: HTMLElement;
  systems: readonly WorldSystemIn[];
  dark: boolean;
  /** the owner has asked for less motion: nothing drifts */
  reducedMotion: boolean;
  onRoom?: (key: string) => void;
  onDesk?: (key: string) => void;
}

export type Ticker = (dt: number, t: number) => void;

export interface RoomRef {
  key: string;
  color: string;
  x: number;
  z: number;
  w: number;
  d: number;
  /** the group that holds the room's parts */
  group: THREE.Group;
  floorMat: THREE.MeshStandardMaterial;
  brandMat: THREE.MeshStandardMaterial;
  screen: Screen;
  screenMesh: THREE.Mesh;
  sign: THREE.Mesh;
}

export class WorldScene {
  readonly opts: WorldOptions;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cam = new THREE.PerspectiveCamera(34, 1, 0.5, 300);
  readonly layout: MapLayout;
  readonly rooms: Record<string, RoomRef> = {};
  readonly hits: THREE.Object3D[] = [];
  readonly tickers: Ticker[] = [];
  readonly sway: THREE.Object3D[] = [];
  homeScreen!: Screen;
  homeC = { x: 0, z: 0 };
  steam!: { p: THREE.Points; pos: Float32Array; N: number; x: number; y: number; z: number; ph: number[] };
  private sun!: THREE.DirectionalLight;
  private raf = 0;
  private last = 0;
  private t = 0;
  private scrT = 0;
  camX = 0;
  camZ = 0;
  zoom = 1.75;
  private visible = true;
  private tabShown = true;
  private io: IntersectionObserver | null = null;
  private ro: ResizeObserver | null = null;
  private disposed = false;
  private onVis = () => {
    this.tabShown = !document.hidden;
    if (this.tabShown && this.visible) this.start();
  };

  constructor(opts: WorldOptions) {
    this.opts = opts;
    this.layout = mapLayout(sectionsFor(opts.systems.map((s) => s.key)));
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    // a phone's screen is dense: two pixels per pixel is as sharp as it needs to be
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  /** Builds the world and starts drawing. */
  async build(): Promise<void> {
    const { dark, host } = this.opts;
    const L = this.layout;
    const scene = this.scene;
    scene.background = skyTexture(dark);
    scene.fog = new THREE.Fog(dark ? "#1E2350" : "#DCEBFF", 55, 110);
    // the intensities of the mockup (r128) × π: today's three.js writes physical light units
    scene.add(new THREE.HemisphereLight(dark ? "#B8C4FF" : "#FFFFFF", dark ? "#2A2440" : "#B9A792", (dark ? 0.7 : 0.62) * Math.PI));
    const sun = new THREE.DirectionalLight(dark ? "#C9D4FF" : "#FFF1DA", (dark ? 0.65 : 0.78) * Math.PI);
    sun.position.set(-18, 40, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -30;
    sc.right = 30;
    sc.top = 40;
    sc.bottom = -40;
    sc.near = 1;
    sc.far = 120;
    sun.shadow.bias = -0.0006;
    scene.add(sun, sun.target);
    this.sun = sun;

    const H = L.H * U;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, H + 60), mat(dark ? "#253048" : "#BFD9B4"));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, H / 2);
    ground.receiveShadow = true;
    scene.add(ground);
    const street = mat(dark ? "#3A4064" : "#E4E1DA");
    for (const k of Object.keys(L.rooms)) {
      const r = L.rooms[k]!;
      scene.add(box(r.w * U + 1.4, 0.04, 3 * 0.7, street, wx(r.x + r.w / 2), 0.02, wz(r.cy), false));
    }
    this.camZ = wz(L.home.y + L.home.h / 2) + 2;

    this.buildHome();
    for (const s of this.opts.systems) await this.buildRoom(s);
    for (let zz = wz(L.home.y + L.home.h) + 1.5; zz < H; zz += 7) {
      this.tree(-MW * U / 2 - 1.2, zz, 1.1);
      this.tree(MW * U / 2 + 1.2, zz + 3, 1);
      this.lamp(-MW * U / 2 + 0.2, zz + 3.5);
      this.lamp(MW * U / 2 - 0.2, zz);
    }
    for (const lb of L.labels) {
      const sp = textSprite(lb.title, { fs: 46, bg: dark ? "#2A2F48" : "#171A2B", fg: "#fff", h: 1.2 });
      sp.position.set(wx(MW - 12) - 2.4, 0.9, wz(lb.y + 12));
      scene.add(sp);
    }
    if (this.disposed) return;
    host.appendChild(this.renderer.domElement);
    this.resize();
    this.input(this.renderer.domElement);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.io = new IntersectionObserver((e) => {
      this.visible = !!e[0]?.isIntersecting;
      if (this.visible && this.tabShown) this.start();
    });
    this.io.observe(host);
    document.addEventListener("visibilitychange", this.onVis);
    this.start();
  }

  private start(): void {
    if (this.raf || this.disposed) return;
    this.last = 0;
    this.raf = requestAnimationFrame((ts) => this.loop(ts));
  }

  addTicker(fn: Ticker): void {
    this.tickers.push(fn);
  }

  // ───────────────────────────── the office ─────────────────────────────

  private plant(g: THREE.Group, x: number, z: number, s = 1): void {
    g.add(rbox(0.5 * s, 0.5 * s, 0.5 * s, 0.08, mat("#E9E2D6"), x, 0.55 * s, z));
    const lf = mat("#3FAF6E", { roughness: 0.8 });
    const lf2 = mat("#2E9358", { roughness: 0.8 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.22 * s, 10, 8), i % 2 ? lf : lf2);
      m.scale.set(1, 1.7, 0.55);
      m.position.set(x + Math.cos(a) * 0.16 * s, (0.95 + (i % 3) * 0.12) * s, z + Math.sin(a) * 0.16 * s);
      m.rotation.set(Math.sin(a) * 0.5, a, Math.cos(a) * 0.5);
      m.castShadow = true;
      g.add(m);
    }
  }

  /** A desk with its monitor; returns the monitor's screen mesh. */
  private desk(g: THREE.Group, x: number, z: number, col: string, rotY = 0): THREE.Mesh {
    const d = new THREE.Group();
    d.position.set(x, 0, z);
    d.rotation.y = rotY;
    d.add(rbox(1.9, 0.1, 0.9, 0.04, mat("#F4F1EA"), 0, 1.02, 0));
    [[-0.85, -0.35], [0.85, -0.35], [-0.85, 0.35], [0.85, 0.35]].forEach(([a, b]) => d.add(cyl(0.035, 0.035, 0.72, mat("#9AA4B6"), a!, 0.64, b!, 8)));
    d.add(rbox(1.1, 0.66, 0.06, 0.03, mat("#23273A"), 0, 1.55, -0.28));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.56), new THREE.MeshBasicMaterial({ color: col }));
    scr.position.set(0, 1.55, -0.245);
    d.add(scr);
    d.add(cyl(0.04, 0.04, 0.2, mat("#23273A"), 0, 1.15, -0.28, 8));
    d.add(rbox(0.5, 0.02, 0.18, 0.01, mat("#D9DDE8"), 0, 1.08, 0.1));
    d.add(cyl(0.07, 0.06, 0.14, mat("#ffffff"), 0.65, 1.14, 0.15, 12));
    const ch = mat("#3B4262");
    d.add(rbox(0.62, 0.1, 0.6, 0.05, ch, 0, 0.62, 0.75));
    d.add(rbox(0.62, 0.7, 0.1, 0.05, ch, 0, 1.02, 1.02));
    d.add(cyl(0.04, 0.04, 0.5, mat("#9AA4B6"), 0, 0.34, 0.75, 8));
    g.add(d);
    return scr;
  }

  private buildHome(): void {
    const r = this.layout.home;
    const scene = this.scene;
    this.homeScreen = makeScreen("#4D6BDB", true);
    const g = new THREE.Group();
    const x = wx(r.x + r.w / 2);
    const z = wz(r.y + r.h / 2);
    const w = r.w * U;
    const d = r.h * U;
    g.add(rbox(w, 0.36, d, 0.2, mat("#E9DCC8"), x, 0.18, z));
    for (let i = 0; i < Math.floor(w / 1.4); i++) g.add(box(0.03, 0.01, d - 0.4, mat("#D8C6AC"), x - w / 2 + 0.7 + i * 1.4, 0.37, z, false));
    const wall = mat("#FFFFFF");
    g.add(rbox(w, 2.4, 0.24, 0.1, wall, x, 1.5, z - d / 2 + 0.12));
    // the rug
    g.add(rbox(w * 0.62, 0.02, d * 0.5, 0.6, mat("#CFC3F7", { roughness: 0.95 }), x, 0.375, z + 0.6));
    g.add(rbox(w * 0.56, 0.022, d * 0.42, 0.5, mat("#B6A6F2", { roughness: 0.95 }), x, 0.378, z + 0.6));
    // the wall TV
    const tvx = x - w / 2 + 3 + (2 * (w - 6)) / 4;
    g.add(rbox(3.4, 1.9, 0.12, 0.05, mat("#1B1F33"), tvx, 1.55, z - d / 2 + 0.3));
    const tv = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.72), new THREE.MeshBasicMaterial({ map: this.homeScreen.tex }));
    tv.position.set(tvx, 1.55, z - d / 2 + 0.37);
    g.add(tv);
    // floor lamps
    [[x - w / 2 + 1.2, z + d / 2 - 3], [x + w / 2 - 1.2, z + d / 2 - 3.6]].forEach(([lx, lz]) => {
      g.add(cyl(0.04, 0.05, 1.9, mat("#2A2F48"), lx!, 1.3, lz!, 8));
      g.add(cyl(0.22, 0.3, 0.36, new THREE.MeshStandardMaterial({ color: "#FFF1C2", emissive: "#FFD978", emissiveIntensity: 0.8, side: THREE.DoubleSide }), lx!, 2.3, lz!, 16));
    });
    // windows
    for (let i = 0; i < 5; i++) {
      if (i === 2) continue;
      const px = x - w / 2 + 3 + (i * (w - 6)) / 4;
      g.add(rbox(3, 1.4, 0.06, 0.04, new THREE.MeshStandardMaterial({ color: "#A9D6FF", emissive: "#7FB8F0", emissiveIntensity: 0.35, roughness: 0.1 }), px, 1.6, z - d / 2 + 0.27));
    }
    this.homeC = { x, z };
    // three desks with screens
    for (let i = 0; i < 3; i++) {
      const s = this.desk(g, x - w / 2 + 4 + i * 4.6, z - d / 2 + 2.2, "#4D6BDB");
      s.material = new THREE.MeshBasicMaterial({ map: this.homeScreen.tex });
    }
    this.makeSteam(x - w / 2 + 1.6, 1.9, z + d / 2 - 1.2);
    // the sofa and the coffee table
    const sofa = mat("#6C7BF5");
    g.add(rbox(3.6, 0.5, 1.1, 0.2, sofa, x + w / 2 - 3.4, 0.62, z + d / 2 - 1.5));
    g.add(rbox(3.6, 0.8, 0.3, 0.14, sofa, x + w / 2 - 3.4, 1, z + d / 2 - 1));
    g.add(rbox(0.3, 0.7, 1.1, 0.12, sofa, x + w / 2 - 5.1, 0.85, z + d / 2 - 1.5));
    g.add(rbox(0.3, 0.7, 1.1, 0.12, sofa, x + w / 2 - 1.7, 0.85, z + d / 2 - 1.5));
    g.add(rbox(1.6, 0.36, 0.9, 0.12, mat("#C79A6A"), x + w / 2 - 3.4, 0.55, z + d / 2 - 3.1));
    // the coffee bar
    g.add(rbox(2.6, 1.1, 0.8, 0.1, mat("#2F3550"), x - w / 2 + 2.2, 0.9, z + d / 2 - 1.2));
    g.add(cyl(0.18, 0.18, 0.4, mat("#D9584F"), x - w / 2 + 1.6, 1.65, z + d / 2 - 1.2, 16));
    this.plant(g, x - w / 2 + 0.8, z - d / 2 + 0.9, 1.4);
    this.plant(g, x + w / 2 - 0.8, z - d / 2 + 0.9, 1.4);
    this.plant(g, x + w / 2 - 0.9, z + d / 2 - 0.9, 1.1);
    // the sign
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.3), new THREE.MeshBasicMaterial({ transparent: true }));
    sign.position.set(x, 3.1, z - d / 2 + 0.3);
    g.add(sign);
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 140;
    const ctx = c.getContext("2d")!;
    rr(ctx, 4, 4, 632, 132, 36);
    ctx.fillStyle = "#171A2B";
    ctx.fill();
    ctx.font = `800 72px ${fontFace()}`;
    ctx.fillStyle = "#7CF3FF";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    ctx.fillText("ذكي · المكتب", 320, 78);
    (sign.material as THREE.MeshBasicMaterial).map = canvasTexture(c);
    (sign.material as THREE.MeshBasicMaterial).needsUpdate = true;
    scene.add(g);
  }

  private makeSteam(x: number, y: number, z: number): void {
    const N = 14;
    const pos = new Float32Array(N * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(geo, new THREE.PointsMaterial({ color: "#ffffff", size: 0.16, transparent: true, opacity: 0.55, depthWrite: false }));
    p.frustumCulled = false;
    this.scene.add(p);
    this.steam = { p, pos, N, x, y, z, ph: Array.from({ length: N }, (_, i) => i / N) };
  }

  // ───────────────────────────── a room for every system ─────────────────────────────

  private async buildRoom(s: WorldSystemIn): Promise<void> {
    const r = this.layout.rooms[s.key];
    if (!r) return;
    const col = s.color ?? systemColor(s.key);
    const g = new THREE.Group();
    const x = wx(r.x + r.w / 2);
    const z = wz(r.y + r.h / 2);
    const w = r.w * U;
    const d = r.h * U;
    g.add(rbox(w, 0.36, d, 0.18, mat(mixHex(col, "#ffffff", 0.72)), x, 0.18, z));
    const floorMat = mat(mixHex(col, "#ffffff", 0.35));
    g.add(rbox(w - 0.9, 0.04, d - 1.2, 0.4, floorMat, x, 0.38, z + 0.1));
    const wall = mat("#FFFFFF");
    g.add(rbox(w, 1.7, 0.2, 0.08, wall, x, 1.2, z - d / 2 + 0.1));
    g.add(rbox(0.2, 1.7, d * 0.62, 0.08, wall, x - w / 2 + 0.1, 1.2, z - d / 2 + d * 0.31));
    g.add(rbox(0.2, 1.7, d * 0.62, 0.08, wall, x + w / 2 - 0.1, 1.2, z - d / 2 + d * 0.31));
    const brandMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.15, roughness: 0.3 });
    g.add(rbox(w * 0.42, 0.9, 0.04, 0.02, brandMat, x - 0.1, 1.35, z - d / 2 + 0.22));
    const screen = makeScreen(col);
    const screenMesh = this.desk(g, x + w / 2 - 1.6, z - d / 2 + 1.15, col);
    screenMesh.material = new THREE.MeshBasicMaterial({ map: screen.tex });
    drawScreen(screen, "idle", 0);
    this.plant(g, x - w / 2 + 0.6, z - d / 2 + 0.6, 1);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.17), new THREE.MeshBasicMaterial({ transparent: true }));
    sign.position.set(x - 0.2, 2.55, z - d / 2 + 0.25);
    sign.rotation.x = -0.45;
    g.add(sign);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(w, 2, d), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(x, 1, z);
    hit.userData = { room: s.key };
    g.add(hit);
    this.hits.push(hit);
    this.scene.add(g);
    this.rooms[s.key] = { key: s.key, color: col, x, z, w, d, group: g, floorMat, brandMat, screen, screenMesh, sign };
    void this.paintSign(s, sign, col);
  }

  /** (Re)paints a room's sign: its name and its logo (or its icon). */
  async paintSign(s: WorldSystemIn, sign: THREE.Mesh, col: string): Promise<void> {
    const [icon, logo] = await Promise.all([s.iconSvg ? svgImage(s.iconSvg) : Promise.resolve(null), s.logoUrl ? loadImage(s.logoUrl) : Promise.resolve(null)]);
    if (this.disposed) return;
    const m = sign.material as THREE.MeshBasicMaterial;
    m.map?.dispose();
    m.map = signTexture(s.name, col, icon, logo);
    m.needsUpdate = true;
  }

  private tree(x: number, z: number, s: number): void {
    this.scene.add(cyl(0.12 * s, 0.16 * s, 0.9 * s, mat("#8B5E3C"), x, 0.45 * s, z, 8));
    const lf = mat("#4CB874", { roughness: 0.85 });
    const tg = new THREE.Group();
    tg.position.set(x, 0.9 * s, z);
    [[0, 1.3, 0, 0.7], [0.25, 1.1, 0.15, 0.5], [-0.25, 1.15, -0.1, 0.5]].forEach(([a, b, c, r]) => tg.add(sph(r! * s, lf, a! * s, b! * s - 0.9 * s, c! * s, 14, 10)));
    this.scene.add(tg);
    this.sway.push(tg);
  }

  private lamp(x: number, z: number): void {
    this.scene.add(cyl(0.05, 0.07, 2.2, mat("#3B4262"), x, 1.1, z, 8));
    this.scene.add(sph(0.2, new THREE.MeshStandardMaterial({ color: "#FFF1C2", emissive: "#FFE08A", emissiveIntensity: 0.9 }), x, 2.3, z, 12, 10));
  }

  // ───────────────────────────── the camera ─────────────────────────────

  resize(): void {
    const host = this.opts.host;
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  zoomBy(f: number): void {
    this.zoom = Math.max(0.6, Math.min(3, this.zoom * f));
  }

  goHome(): void {
    this.camX = 0;
    this.camZ = wz(this.layout.home.y + this.layout.home.h / 2) + 2;
    this.zoom = 1.75;
  }

  /** Looks at a room (a tap on the list, a new outage). */
  lookAt(key: string): void {
    const r = this.rooms[key];
    if (!r) return;
    this.camX = Math.max(-14, Math.min(14, r.x));
    this.camZ = Math.max(4, Math.min(this.layout.H * U, r.z));
  }

  private input(el: HTMLCanvasElement): void {
    let down: { x: number; y: number; cx: number; cz: number } | null = null;
    let moved = 0;
    el.style.touchAction = "none";
    el.addEventListener("pointerdown", (e) => {
      down = { x: e.clientX, y: e.clientY, cx: this.camX, cz: this.camZ };
      moved = 0;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - down.x;
      const dy = e.clientY - down.y;
      moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
      const k = 0.06 / this.zoom;
      this.camX = Math.max(-14, Math.min(14, down.cx - dx * k));
      this.camZ = Math.max(4, Math.min(this.layout.H * U, down.cz - dy * k));
    });
    el.addEventListener("pointerup", (e) => {
      const was = down;
      down = null;
      if (!was || moved > 8) return;
      const r = el.getBoundingClientRect();
      const m = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const rc = new THREE.Raycaster();
      rc.setFromCamera(m, this.cam);
      const hit = rc.intersectObjects(this.hits, false)[0];
      if (!hit) return;
      const u = hit.object.userData as { k?: string; room?: string };
      if (u.k) this.opts.onDesk?.(u.k);
      else if (u.room) this.opts.onRoom?.(u.room);
    });
    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.zoomBy(e.deltaY < 0 ? 1.1 : 0.9);
      },
      { passive: false },
    );
  }

  // ───────────────────────────── the loop ─────────────────────────────

  private loop(ts: number): void {
    this.raf = 0;
    if (this.disposed || !this.visible || !this.tabShown) return;
    this.raf = requestAnimationFrame((n) => this.loop(n));
    const dt = this.last ? Math.min(0.1, (ts - this.last) / 1000) : 0;
    this.last = ts;
    this.t += dt;
    this.scrT += dt;
    const redraw = this.scrT > 0.16;
    if (redraw) this.scrT = 0;
    const reduce = this.opts.reducedMotion;
    // the office's screens and the coffee's steam
    if (redraw) drawScreen(this.homeScreen, "idle", reduce ? 0 : this.t);
    const S = this.steam;
    if (S && !reduce) {
      for (let i = 0; i < S.N; i++) {
        S.ph[i] = (S.ph[i]! + dt * 0.45) % 1;
        const p = S.ph[i]!;
        S.pos[i * 3] = S.x + Math.sin(p * 9 + i) * 0.08 * p;
        S.pos[i * 3 + 1] = S.y + p * 0.9;
        S.pos[i * 3 + 2] = S.z + Math.cos(p * 7 + i) * 0.06 * p;
      }
      S.p.geometry.attributes.position!.needsUpdate = true;
    }
    if (!reduce) this.sway.forEach((o, i) => {
      o.rotation.z = Math.sin(this.t * 1.1 + i) * 0.035;
      o.rotation.x = Math.cos(this.t * 0.9 + i * 1.7) * 0.025;
    });
    for (const fn of this.tickers) fn(dt, this.t);
    // the camera: lower pitch the closer it is; a slow drift (unless the owner asked for calm)
    const dist = 36 / this.zoom;
    const dr = reduce ? 0 : Math.sin(this.t * 0.12) * 1.2;
    this.cam.position.set(this.camX + dr, dist * Math.max(0.46, 0.86 - 0.16 * (this.zoom - 1)), this.camZ + dist * 0.86);
    this.cam.lookAt(this.camX + dr * 0.5, 0, this.camZ - 1);
    this.sun.position.set(this.camX - 18, 40, this.camZ + 20);
    this.sun.target.position.set(this.camX, 0, this.camZ);
    this.renderer.render(this.scene, this.cam);
  }

  get time(): number {
    return this.t;
  }

  destroy(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    document.removeEventListener("visibilitychange", this.onVis);
    this.io?.disconnect();
    this.ro?.disconnect();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mt = m.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((x) => {
        (x as THREE.MeshBasicMaterial).map?.dispose?.();
        x.dispose();
      });
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

export { doorPt, spotIn, mix };
