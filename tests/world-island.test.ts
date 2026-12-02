/**
 * WORLD · T3a — the island: the map's box that the browser starts before React is alive. The pure parts: the markup the server writes (the picture, the hint, the snapshot as JSON, the bootstrap), what the page may adopt, how the
 * picture fades on the DOM, and the bootstrap script itself (run here against a fake page, with a fake engine).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import runInContext from "node:vm";
import type { WorldSnapshot } from "@/core/world";
import { noEvents } from "@/core/world";
import { FONT_SAMPLE, FONT_WEIGHTS } from "@/components/ui/world/font";
import { BOOT_JSON_ID, ISLAND_ID, WORLD_GL_ATTRS, adoptable, bootstrapScript, fadePoster, hintHtml, islandHtml, jsonForScript, newRegistry, posterHtml, type WorldRegistry } from "@/components/ui/world/island";
import { POSTER_FADE_MS, POSTER_SRC } from "@/components/ui/world/poster";
import { WorldHint, WorldPoster } from "@/components/ui/world/world-poster";

const snap = (keys: string[]): WorldSnapshot => ({ at: "2026-01-01T00:00:00Z", systems: keys.map((key) => ({ key, name: key }) as never), desks: [], events: noEvents() });
const ENGINE = { entry: "/world/engine/engine-ABC123.js", preload: ["/world/engine/chunk-DEF456.js"] };

/** The attributes of the first tag of an html string, by lower-case name. */
function attrsOf(html: string, tag: string): Record<string, string> {
  const m = new RegExp(`<${tag}\\b([^>]*)>`).exec(html);
  const out: Record<string, string> = {};
  for (const a of (m?.[1] ?? "").matchAll(/([a-zA-Z-]+)="([^"]*)"/g)) out[a[1]!.toLowerCase()] = a[2]!;
  return out;
}

describe("the island's markup", () => {
  it("writes the picture exactly as the React poster does (same element, size, classes, priority, alt)", () => {
    for (const variant of ["light", "dark"] as const) {
      const react = attrsOf(renderToStaticMarkup(createElement(WorldPoster, { variant })), "img");
      const plain = attrsOf(posterHtml(variant), "img");
      expect(plain).toEqual(react);
      expect(plain.src).toBe(POSTER_SRC[variant]);
    }
  });
  it("writes the hint exactly as the React hint does", () => {
    const react = renderToStaticMarkup(createElement(WorldHint));
    expect(hintHtml()).toBe(react);
  });
  it("without a boot it is only the picture and the hint: no script, no data", () => {
    const html = islandHtml({ variant: "dark" });
    expect(html).toContain(POSTER_SRC.dark);
    expect(html).toContain("عم نجهّز المكتب");
    expect(html).not.toContain("<script");
    expect(html).not.toContain(BOOT_JSON_ID);
  });
  it("with no picture (`none`, when the picture itself is being taken) it is the hint alone", () => {
    const html = islandHtml({ variant: null });
    expect(html).not.toContain("<img");
    expect(html).toContain("عم نجهّز المكتب");
  });
  it("with a boot it carries the snapshot as JSON and the bootstrap, after the picture", () => {
    const s = snap(["a", "b"]);
    const html = islandHtml({ variant: "light", boot: { engine: ENGINE, snapshot: s } });
    expect(html.indexOf("<img")).toBeLessThan(html.indexOf("<script"));
    const json = new RegExp(`<script type="application/json" id="${BOOT_JSON_ID}">([^<]*)</script>`).exec(html);
    expect(json).not.toBeNull();
    expect(JSON.parse(json![1]!)).toEqual(JSON.parse(JSON.stringify(s)));
    expect(html).toContain('<script type="module" async>');
    expect(html).toContain(JSON.stringify(ENGINE.entry));
  });
  it("the JSON can never close its tag or open a comment, whatever the names hold", () => {
    const nasty = snap(["x"]);
    (nasty.systems[0] as { name: string }).name = '</script><!-- & \u2028 \u2029 "q"';
    const html = islandHtml({ variant: "light", boot: { engine: ENGINE, snapshot: nasty } });
    const json = new RegExp(`<script type="application/json" id="${BOOT_JSON_ID}">([\\s\\S]*?)</script>`).exec(html)![1]!;
    expect(json).not.toMatch(/[<>&\u2028\u2029]/);
    expect(JSON.parse(json).systems[0].name).toBe('</script><!-- & \u2028 \u2029 "q"');
    expect(jsonForScript({ a: "</script>" })).toBe('{"a":"\\u003c/script\\u003e"}');
  });
});

describe("what the page may adopt", () => {
  const node = {} as HTMLElement;
  const other = {} as HTMLElement;
  const reg = (over: Partial<WorldRegistry> = {}): WorldRegistry => ({ ...newRegistry(node), ...over });
  it("a world that is on this very element, not failed, not given up: yes (even before it knows its rooms)", () => {
    expect(adoptable(reg(), node, "a,b")).toBe("adopt");
    expect(adoptable(reg({ state: "ready", key: "a,b" }), node, "a,b")).toBe("adopt");
    expect(adoptable(reg({ state: "flat", key: "a,b" }), node, "a,b")).toBe("adopt");
  });
  it("nothing running, another element, a failed or abandoned world, another set of rooms: no (the page builds its own)", () => {
    expect(adoptable(undefined, node, "a")).toBe("none");
    expect(adoptable(reg(), null, "a")).toBe("none");
    expect(adoptable(reg(), other, "a")).toBe("none");
    expect(adoptable(reg({ state: "failed" }), node, "a")).toBe("none");
    expect(adoptable(reg({ abandoned: true }), node, "a")).toBe("none");
    expect(adoptable(reg({ state: "ready", key: "a,b" }), node, "a,b,c")).toBe("none");
  });
  it("a new registry resolves `ready` when told", async () => {
    const r = newRegistry(node);
    let done = false;
    void r.ready.then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    r.done();
    await r.ready;
    expect(done).toBe(true);
  });
});

/** A tiny element: enough for what `fadePoster` touches. */
function fakeEl(tag: string, attrs: Record<string, string> = {}, cls: string[] = []) {
  const listeners: Record<string, () => void> = {};
  const el = {
    tag,
    attrs: { ...attrs },
    cls: new Set(cls),
    removed: false,
    classList: { add: (...c: string[]) => c.forEach((x) => el.cls.add(x)), remove: (...c: string[]) => c.forEach((x) => el.cls.delete(x)) },
    setAttribute: (k: string, v: string) => void (el.attrs[k] = v),
    addEventListener: (e: string, f: () => void) => void (listeners[e] = f),
    fire: (e: string) => listeners[e]?.(),
    remove: () => void (el.removed = true),
  };
  return el;
}
function fakeIsland() {
  const img = fakeEl("img", { "data-world-poster": "shown" }, ["opacity-100", "transition-opacity"]);
  const hint = fakeEl("p");
  const node = {
    querySelectorAll: (sel: string) => ({ forEach: (f: (e: unknown) => void) => (sel === "p" ? [hint] : []).forEach(f) }),
    querySelector: (sel: string) => (sel === "[data-world-poster]" && !img.removed ? img : null),
  } as unknown as HTMLElement;
  return { node, img, hint };
}

describe("the picture's fade on the DOM", () => {
  it("the hint goes at once; the picture goes transparent (opacity only) and is taken out when the transition ends", () => {
    const { node, img, hint } = fakeIsland();
    fadePoster(node, "frame", false);
    expect(hint.removed).toBe(true);
    expect(img.attrs["data-world-poster"]).toBe("fading");
    expect(img.attrs["aria-hidden"]).toBe("true");
    expect(img.cls.has("opacity-0")).toBe(true);
    expect(img.cls.has("opacity-100")).toBe(false);
    expect(img.removed).toBe(false);
    img.fire("transitionend");
    expect(img.removed).toBe(true);
  });
  it("a hidden tab that never reports the end of the transition: a timer a little longer than the fade takes it out", () => {
    vi.useFakeTimers();
    try {
      const { node, img } = fakeIsland();
      fadePoster(node, "frame", false);
      vi.advanceTimersByTime(POSTER_FADE_MS + 119);
      expect(img.removed).toBe(false);
      vi.advanceTimersByTime(2);
      expect(img.removed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
  it("with reduced motion, and with the flat map, the picture is taken out at once, with no fade", () => {
    for (const [event, reduced] of [["frame", true], ["flat", false]] as const) {
      const { node, img, hint } = fakeIsland();
      fadePoster(node, event, reduced);
      expect(img.removed).toBe(true);
      expect(hint.removed).toBe(true);
    }
  });
  it("an island with no picture (nothing to fade) still loses its hint and does not throw", () => {
    const hint = fakeEl("p");
    const node = { querySelectorAll: () => ({ forEach: (f: (e: unknown) => void) => f(hint) }), querySelector: () => null } as unknown as HTMLElement;
    expect(() => fadePoster(node, "frame", false)).not.toThrow();
    expect(hint.removed).toBe(true);
  });
});

describe("the bootstrap script", () => {
  const src = bootstrapScript(ENGINE.entry);
  it("is a self-contained script that names the island, the data, the engine's address and the lettering's face", () => {
    expect(() => new Function(src)).not.toThrow();
    expect(src).toContain(JSON.stringify(ISLAND_ID));
    expect(src).toContain(JSON.stringify(BOOT_JSON_ID));
    expect(src).toContain(JSON.stringify(ENGINE.entry));
    expect(src).toContain(JSON.stringify(FONT_SAMPLE));
    expect(src).toContain(JSON.stringify(FONT_WEIGHTS));
    expect(src).not.toContain("</script");
  });

  /** Runs the script against a fake page; `import(` is swapped for a stand-in because a vm context cannot import. */
  function run(engine: () => Promise<unknown>, withElements = true, glOk = true) {
    const loads: string[] = [];
    const el = { id: ISLAND_ID };
    const json = { textContent: JSON.stringify({ systems: [{ key: "s1" }] }) };
    const errors: unknown[] = [];
    const win: Record<string, unknown> = {};
    const gl = { getExtension: vi.fn(() => ({ loseContext: vi.fn() })) };
    const made: { type: string; attrs: unknown }[] = [];
    const doc = {
      createElement: () => ({ getContext: (type: string, attrs: unknown) => (made.push({ type, attrs }), glOk ? gl : null) }),
      getElementById: (id: string) => (!withElements ? null : id === ISLAND_ID ? el : id === BOOT_JSON_ID ? json : null),
      documentElement: {},
      fonts: { load: (spec: string, sample: string) => { loads.push(`${spec}|${sample}`); return Promise.reject(new Error("a face that cannot be loaded")); } },
    };
    const ctx = { document: doc, window: win, getComputedStyle: () => ({ getPropertyValue: () => "'Changa', x" }), console: { error: (...a: unknown[]) => errors.push(a) }, __imp: vi.fn(engine), Promise };
    runInContext.runInNewContext(src.replace("import(", "__imp("), ctx);
    return { el, loads, errors, win, ctx, made, gl };
  }
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it("asks for the three weights of the face at once, makes the registry, loads the engine by its address and starts the world on the island with the snapshot", async () => {
    const startWorld = vi.fn(async (_el: unknown, _snap: unknown, reg: WorldRegistry, _o: unknown) => {
      reg.state = "ready";
    });
    const { el, loads, win, ctx } = run(async () => ({ startWorld }));
    expect(loads).toHaveLength(FONT_WEIGHTS.length);
    expect(loads[0]).toContain("'Changa', x");
    const reg = win.__mbWorld as WorldRegistry;
    expect(reg.state).toBe("starting");
    expect(reg.node).toBe(el);
    expect(ctx.__imp).toHaveBeenCalledWith(ENGINE.entry);
    await settle();
    expect(startWorld).toHaveBeenCalledTimes(1);
    expect(startWorld.mock.calls[0]![0]).toBe(el);
    expect(startWorld.mock.calls[0]![1]).toEqual({ systems: [{ key: "s1" }] });
    // started before the page is alive: the first frame only, the loop waits for the page
    expect(startWorld.mock.calls[0]![3]).toEqual({ hold: true });
    expect(reg.state).toBe("ready");
    await expect(reg.ready).resolves.toBeUndefined();
  });
  it("makes the WebGL context at once, with the attributes three.js asks for itself, and hands canvas and context to the engine through the registry", async () => {
    const startWorld = vi.fn(async (_el: unknown, _snap: unknown, reg: WorldRegistry, _o: unknown) => {
      reg.state = "ready";
    });
    const { win, made } = run(async () => ({ startWorld }));
    expect(made).toEqual([{ type: "webgl2", attrs: WORLD_GL_ATTRS }]);
    const reg = win.__mbWorld as WorldRegistry;
    expect(reg.canvas).toBeTruthy();
    expect(reg.gl).toBeTruthy();
    await reg.ready;
    expect(startWorld.mock.calls[0]![2]).toBe(reg);
  });
  it("no WebGL (no webgl2 context): the registry says flat at once and the engine is not even started", async () => {
    const { win, ctx } = run(async () => ({}), true, false);
    const reg = win.__mbWorld as WorldRegistry;
    expect(reg.state).toBe("flat");
    expect(ctx.__imp).not.toHaveBeenCalled();
    await expect(reg.ready).resolves.toBeUndefined();
  });
  it("a file that cannot be loaded marks the registry failed (the page then builds the world itself) and still resolves `ready`", async () => {
    const { win, errors, gl } = run(async () => {
      throw new Error("404");
    });
    const reg = win.__mbWorld as WorldRegistry;
    await reg.ready;
    expect(reg.state).toBe("failed");
    expect(errors.length).toBe(1);
    // the context made for the engine is given up (the page builds its own)
    expect(gl.getExtension).toHaveBeenCalledWith("WEBGL_lose_context");
  });
  it("an engine that throws while it builds is failed too", async () => {
    const { win } = run(async () => ({
      startWorld: async () => {
        throw new Error("boom");
      },
    }));
    const reg = win.__mbWorld as WorldRegistry;
    await reg.ready;
    expect(reg.state).toBe("failed");
  });
  it("does nothing, and sets nothing, when the island or the data is not in the page", () => {
    const { win, ctx } = run(async () => ({}), false);
    expect(win.__mbWorld).toBeUndefined();
    expect(ctx.__imp).not.toHaveBeenCalled();
  });
});

describe("what the server writes for the map (World3D rendered on the server)", () => {
  const render = async (props: Record<string, unknown>) => {
    const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
    const { World3D } = await import("@/components/ui/world/world-3d");
    const qc = new QueryClient();
    return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(World3D, { initial: snap(["a", "b"]), live: false, ...props } as never)));
  };
  it("with the engine's files it is the box, the island (with `data-world`), the picture, the snapshot and the bootstrap — and no zoom buttons before the page is alive", async () => {
    const html = await render({ engine: ENGINE, poster: "dark" });
    expect(html).toContain(`id="${ISLAND_ID}"`);
    expect(html).toContain('data-world="3d"');
    expect(html).toContain('role="group"');
    expect(html).toContain(POSTER_SRC.dark);
    expect(html).toContain(`id="${BOOT_JSON_ID}"`);
    expect(html).toContain(`import(${JSON.stringify(ENGINE.entry)})`);
    expect(html).not.toContain("قرّب");
  });
  it("without the engine's files (a development server) it is the box with the picture and the hint, no script: the page builds the world after it is alive", async () => {
    const html = await render({ poster: "light" });
    expect(html).toContain(`id="${ISLAND_ID}"`);
    expect(html).toContain(POSTER_SRC.light);
    expect(html).toContain("عم نجهّز المكتب");
    expect(html).not.toContain("<script");
  });
  it("the box is the same box the poster stand-in always used (so nothing moves when the map replaces it)", async () => {
    const { MAP_BOX_CLASS } = await import("@/components/ui/world/world-poster");
    const html = await render({ engine: ENGINE });
    expect(html).toContain(MAP_BOX_CLASS.replaceAll("&", "&amp;"));
  });
  it("`poster=none` (the picture itself is being taken) has no picture in it", async () => {
    const html = await render({ engine: ENGINE, poster: "none" });
    expect(html).not.toContain("data-world-poster");
  });
});

describe("the context the first HTML makes (WORLD_GL_ATTRS)", () => {
  it("asks for what three.js asks for itself when it makes the context for `{ antialias: true, alpha: false }` — a new three.js with other defaults fails here", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("node_modules/three/src/renderers/WebGLRenderer.js", "utf8");
    // the defaults of the parameters
    const defaults = { depth: /depth = true,/, stencil: /stencil = false,/, premultipliedAlpha: /premultipliedAlpha = true,/, preserveDrawingBuffer: /preserveDrawingBuffer = false,/, powerPreference: /powerPreference = 'default',/, failIfMajorPerformanceCaveat: /failIfMajorPerformanceCaveat = false,/ };
    for (const [k, re] of Object.entries(defaults)) expect(src, k).toMatch(re);
    // the attributes it hands to getContext: alpha is always true there
    expect(src).toMatch(/const contextAttributes = \{\s*alpha: true,\s*depth,\s*stencil,\s*antialias,\s*premultipliedAlpha,\s*preserveDrawingBuffer,\s*powerPreference,\s*failIfMajorPerformanceCaveat,\s*\};/);
    expect(src).toContain("const contextName = 'webgl2';");
    expect(WORLD_GL_ATTRS).toEqual({ alpha: true, depth: true, stencil: false, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: "default", failIfMajorPerformanceCaveat: false });
  });
});
