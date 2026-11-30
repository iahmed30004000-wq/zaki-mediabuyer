/**
 * WORLD · S3 — notes on the browser's timeline. Kept apart from the host so the shell can write its own without pulling three.js in.
 */
/** A note on the browser's timeline (`world:…`): where the first frame's time goes shows in devtools and in `scripts/world-poster-check.ts --marks`. It costs nothing and never throws. */
export function mark(name: string): void {
  try {
    performance.mark(name);
  } catch {
    // no timeline here (a test, a very old browser)
  }
}
