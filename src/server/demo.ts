/**
 * THE DEMO GATE (LEGO PARITY P5 · D115). Sample numbers, sample decisions, sample rules and the «وضع تجريبي» line may render ONLY when
 *   (a) the server is not a production one (`NODE_ENV !== "production"`) and `MOCK_MODE=1` — that is how the team looks at the screens
 *       (`MOCK_MODE=1 AUTH_REQUIRED=0 npm run dev`), or
 *   (b) the owner switched «وضع التجربة» on in the site settings (the setting `demo.enabled`, default OFF).
 * On a production server the env var `MOCK_MODE` alone does nothing: real rows, or the screen's empty state.
 * The truth table itself is pure (`demoFor` in src/core/readiness.ts, which `isDemo` uses everywhere); this file only reads the setting.
 */
import { demoFor, isDemo, setDemoSwitch } from "@/core/readiness";
import { getSetting } from "./settings";

const TTL_MS = 5_000;
let readAt = 0;
let reading: Promise<void> | null = null;

/** Reads the owner's switch (production only; at most once per few seconds). A failed read means OFF: never demo by accident. */
export function primeDemo(now = Date.now()): Promise<void> {
  if (process.env.NODE_ENV !== "production") return Promise.resolve();
  if (now - readAt < TTL_MS) return Promise.resolve();
  if (!reading) {
    reading = (async () => {
      try {
        setDemoSwitch((await getSetting("demo.enabled")) === true);
      } catch {
        setDemoSwitch(false);
      }
      readAt = Date.now();
    })().finally(() => {
      reading = null;
    });
  }
  return reading;
}

/** The owner just changed the switch: this server knows at once. */
export function rememberDemoSwitch(on: boolean): void {
  setDemoSwitch(on);
  readAt = Date.now();
}

/** May demo content render right now? Asks the setting first (production), then the one truth table. */
export async function demoAllowed(): Promise<boolean> {
  await primeDemo();
  return isDemo(process.env);
}

export { demoFor };
