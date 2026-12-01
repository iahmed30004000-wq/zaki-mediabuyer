/**
 * T2a — rebuilds `public/world/models/*.glb` from the artist's files in `docs/lego/world-pack/assets/models`.
 *
 *   npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer   (in a scratch folder, never added to package.json)
 *   GLTF_TOOLS=<that folder> node scripts/world-models-optimize.mjs [<source-folder> [<out-folder>]]
 *
 * What it does, per model (the same pictures: `scripts/world-models-diff.ts` draws the old and the new folder side by side and counts the pixels that differ — 0.000 % for the people, ≤ 0.08 % for the robot):
 *   · keeps only the clips the world can play (`CLIP_NAMES` in characters/gltf/look.ts): people Idle · Walk · Defeat · PickUp, the robot Idle · Walking · Sitting · Yes · No; SitDown · StandUp · Victory (people) and Dance · Standing · ThumbsUp · Wave (robot) are never played
 *   · dedup + prune (duplicate accessors and anything nothing points at)
 *   · quantize: positions 14 bit, normals 10 bit (KHR_mesh_quantization), joints and weights as they are
 *   · vertex reorder for size, then meshopt compression (EXT_meshopt_compression, the level `high`)
 * Material names, bone names and clip names are not touched (tests/world-models.test.ts). The models have NO textures (flat material colours the world recolours), so there is nothing to shrink in pictures.
 * Nothing here is part of the app: it is the recipe, written down so the files can be rebuilt (a lossier setting: see docs/lego/parity/T2/NOTES.md for what was tried and what it cost).
 */
import { createRequire } from "node:module";
import { mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const tools = path.resolve(process.env.GLTF_TOOLS ?? process.cwd());
const req = createRequire(path.join(tools, "package.json"));
const load = (name) => import(pathToFileURL(req.resolve(name)).href);
const { NodeIO } = await load("@gltf-transform/core");
const { ALL_EXTENSIONS } = await load("@gltf-transform/extensions");
const { dedup, prune, quantize, meshopt, reorder } = await load("@gltf-transform/functions");
const { MeshoptDecoder, MeshoptEncoder } = await load("meshoptimizer");
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);

const here = path.resolve(import.meta.dirname, "..");
const SRC = path.resolve(process.argv[2] ?? path.join(here, "docs/lego/world-pack/assets/models"));
const OUT = path.resolve(process.argv[3] ?? path.join(here, "public/world/models"));
mkdirSync(OUT, { recursive: true });

const KEEP = {
  person: ["Idle", "Walk", "Defeat", "PickUp"],
  bot: ["Idle", "Walking", "Sitting", "Yes", "No"],
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
let before = 0;
let after = 0;
for (const f of readdirSync(SRC).filter((x) => x.endsWith(".glb")).sort()) {
  const doc = await io.read(path.join(SRC, f));
  const keep = KEEP[f.startsWith("Robot") ? "bot" : "person"];
  for (const a of doc.getRoot().listAnimations()) if (!keep.includes(a.getName())) a.dispose();
  await doc.transform(
    dedup(),
    prune(),
    quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeWeight: 8, quantizeGeneric: 12 }),
    reorder({ encoder: MeshoptEncoder, target: "size" }),
    meshopt({ encoder: MeshoptEncoder, level: "high" }),
  );
  await io.write(path.join(OUT, f), doc);
  const b = statSync(path.join(SRC, f)).size;
  const a = statSync(path.join(OUT, f)).size;
  before += b;
  after += a;
  console.log(`${f.padEnd(22)} ${String(b).padStart(8)} → ${String(a).padStart(8)} bytes`);
}
console.log(`total ${before} → ${after} bytes`);
