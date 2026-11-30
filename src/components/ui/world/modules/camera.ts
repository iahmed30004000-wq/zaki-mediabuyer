/**
 * LANE W1-camera-input — the camera and the hands: drag to pan, the wheel to zoom from 0.6 to 3 (1.75 to start), the pitch lowers as you zoom in (`dist = 36/zoom`, height `dist × max(.46, .86 − .16 × (zoom − 1))`), a slow drift unless `ctx.opts.reducedMotion`, taps that
 * raycast `ctx.hits` (`userData.k` → `opts.onDesk`, `userData.room` → `opts.onRoom`), and `ctx.controls` (zoomBy / goHome / lookAt). Also the sun follows the camera (`ctx.scene` has a DirectionalLight named «sun»).
 * STUB from Phase 0. Owned paths: this file and `../camera-controls.tsx`.
 */
import type { WorldModule } from "../types";

export const cameraModule: WorldModule = { id: "camera" };
