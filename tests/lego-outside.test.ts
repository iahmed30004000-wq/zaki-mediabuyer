import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p.split(path.sep).join("/")] : [];
  });
}

/** `legoOutside` (D113): src/lego is exempt from the UI ratchet, so nothing outside it may pull it in — except the route pages (src/app) that render a lego screen. */
describe("src/lego stays inside its fence", () => {
  /** does this file import something that resolves into the folder src/lego (by alias or by a relative path)? (`../lego` from src/server is src/server/lego.ts, a different thing.) */
  const importsLego = (file: string): boolean => {
    for (const m of readFileSync(file, "utf8").matchAll(/from\s+["']([^"']+)["']/g)) {
      const spec = m[1]!;
      const resolved = spec.startsWith("@/") ? path.posix.join("src", spec.slice(2)) : spec.startsWith(".") ? path.posix.join(path.posix.dirname(file), spec) : null;
      if (resolved && (resolved === "src/lego" || resolved.startsWith("src/lego/"))) return true;
    }
    return false;
  };
  it("only src/app (the route pages) imports src/lego", () => {
    const bad = files("src")
      .filter((f) => !f.startsWith("src/lego/") && !f.startsWith("src/app/"))
      .filter(importsLego);
    expect(bad).toEqual([]);
  });
  it("src/lego never imports the site's screens or kit (components): it is the mockup's markup, not the site's", () => {
    const bad = files("src/lego").filter((f) => /from\s+["']@\/components\//.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
  it("the ratchet skips src/lego (it scans only src/app, src/components, src/lib/*.ts and src/core/*.ts)", async () => {
    const { countSource } = await import("../scripts/ui-rules");
    const raw = '<button className="x">زر</button><input /> const c = "#FF0000"; text-xs h-9 font-mono';
    const outside = countSource(raw, "src/components/foo.tsx");
    expect(outside.rawButtons + outside.hexColors + outside.smallText).toBeGreaterThan(0);
    const inside = countSource(raw, "src/lego/office/desk.tsx");
    expect(Object.values(inside).every((n) => n === 0)).toBe(true);
  });
});
