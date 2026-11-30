/**
 * LANE W1-camera-input — the camera's pure maths: zoom limits (0.6…3, default 1.75), the pitch that lowers as you zoom in (same formula as the mockup), clamping a pan to the map (pure, tested).
 * STUB from Phase 0. Owned paths: this file, `modules/camera.ts`, `camera-controls.tsx`, `tests/world-camera.test.ts`.
 */
export const ZOOM_MIN = 0.6;
export const ZOOM_MAX = 3;
export const ZOOM_DEFAULT = 1.75;

export const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
