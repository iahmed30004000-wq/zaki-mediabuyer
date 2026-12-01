/**
 * LANE W2-gltf-characters — one 3D person or bot: the cloned skeleton of a Quaternius model (or RobotExpressive), recoloured by role and skin (`look.ts`), the woman's hood and Ahmad's beard on the head bone, and the clips with cross-fades driven by the pose the driver passes every frame.
 * Ported from the mockup's `w3Model`.
 */
import { AnimationAction, AnimationMixer, Bone, BoxGeometry, CylinderGeometry, DoubleSide, Group, LoopOnce, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Quaternion, SphereGeometry, Vector3 } from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { mat } from "../../draw";
import type { CharacterRig, Pose } from "../../types";
import { chooseClip, fadeFor, materialColor, ONE_SHOT, resolveClip, type CharLook, type ClipKey } from "./look";
import type { LoadedModel } from "./load";

const CLIPS: readonly ClipKey[] = ["idle", "walk", "work", "yes", "fail"];

/** The woman's hood and drape (the mockup's `hood` + `drape`) and Ahmad's beard, hung on the head bone at the head's size. */
function dress(root: Object3D, look: CharLook, height: number, own: Object3D[]): void {
  let head: Object3D | undefined;
  root.traverse((o) => {
    if ((o as Bone).isBone && o.name === "Head") head = o;
  });
  if (!head || (!look.hood && !look.beard)) return;
  const bone = head;
  root.updateMatrixWorld(true);
  const hs = new Vector3();
  bone.getWorldScale(hs);
  const hq = new Quaternion();
  bone.getWorldQuaternion(hq);
  hq.invert();
  const put = (mesh: Mesh, x: number, y: number, z: number, size: number) => {
    mesh.scale.multiplyScalar(size / hs.x);
    bone.add(mesh);
    mesh.position.copy(bone.worldToLocal(new Vector3(x, y, z)));
    mesh.quaternion.copy(hq);
    mesh.castShadow = true;
    own.push(mesh);
  };
  if (look.hood) {
    const hm = mat(look.hair, { roughness: 0.85, side: DoubleSide });
    const hood = new Mesh(new SphereGeometry(1, 32, 24, Math.PI / 2 + 0.85, Math.PI * 2 - 1.7, 0, Math.PI * 0.82), hm);
    put(hood, 0, height * 0.77, -0.01, height * 0.135);
    const drape = new Mesh(new CylinderGeometry(0.75, 1.15, 1, 32, 1, true), hm.clone());
    put(drape, 0, height * 0.6, -0.01, height * 0.1);
  }
  if (look.beard) {
    const beard = new Mesh(new SphereGeometry(1, 28, 18, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58), mat(look.hair, { roughness: 0.95 }));
    put(beard, 0, height * 0.72, 0.03, height * 0.115);
    beard.scale.z *= 0.9;
  }
}

export function buildRig(model: LoadedModel, look: CharLook, opts: { reducedMotion: boolean; seed: number; onDispose: () => void }): CharacterRig {
  const group = new Group();
  const root = cloneSkinned(model.scene);
  root.scale.setScalar(look.height / model.h);
  group.add(root);

  // every material is the rig's own copy (the cache's stay as the artist made them)
  const owned: Material[] = [];
  const own: Object3D[] = [];
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    const srcs = Array.isArray(m.material) ? m.material : [m.material];
    const list = srcs.map((src) => {
      const c = src.clone() as MeshStandardMaterial;
      const col = materialColor(look, src.name || "");
      if (col && c.color) c.color.set(col);
      c.roughness = 0.7;
      c.metalness = look.isBot ? 0.2 : 0;
      owned.push(c);
      return c;
    });
    m.material = Array.isArray(m.material) ? list : (list[0] as Material);
  });
  dress(root, look, look.height, own);

  // the tap area: an invisible box around him
  const hit = new Mesh(new BoxGeometry(0.9, look.height + 0.3, 0.9), new MeshBasicMaterial({ visible: false }));
  hit.position.y = (look.height + 0.3) / 2;
  group.add(hit);

  // the clips
  const mixer = new AnimationMixer(root);
  const names = model.animations.map((c) => c.name);
  const actions: Partial<Record<ClipKey, AnimationAction>> = {};
  for (const k of CLIPS) {
    const name = resolveClip(k, names, look.isBot);
    const clip = name ? model.animations.find((c) => c.name === name) : undefined;
    if (!clip) continue;
    const a = mixer.clipAction(clip);
    if (ONE_SHOT.has(k)) {
      a.setLoop(LoopOnce, 1);
      a.clampWhenFinished = true;
    }
    actions[k] = a;
  }
  let cur: ClipKey | null = null;
  const play = (key: ClipKey) => {
    const next = actions[key] ?? actions.idle;
    if (!next || cur === key) return;
    const prev = cur ? (actions[cur] ?? actions.idle) : undefined;
    const fade = fadeFor(cur, key);
    cur = key;
    if (prev === next) return;
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    prev?.fadeOut(fade);
  };
  play("idle");
  // each one starts at his own moment of the loop, so a row of them does not breathe in step
  mixer.update((opts.seed % 200) / 100);

  let disposed = false;
  return {
    object: group,
    height: look.height,
    hit,
    update(pose: Pose) {
      if (disposed) return;
      play(chooseClip({ phase: pose.phase, moving: pose.moving, atSystem: pose.desk.at !== null }, look.isBot, opts.reducedMotion));
      mixer.update(pose.dt);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      group.removeFromParent();
      for (const o of own) {
        o.removeFromParent();
        (o as Mesh).geometry?.dispose();
        const mt = (o as Mesh).material as Material | undefined;
        mt?.dispose();
      }
      for (const m of owned) m.dispose();
      hit.geometry.dispose();
      (hit.material as Material).dispose();
      opts.onDispose();
    },
  };
}
