"use client";

import { useEffect, useRef, useState } from "react";
import { preload } from "react-dom";
import type { WorldSnapshot } from "@/core/world";
import { CameraControls } from "./camera-controls";
import { WorldFallback } from "./fallback";
import type { WorldHost } from "./host";
import { ISLAND_ID, adoptable, fadePoster, islandHtml, newRegistry, type EngineRef, type WorldRegistry } from "./island";
import { LOAD_LATE_MS, roomsKey } from "./loading";
import { mark } from "./marks";
import { POSTER_SRC, type PosterVariant } from "./poster";
import { useWorld } from "./use-world";
import { MAP_BOX_CLASS, usePosterVariant } from "./world-poster";

/** Loads the engine the page itself starts: the file the bootstrap used is the first choice (the browser has it already); else the page's own copy of the same code (a development server, a build without the engine file, a file that failed). */
async function loadEngine(engine: EngineRef | null | undefined): Promise<typeof import("./engine")> {
  if (engine) {
    try {
      return (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ engine.entry)) as typeof import("./engine");
    } catch (e) {
      console.error("world engine file failed, using the page's own copy:", e instanceof Error ? e.message : e);
    }
  }
  return import("./engine");
}

/**
 * THE SHELL OF THE WORLD (docs/lego/world-pack/LANES.md): «وين كل واحد هلق». It owns nothing that is drawn — it hands the map's box to the engine (`engine.ts`), keeps the host fed with the snapshot (every 5 s, only while the tab is seen), wires the taps and the zoom
 * buttons to it, and shows the fallback without WebGL. Owned by Phase 0 only.
 *
 * T3a: the box is an ISLAND (`island.ts`): the server writes the picture, the snapshot and a bootstrap script into the first HTML, the engine builds the map into it before this component has even hydrated, and the effect below ADOPTS that
 * running host. Where the bootstrap did not run (a development server, a client-side visit, a failure) it builds the world itself, exactly as it did before. React never touches what is inside the island.
 * The picture of the empty office (`poster.ts`) is in it from the first paint and stays until the first frame of the 3D world is drawn, then fades out (S3); `poster="none"` is for taking the picture itself.
 */
export function World3D({ initial, onRoom, onDesk, live = true, poster, engine }: { initial: WorldSnapshot; onRoom?: (key: string) => void; onDesk?: (key: string) => void; live?: boolean; poster?: PosterVariant | "none"; engine?: EngineRef | null }) {
  const el = useRef<HTMLDivElement | null>(null);
  const [host, setHost] = useState<WorldHost | null>(null);
  const [mode, setMode] = useState<"loading" | "3d" | "flat">("loading");
  const [alive, setAlive] = useState(false);
  const world = useWorld(initial, live);
  const variant = usePosterVariant(poster);
  const latest = useRef(world);
  latest.current = world;
  const cb = useRef({ onRoom, onDesk });
  cb.current = { onRoom, onDesk };
  // the markup inside the island is made ONCE per mount and never changes (a change would make React rewrite the island and wipe the canvas); the server adds the snapshot and the bootstrap to it, the browser never does
  const [html] = useState(() => islandHtml({ variant, boot: typeof window === "undefined" && engine ? { engine, snapshot: initial } : null }));
  if (variant) preload(POSTER_SRC[variant], { as: "image", fetchPriority: "high" });
  // the world is built ONCE per mount: again only when the SET of rooms changes (a system added or removed). A new name, logo or icon repaints the sign in place; a refresh of the snapshot never rebuilds anything.
  const rooms = roomsKey(world.systems);

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    mark("world:adopt-start");
    let dead = false;
    let reg: WorldRegistry | null = null;
    // from now on a tap on a room or a desk reaches the page's own handlers (before that a tap on the map did nothing, as it never did before the page woke up)
    const wire = (r: WorldRegistry): void => {
      r.cb.onRoom = (k) => cb.current.onRoom?.(k);
      r.cb.onDesk = (k) => cb.current.onDesk?.(k);
    };
    (async () => {
      try {
        const boot = window.__mbWorld;
        if (boot && adoptable(boot, node, rooms) === "adopt") {
          // the engine started before the page was alive: wait for it (not for ever), then use what it built
          let late: ReturnType<typeof setTimeout> | undefined;
          await Promise.race([boot.ready, new Promise<void>((res) => (late = setTimeout(res, LOAD_LATE_MS)))]);
          clearTimeout(late);
          if (dead) return;
          if (adoptable(boot, node, rooms) === "adopt" && (boot.state === "ready" || boot.state === "flat")) {
            mark("world:adopted");
            reg = boot;
            wire(boot);
            // the page is alive: the world that was held at its first frame runs on
            boot.resume?.();
            if (boot.state === "flat") setMode("flat");
            else {
              setHost(boot.host);
              setMode("3d");
            }
            return;
          }
        }
        // nothing running to take over (the rooms changed, a client-side visit, a failed, late or missing bootstrap): the page builds its own
        if (boot && boot.node === node) {
          boot.abandoned = true;
          boot.destroy?.();
        }
        const mine = newRegistry(node);
        wire(mine);
        reg = mine;
        mark("world:import-start");
        const { startWorld } = await loadEngine(engine);
        mark("world:import-end");
        if (dead) return;
        await startWorld(node, latest.current, mine);
        if (dead) return;
        if (mine.state === "ready") {
          setHost(mine.host);
          setMode("3d");
        } else {
          fadePoster(node, "flat", false);
          setMode("flat");
        }
      } catch (e) {
        console.error("world failed:", e instanceof Error ? e.message : e);
        if (!dead) setMode("flat");
      }
    })();
    return () => {
      dead = true;
      if (reg) {
        reg.abandoned = true;
        reg.destroy?.();
      }
      if (window.__mbWorld === reg) window.__mbWorld = undefined;
      setHost(null);
    };
    // `engine` is the same for the life of the page; the world is built again only when the set of rooms changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rooms]);

  // the zoom buttons come with the live page (before it they would do nothing)
  useEffect(() => {
    setAlive(true);
  }, []);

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
      <div className={MAP_BOX_CLASS} role="group" aria-label="خريطة المكتب والأنظمة بالثلاثي الأبعاد">
        <div ref={el} id={ISLAND_ID} data-world="3d" className="size-full" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />
        {alive ? <CameraControls host={host} /> : null}
      </div>
    </div>
  );
}
