"use client";

import { useEffect, useRef, useState } from "react";
import { preload } from "react-dom";
import { renderToStaticMarkup } from "react-dom/server";
import { iconByName } from "@/components/ui/piece-icons";
import type { WorldSnapshot } from "@/core/world";
import { CameraControls } from "./camera-controls";
import { WorldFallback } from "./fallback";
import type { WorldHost } from "./host";
import { ASSETS } from "./assets";
import { LOAD_TIMEOUT_MS, modelNeeds, roomsKey } from "./loading";
import { useWorld } from "./use-world";

/** Does this browser have WebGL? (A phone with it switched off, an old one, a test browser: the world falls back.) */
export function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** An icon of a lucide name as a white svg string (the world draws it on a canvas). */
export function iconSvg(name: string): string {
  const Icon = iconByName(name);
  return renderToStaticMarkup(<Icon color="#ffffff" size={256} strokeWidth={2.2} />).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
}

/**
 * THE SHELL OF THE WORLD (docs/lego/world-pack/LANES.md): «وين كل واحد هلق». It owns nothing that is drawn — it loads three.js in the browser, builds the host with the modules of `modules/index.ts`, keeps it fed with the snapshot (every 5 s, only while the tab is seen), and shows the fallback
 * without WebGL. Owned by Phase 0 only.
 */
export function World3D({ initial, onRoom, onDesk, live = true }: { initial: WorldSnapshot; onRoom?: (key: string) => void; onDesk?: (key: string) => void; live?: boolean }) {
  const el = useRef<HTMLDivElement | null>(null);
  const [host, setHost] = useState<WorldHost | null>(null);
  const [mode, setMode] = useState<"loading" | "3d" | "flat">("loading");
  const world = useWorld(initial, live);
  const latest = useRef(world);
  latest.current = world;
  const cb = useRef({ onRoom, onDesk });
  cb.current = { onRoom, onDesk };
  // the world is built ONCE per mount: again only when the SET of rooms changes (a system added or removed). A new name, logo or icon repaints the sign in place; a refresh of the snapshot never rebuilds anything.
  const rooms = roomsKey(world.systems);
  // the model files the people on screen wear start coming down now (in parallel with the three.js chunk, but at low priority so the script wins), not when the world asks for them
  for (const m of modelNeeds(world.desks, ASSETS.models)) preload(m.url, { as: "fetch", crossOrigin: "anonymous", fetchPriority: "low" });

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    if (!hasWebGL()) {
      setMode("flat");
      return;
    }
    let dead = false;
    let built: WorldHost | null = null;
    (async () => {
      try {
        const { WorldHost: Host } = await import("./host");
        if (dead) return;
        built = new Host(
          { host: node, dark: document.documentElement.classList.contains("dark"), reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches, iconSvg, onRoom: (k) => cb.current.onRoom?.(k), onDesk: (k) => cb.current.onDesk?.(k) },
          latest.current,
        );
        // mount() returns right after the first frame; the guard is for a browser that stalls, so the overlay can never stay for ever
        let stalled: ReturnType<typeof setTimeout> | undefined;
        const guard = new Promise<void>((res) => {
          stalled = setTimeout(res, LOAD_TIMEOUT_MS);
        });
        await Promise.race([built.mount(), guard]);
        clearTimeout(stalled);
        if (dead) {
          built.destroy();
          return;
        }
        setHost(built);
        setMode("3d");
      } catch (e) {
        console.error("world failed:", e instanceof Error ? e.message : e);
        built?.destroy();
        if (!dead) setMode("flat");
      }
    })();
    const ro = new ResizeObserver(() => built?.resize());
    ro.observe(node);
    return () => {
      dead = true;
      ro.disconnect();
      built?.destroy();
      setHost(null);
    };
  }, [rooms]);

  useEffect(() => {
    host?.setState(world);
  }, [host, world]);

  if (mode === "flat")
    return (
      <div className="space-y-2">
        <WorldFallback world={world} {...(onRoom ? { onRoom } : {})} {...(onDesk ? { onDesk } : {})} />
      </div>
    );
  return (
    <div className="space-y-2">
      {/* on a computer (≥ 900 px, where the side bar is) the map takes the height of the window under the header; the host's ResizeObserver redraws it at the new size */}
      <div ref={el} className="relative -mx-2 h-[min(68vh,560px)] min-[900px]:h-[clamp(420px,calc(100dvh-160px),860px)] touch-none overflow-hidden rounded-3xl bg-surface-2 [&_canvas]:block [&_canvas]:h-full [&_canvas]:w-full" data-world="3d" role="group" aria-label="خريطة المكتب والأنظمة بالثلاثي الأبعاد">
        <CameraControls host={host} />
        {mode === "loading" ? <p className="absolute inset-0 grid place-items-center text-base text-fg-muted">عم نجهّز المكتب…</p> : null}
      </div>
    </div>
  );
}
