/**
 * WORLD · Phase 0 — THE ORDER OF THE CHARACTER FACTORIES: a desk with a picture is a billboard that walks; every other desk is a 3D model (a person, or the robot for a bot). Owned by Phase 0 only.
 */
import { billboardFactory } from "./billboard";
import { gltfFactory } from "./gltf";
import type { CharacterFactory } from "../types";

export const FACTORIES: readonly CharacterFactory[] = [billboardFactory, gltfFactory];
