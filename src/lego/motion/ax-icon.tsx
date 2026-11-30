import { Icon } from "../icon";

/**
 * THE ANIMATED ICON (mockup app.js `ICA` / `fxH` / `axOf`): an icon that does what its piece does (the cursor clicks, the calculator floats numbers, the broom sweeps, the bell rings) WHILE `on` — and `on` is only ever the real state (a running piece), never a timer.
 * Lead stub of the lane P3-sheets-motion: the plain icon today. The API (`n` = the sprite icon name, `on`) is the contract every lane imports from `@/lego/motion`.
 */
export function AxIcon({ n, on = false }: { n: string; on?: boolean }) {
  void on;
  return <Icon n={n} />;
}
