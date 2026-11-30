"use client";

import { Home, Minus, Plus } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { ZOOM_IN, ZOOM_OUT } from "@/core/world-camera";
import type { WorldHost } from "./host";

/**
 * LANE W1-camera-input — the zoom buttons over the world (+ ← قرّب · − ← بعّد · home ← رجّع للمكتب, ×1.25 / ×0.8) and the hint «اسحب لتتنقّل، واكبس على أي حدا». They call `host.ctx.controls` (set by the camera module), read when pressed — never a copy. The column sits at the start side
 * of the box (the right in Arabic), so it follows the direction of the page.
 */
export function CameraControls({ host }: { host: WorldHost | null }) {
  const controls = () => host?.ctx.controls ?? null;
  return (
    <>
      <div className="absolute start-2.5 top-2.5 z-[2] flex flex-col gap-2">
        <IconButton aria-label="قرّب" className="bg-surface shadow-sm min-[900px]:!bg-surface" onClick={() => controls()?.zoomBy(ZOOM_IN)}>
          <Plus className="size-5" aria-hidden />
        </IconButton>
        <IconButton aria-label="بعّد" className="bg-surface shadow-sm min-[900px]:!bg-surface" onClick={() => controls()?.zoomBy(ZOOM_OUT)}>
          <Minus className="size-5" aria-hidden />
        </IconButton>
        <IconButton aria-label="رجّع للمكتب" className="bg-surface shadow-sm min-[900px]:!bg-surface" onClick={() => controls()?.goHome()}>
          <Home className="size-5" aria-hidden />
        </IconButton>
      </div>
      {/* `!` because the map sits inside `.lego`, whose reset (`.lego *{margin:0;padding:0}`, `.lego button{background:none}`) beats the plain classes: it cut the hint at the rounded corner, and on the wide map of a computer the transparent buttons got lost over the furniture */}
      {host ? <span className="pointer-events-none absolute inset-x-0 bottom-2.5 z-[2] !mx-auto w-max rounded-full bg-scrim/70 !px-3 !py-0.5 text-sm font-bold text-white">اسحب لتتنقّل، واكبس على أي حدا</span> : null}
    </>
  );
}
