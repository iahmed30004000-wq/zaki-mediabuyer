/**
 * WORLD · T3a — the standalone engine is made with a small stand-in for React (scripts/world-engine-react-shim.mjs): the icons it draws on its signs must still be the very same strings, and nothing of React or Next may be in what it bundles.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import path from "node:path";
import { PIECE_ICONS, iconByName } from "@/components/ui/piece-icons";

const ROOT = process.cwd();
const viaReact = (name: string): string => renderToStaticMarkup(createElement(iconByName(name), { color: "#ffffff", size: 256, strokeWidth: 2.2 })).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');

describe("the engine bundle", () => {
  it("draws every icon as the same svg string with the stand-in as with React, and bundles no React or Next", async () => {
    const r = await build({
      absWorkingDir: ROOT,
      stdin: { contents: 'export { iconSvg } from "./src/components/ui/world/icon-svg.ts";', resolveDir: ROOT, loader: "ts" },
      bundle: true,
      format: "esm",
      write: false,
      metafile: true,
      platform: "browser",
      tsconfig: "tsconfig.json",
      alias: { react: path.join(ROOT, "scripts", "world-engine-react-shim.mjs") },
      define: { "process.env.NODE_ENV": '"production"' },
      logLevel: "silent",
    });
    const inputs = Object.keys(r.metafile.inputs);
    expect(inputs.some((i) => /node_modules\/(react|react-dom|next|scheduler)\//.test(i))).toBe(false);
    const code = r.outputFiles[0]!.text;
    const mod = (await import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`)) as { iconSvg: (n: string) => string };
    const names = [...Object.keys(PIECE_ICONS), "no-such-icon", ""];
    expect(names.length).toBeGreaterThan(40);
    for (const n of names) expect(mod.iconSvg(n), n).toBe(viaReact(n));
  });
});
