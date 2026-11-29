/** A short vibration where the phone supports it (a piece snaps in, a step is done). Never throws, never asks for anything. */
export function buzz(ms = 12): void {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(ms);
  } catch {
    /* a browser that refuses a vibration is not an error */
  }
}
