import type { CSSProperties } from "react";
import { Icon } from "../icon";
import { FX, axOf } from "./ica";

/** The effect children of a motion (app.js:161 `fxH`): the `<b class="fx …">` the mockup puts after the icon. Nothing for a motion that has none. */
export function AxFx({ g, n }: { g: string; n: string }) {
  const f = FX[g];
  if (!f) return null;
  return (
    <b className={`fx${f.cls ? " " + f.cls : ""}`}>
      {f.u ? <u /> : null}
      {f.ems?.map((t, i) => (
        <em key={i}>{t}</em>
      ))}
      {f.ghost ? <Icon n={n} /> : null}
    </b>
  );
}

/** The wrapper fills the box it sits in (the piece's `.pc-ic`, a `.mc i`), so the effects measure from the same box as in the mockup, where that box itself is the `.ax`. */
const WRAP: CSSProperties = { display: "grid", placeItems: "center", width: "100%", height: "100%", borderRadius: "inherit" };

/**
 * THE ANIMATED ICON (mockup app.js `ICA` / `fxH` / `axOf`): an icon that does what its piece does (the cursor clicks, the calculator floats numbers, the broom sweeps, the bell rings) WHILE `on` — and `on` is only ever the real state
 * (a running piece, an active rule), never a timer. The plain icon when `!on` or when nobody moves that icon. The motion is the mockup's CSS (`.ax-*`), off under `prefers-reduced-motion`.
 * Put it inside the box that holds the icon (`.pc-ic`, `.mc i`): it fills that box. A screen that wants the mockup's exact markup (the classes on its own box) uses `axOf(ic, on).c` + `<AxFx/>`.
 */
export function AxIcon({ n, on = false }: { n: string; on?: boolean }) {
  const { c, g } = axOf(n, on);
  if (!g) return <Icon n={n} />;
  return (
    <span className={c.trim()} style={WRAP}>
      <Icon n={n} />
      <AxFx g={g} n={n} />
    </span>
  );
}
