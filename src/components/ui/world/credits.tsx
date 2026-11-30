/**
 * LANE W6-perf-fallback — the credits line under the world, word for word.
 */
export const WORLD_CREDITS_TEXT = "رسومات الناس: Humaaans، Pablo Stanley · شخصيات 3D: Quaternius وRobotExpressive (CC0)";

export function WorldCredits() {
  // the Latin names are isolated so the mixed line keeps its order on a right-to-left page (the text is the same word for word)
  return (
    <p dir="rtl" className="text-sm text-fg-muted">
      رسومات الناس: <bdi>Humaaans</bdi>، <bdi>Pablo Stanley</bdi> · شخصيات <bdi>3D</bdi>: <bdi>Quaternius</bdi> و<bdi>RobotExpressive (CC0)</bdi>
    </p>
  );
}
