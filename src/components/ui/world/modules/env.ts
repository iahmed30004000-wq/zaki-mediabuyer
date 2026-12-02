/**
 * LANE W1-scene-env — the environment: the renderer set up as the mockup (ACES tone mapping, sRGB output, soft shadows; pixel ratio is the perf lane's), the hemisphere light and the sun (intensities × π), the sky, the ground, the streets under every row of rooms,
 * the trees (their leaf groups go in `ctx.sway`) and the lamps, and the label of each section. Reads `ctx.layout`, `ctx.opts.dark`. Draws with the shared helpers of `../draw`.
 */
import { ACESFilmicToneMapping, DirectionalLight, Fog, HemisphereLight, Mesh, PCFSoftShadowMap, PlaneGeometry, SRGBColorSpace, Texture } from "three";
import { U } from "@/core/world-map";
import { box, mat, skyTexture, textSprite } from "../draw";
import { lamp, tree } from "../env/parts";
import { labelPlacements, lampPlacements, streetSlab, treePlacements } from "../env/place";
import type { WorldModule } from "../types";

export const envModule: WorldModule = {
  id: "env",
  attach(ctx) {
    const { renderer } = ctx;
    // the renderer, as the mockup: three.js is colour-managed now, so the output is sRGB
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
  },
  init(ctx) {
    const { scene, layout: L } = ctx;
    const dark = ctx.opts.dark;

    scene.background = skyTexture(dark);
    scene.fog = new Fog(dark ? "#1E2350" : "#DCEBFF", 55, 110);

    // the lights of the mockup (r128) × π: today's three.js writes physical light units
    const sky = new HemisphereLight(dark ? "#B8C4FF" : "#FFFFFF", dark ? "#2A2440" : "#B9A792", (dark ? 0.7 : 0.62) * Math.PI);
    sky.name = "sky";
    const sun = new DirectionalLight(dark ? "#C9D4FF" : "#FFF1DA", (dark ? 0.65 : 0.78) * Math.PI);
    sun.name = "sun";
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
    scene.add(sky, sun, sun.target);

    // the ground and the street under the door of every room
    const H = L.H * U;
    const ground = new Mesh(new PlaneGeometry(80, H + 60), mat(dark ? "#253048" : "#BFD9B4"));
    ground.name = "ground";
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, H / 2);
    ground.receiveShadow = true;
    scene.add(ground);
    const street = mat(dark ? "#3A4064" : "#E4E1DA");
    for (const k of Object.keys(L.rooms)) {
      const s = streetSlab(L, k);
      if (s) scene.add(box(s.w, 0.04, s.d, street, s.x, 0.02, s.z, false));
    }

    for (const t of treePlacements(L)) {
      const { trunk, leaves } = tree(t.x, t.z, t.s);
      scene.add(trunk, leaves);
      ctx.sway.push(leaves);
    }
    for (const l of lampPlacements(L)) scene.add(...lamp(l.x, l.z));

    // the label of each section of the street
    for (const lb of labelPlacements(L)) {
      const sp = textSprite(lb.title, { fs: 46, bg: dark ? "#2A2F48" : "#171A2B", fg: "#fff", h: 1.2 });
      sp.position.set(lb.x, 0.9, lb.z);
      scene.add(sp);
    }
  },
  dispose(ctx) {
    (ctx.scene.background as Texture | null)?.dispose?.();
  },
};
