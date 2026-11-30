/**
 * WORLD · Phase 0 — THE ORDER OF THE MODULES (init runs in this order; update runs in this order every frame). Owned by Phase 0 only: a lane never edits this file.
 */
import type { WorldModule } from "../types";
import { cameraModule } from "./camera";
import { envModule } from "./env";
import { homeModule } from "./home";
import { outageLookModule } from "./outage-look";
import { packetsSteamModule } from "./packets-steam";
import { perfModule } from "./perf";
import { powerModule } from "./power";
import { roomPropsModule } from "./room-props";
import { roomsModule } from "./rooms";
import { screensModule } from "./screens";

export const MODULES: readonly WorldModule[] = [envModule, roomsModule, homeModule, roomPropsModule, screensModule, powerModule, cameraModule, packetsSteamModule, outageLookModule, perfModule];
