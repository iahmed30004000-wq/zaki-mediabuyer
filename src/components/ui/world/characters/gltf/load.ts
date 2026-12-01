/**
 * LANE W2-gltf-characters — loads each model file ONCE per host (the world context): one fetch per distinct file, all of them in parallel (every desk that wears it asks at the same time and shares the same promise). A file that has not come in `LOAD_TIMEOUT_MS`
 * counts as failed (its desks keep their placeholder; it is asked for again later). Geometry and textures belong to the cache; a rig clones its skeleton and materials, and gives the cache back when it is disposed
 * (the last one out frees the GPU buffers).
 */
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { WorldContext } from "../../types";
import { LOAD_TIMEOUT_MS } from "../../loading";
import { breathe, timed } from "../../pace";
import { modelUrl } from "./look";

export interface LoadedModel {
  name: string;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  /** the height of the model as it was made (the rig scales it to the drawn height) */
  h: number;
  users: number;
}

const caches = new WeakMap<WorldContext, Map<string, Promise<LoadedModel | null>>>();
const failedAt = new Map<string, number>();
/** a file that failed is not asked for again for this long (ms), so a missing one does not hammer the server every snapshot */
const RETRY_AFTER = 30_000;

/** One loader for every model: the files are meshopt-compressed (public/world/models), the decoder is inline wasm (no extra request). */
let loader: GLTFLoader | null = null;
function gltfLoader(): GLTFLoader {
  if (!loader) {
    loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
  }
  return loader;
}

function cacheOf(ctx: WorldContext): Map<string, Promise<LoadedModel | null>> {
  let c = caches.get(ctx);
  if (!c) caches.set(ctx, (c = new Map()));
  return c;
}

/** The files are read one after the other, each after a quiet moment if the work so far asks for one (`pace.ts`): five files that arrive together are not parsed in one long task. */
let parsing: Promise<unknown> = Promise.resolve();
function parseInTurn(buf: ArrayBuffer): Promise<GLTF> {
  const run = parsing.then(() => breathe()).then(() => timed(() => gltfLoader().parseAsync(buf, "")));
  parsing = run.catch(() => undefined);
  return run;
}

/** Starts the file's download (once per host): the shared promise every desk that wears it waits on. */
function ensure(ctx: WorldContext, name: string): Promise<LoadedModel | null> | null {
  const cache = cacheOf(ctx);
  const url = modelUrl(ctx.assets.models, name);
  const stamp = failedAt.get(url);
  if (stamp && Date.now() - stamp < RETRY_AFTER && !cache.has(name)) return null;
  let p = cache.get(name);
  if (!p) {
    const fail = (): null => {
      failedAt.set(url, Date.now());
      if (cache.get(name) === mine) cache.delete(name);
      return null;
    };
    // asked for at LOW priority (T2b): the line is for the page first; the bytes are read here and handed to the loader
    const load = fetch(url, { priority: "low", credentials: "same-origin" })
      .then((r) => {
        if (!r.ok) throw new Error(`${url}: ${r.status}`);
        return r.arrayBuffer();
      })
      .then((buf) => parseInTurn(buf))
      .then((g): LoadedModel | null => {
        const b = new THREE.Box3().setFromObject(g.scene);
        return { name, scene: g.scene, animations: g.animations, h: b.max.y - b.min.y || 1, users: 0 };
      })
      .catch(fail);
    // a request that never answers must not keep a desk waiting for ever
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((res) => {
      timer = setTimeout(() => res(null), LOAD_TIMEOUT_MS);
    });
    const mine: Promise<LoadedModel | null> = Promise.race([load, late]).then((m) => {
      clearTimeout(timer);
      return m ?? fail();
    });
    p = mine;
    cache.set(name, p);
  }
  return p;
}

/** The model, loaded once. `null` when the file is missing or broken. The caller must `release` it when its rig goes. */
export function acquireModel(ctx: WorldContext, name: string): Promise<LoadedModel | null> {
  const p = ensure(ctx, name);
  if (!p) return Promise.resolve(null);
  return p.then((m) => {
    if (m) m.users++;
    return m;
  });
}

/**
 * How many model files are on the line at once while they are being warmed (T2b). Downloading costs the main thread nothing (the parse does, and that is done one file at a time, above); several files at once finish together at the speed of the line, one or two at a time
 * would add a main-thread round trip between every pair, which on a busy page is what the first one waits for. The first four go at once, in the owner-first order.
 */
export const WARM_PARALLEL = 4;
const warming = new WeakMap<WorldContext, { queue: string[]; active: number }>();

/**
 * Asks for the model files the people will need, in the order they are given, `WARM_PARALLEL` at a time (the next starts when one has come). Nothing is built; a desk that needs a file that has not started yet simply starts it itself (`acquireModel`).
 */
export function warmModels(ctx: WorldContext, names: readonly string[]): void {
  let st = warming.get(ctx);
  if (!st) warming.set(ctx, (st = { queue: [], active: 0 }));
  const state = st;
  for (const n of names) if (!state.queue.includes(n)) state.queue.push(n);
  const next = (): void => {
    while (state.active < WARM_PARALLEL) {
      const name = state.queue.shift();
      if (name === undefined) return;
      if (cacheOf(ctx).has(name)) continue;
      const p = ensure(ctx, name);
      if (!p) continue;
      state.active++;
      void p.finally(() => {
        state.active--;
        next();
      });
    }
  };
  next();
}

/** Gives the model back; the last user frees its geometry and textures and drops it from the cache. */
export function releaseModel(ctx: WorldContext, m: LoadedModel): void {
  m.users--;
  if (m.users > 0) return;
  cacheOf(ctx).delete(m.name);
  m.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const mt = mesh.material as THREE.Material | THREE.Material[] | undefined;
    for (const x of Array.isArray(mt) ? mt : mt ? [mt] : []) {
      for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.dispose();
      x.dispose();
    }
  });
}
