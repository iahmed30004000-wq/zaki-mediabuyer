/**
 * LANE W2-gltf-characters — loads each model file ONCE per host (the world context), shared by every desk that wears it. Geometry and textures belong to the cache; a rig clones its skeleton and materials, and gives the cache back when it is disposed
 * (the last one out frees the GPU buffers).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { WorldContext } from "../../types";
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

function cacheOf(ctx: WorldContext): Map<string, Promise<LoadedModel | null>> {
  let c = caches.get(ctx);
  if (!c) caches.set(ctx, (c = new Map()));
  return c;
}

/** The model, loaded once. `null` when the file is missing or broken. The caller must `release` it when its rig goes. */
export function acquireModel(ctx: WorldContext, name: string): Promise<LoadedModel | null> {
  const cache = cacheOf(ctx);
  const url = modelUrl(ctx.assets.models, name);
  const stamp = failedAt.get(url);
  if (stamp && Date.now() - stamp < RETRY_AFTER && !cache.has(name)) return Promise.resolve(null);
  let p = cache.get(name);
  if (!p) {
    p = new GLTFLoader()
      .loadAsync(url)
      .then((g): LoadedModel => {
        const b = new THREE.Box3().setFromObject(g.scene);
        return { name, scene: g.scene, animations: g.animations, h: b.max.y - b.min.y || 1, users: 0 };
      })
      .catch(() => {
        failedAt.set(url, Date.now());
        cache.delete(name);
        return null;
      });
    cache.set(name, p);
  }
  return p.then((m) => {
    if (m) m.users++;
    return m;
  });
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
