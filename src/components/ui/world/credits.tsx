/**
 * LANE W6-perf-fallback — the credits line under the world, word for word.
 */
export const WORLD_CREDITS_TEXT = "رسومات الناس: Humaaans، Pablo Stanley · شخصيات 3D: Quaternius وRobotExpressive (CC0)";

export function WorldCredits() {
  return <p className="text-sm text-fg-muted">{WORLD_CREDITS_TEXT}</p>;
}
