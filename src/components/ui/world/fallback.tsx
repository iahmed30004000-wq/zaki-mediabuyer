import type { WorldSnapshot } from "@/core/world";
import { FlatMapSvg } from "./flat/flat-map";
import { flatMap } from "./flat/layout";

/**
 * LANE W6-perf-fallback — what a phone without WebGL (or a world that failed to build) sees instead of the 3D world: the 2D map of the mockup, drawn from the same snapshot. Every room shows its real phase (an outage is red «انقطع الاتصال», a fix green «رجع شغّال»),
 * every desk stands where the site says he is, and a tap on a room or a desk calls `onRoom` / `onDesk` like the 3D one. Nobody walks and nothing loops: the map is calm and changes only when the snapshot does.
 */
export function WorldFallback({ world, onRoom, onDesk }: { world: WorldSnapshot; onRoom?: (key: string) => void; onDesk?: (key: string) => void }) {
  const map = flatMap(world);
  return (
    <div className="space-y-2" data-world="flat">
      <FlatMapSvg map={map} onRoom={onRoom} onDesk={onDesk} />
      {map.outages.length ? (
        <p role="status" className="text-base font-semibold text-danger">
          انقطع الاتصال: {map.outages.map((o) => o.name).join("، ")}
        </p>
      ) : null}
    </div>
  );
}
