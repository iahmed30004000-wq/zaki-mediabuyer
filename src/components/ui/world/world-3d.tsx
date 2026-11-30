"use client";

import { useEffect, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Home, Minus, Plus } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { iconByName } from "@/components/ui/piece-icons";
import type { WorldSystemView } from "@/core/world";
import type { WorldScene, WorldSystemIn } from "./scene";

/** Does this browser have WebGL? (A phone with it switched off, an old one, a test browser: the world falls back to the list.) */
export function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** An icon as a white svg string, for the sign of a room. */
function iconSvg(name: string): string {
  const Icon = iconByName(name);
  return renderToStaticMarkup(<Icon color="#ffffff" size={256} strokeWidth={2.2} />).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
}

export interface World3DProps {
  systems: readonly WorldSystemView[];
  /** a tap on a room (the room's sheet) */
  onRoom?: (key: string) => void;
  /** a tap on a person or a bot (his sheet) */
  onDesk?: (key: string) => void;
  /** called with the scene once it is built (the modules that add the people and the lights of the rooms) */
  onScene?: (scene: WorldScene | null) => void;
  /** the 2D list for a phone without WebGL */
  fallback?: React.ReactNode;
}

/**
 * THE WORLD (docs/lego/world-pack, W1): «وين كل واحد هلق» — a 3D street of the owner's systems with the office on top. Drag to move, the wheel or the buttons to zoom, a tap on a room opens it. It is only drawn in the browser
 * (three.js is loaded when this mounts, not before) and only while it is on screen and the tab is open. Without WebGL the list the page already has is shown instead.
 */
export function World3D({ systems, onRoom, onDesk, onScene, fallback }: World3DProps) {
  const host = useRef<HTMLDivElement | null>(null);
  const scene = useRef<WorldScene | null>(null);
  const [mode, setMode] = useState<"loading" | "3d" | "flat">("loading");
  const key = systems.map((s) => `${s.key}:${s.logoUrl ?? ""}:${s.name}`).join("|");
  const cb = useRef({ onRoom, onDesk, onScene });
  cb.current = { onRoom, onDesk, onScene };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (!hasWebGL()) {
      setMode("flat");
      return;
    }
    let dead = false;
    let built: WorldScene | null = null;
    (async () => {
      try {
        const { WorldScene: Scene } = await import("./scene");
        if (dead) return;
        const dark = document.documentElement.classList.contains("dark");
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const ins: WorldSystemIn[] = systems.map((s) => ({ key: s.key, name: s.name, color: s.color, iconSvg: iconSvg(s.icon), logoUrl: s.logoUrl }));
        built = new Scene({ host: el, systems: ins, dark, reducedMotion, onRoom: (k) => cb.current.onRoom?.(k), onDesk: (k) => cb.current.onDesk?.(k) });
        await built.build();
        if (dead) {
          built.destroy();
          return;
        }
        scene.current = built;
        setMode("3d");
        cb.current.onScene?.(built);
      } catch (e) {
        console.error("world failed:", e instanceof Error ? e.message : e);
        if (!dead) setMode("flat");
      }
    })();
    return () => {
      dead = true;
      cb.current.onScene?.(null);
      built?.destroy();
      scene.current = null;
    };
    // the world is rebuilt when the rooms change (a system added, renamed, a new logo), not on every refresh of the office
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (mode === "flat") return <>{fallback ?? null}</>;
  return (
    <div ref={host} className="relative -mx-2 h-[min(68vh,560px)] touch-none overflow-hidden rounded-3xl bg-surface-2 [&_canvas]:block [&_canvas]:h-full [&_canvas]:w-full" data-world="3d" role="group" aria-label="خريطة المكتب والأنظمة بالثلاثي الأبعاد">
      <div className="absolute start-2.5 top-2.5 z-[2] flex flex-col gap-2">
        <IconButton aria-label="قرّب" onClick={() => scene.current?.zoomBy(1.25)}>
          <Plus className="size-5" aria-hidden />
        </IconButton>
        <IconButton aria-label="بعّد" onClick={() => scene.current?.zoomBy(0.8)}>
          <Minus className="size-5" aria-hidden />
        </IconButton>
        <IconButton aria-label="رجّع للمكتب" onClick={() => scene.current?.goHome()}>
          <Home className="size-5" aria-hidden />
        </IconButton>
      </div>
      <span className="pointer-events-none absolute inset-x-0 bottom-2.5 mx-auto w-max rounded-full bg-scrim/70 px-3 py-0.5 text-sm font-bold text-white">اسحب لتتنقّل، واكبس على أي حدا</span>
      {mode === "loading" ? <p className="absolute inset-0 grid place-items-center text-base text-fg-muted">عم نجهّز المكتب…</p> : null}
    </div>
  );
}
