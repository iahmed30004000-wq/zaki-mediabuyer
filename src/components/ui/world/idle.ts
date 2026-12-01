/**
 * WORLD · T2b — «a quiet moment». What the map does after its first frame (the people, their name tags, the rooms of the street) is done in small turns, each one starting when the browser has nothing better to do: the page stays able to answer a touch and the frames keep coming.
 * `requestIdleCallback` where there is one (with a time limit, so a busy page still moves on), else the next animation frame and then a timer. No three.js here.
 */
export function idleTurn(limitMs = 250): Promise<void> {
  return new Promise((resolve) => {
    const w = typeof window === "undefined" ? undefined : window;
    if (w && typeof w.requestIdleCallback === "function") {
      w.requestIdleCallback(() => resolve(), { timeout: limitMs });
      return;
    }
    if (w && typeof w.requestAnimationFrame === "function") {
      w.requestAnimationFrame(() => setTimeout(resolve, 0));
      return;
    }
    setTimeout(resolve, 0);
  });
}
