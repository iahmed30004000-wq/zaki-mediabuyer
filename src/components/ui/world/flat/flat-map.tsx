import { createElement, type KeyboardEvent } from "react";
import { Character } from "@/components/ui/character";
import { iconByName } from "@/components/ui/piece-icons";
import { MW } from "@/core/world-map";
import type { FlatMap, FlatPerson, FlatRoom } from "./layout";

/** The words on a room that is not calm, from the site's own events. */
export const PHASE_TEXT: Partial<Record<FlatRoom["phase"], string>> = { outage: "انقطع الاتصال", fix: "رجع شغّال" };

const SIZE = 22;
const pressKey = (fn: () => void) => (e: KeyboardEvent): void => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    fn();
  }
};

function Person({ p, onDesk }: { p: FlatPerson; onDesk?: (key: string) => void }) {
  const tap = onDesk ? () => onDesk(p.key) : undefined;
  return (
    <g
      transform={`translate(${(p.x - SIZE / 2).toFixed(1)} ${(p.y - SIZE * 1.1).toFixed(1)})`}
      role={tap ? "button" : undefined}
      tabIndex={tap ? 0 : undefined}
      aria-label={tap ? p.name : undefined}
      onClick={tap}
      onKeyDown={tap ? pressKey(tap) : undefined}
      className={tap ? "cursor-pointer focus-visible:outline-none" : undefined}
    >
      <Character kind={p.kind} tone={p.tone} state={p.state} size={SIZE} title={tap ? undefined : p.name} />
      <text x={SIZE / 2} y={SIZE * 1.1 + 10} textAnchor="middle" fontSize={9.5} fontWeight={800} className="fill-fg" stroke="rgb(var(--surface-1))" strokeWidth={3} paintOrder="stroke">
        {p.name.length > 9 ? `${p.name.slice(0, 8)}…` : p.name}
      </text>
    </g>
  );
}

function Room({ r, onRoom, onDesk }: { r: FlatRoom; onRoom?: (key: string) => void; onDesk?: (key: string) => void }) {
  const { x, y, w, h } = r.rect;
  const bad = r.phase === "outage";
  const fixed = r.phase === "fix";
  const tap = onRoom ? () => onRoom(r.key) : undefined;
  const say = PHASE_TEXT[r.phase];
  const edge = bad ? "stroke-danger" : fixed ? "stroke-ok" : "";
  return (
    <g>
      <g
        role={tap ? "button" : undefined}
        tabIndex={tap ? 0 : undefined}
        aria-label={tap ? `${r.name}${say ? ` — ${say}` : ""}` : undefined}
        onClick={tap}
        onKeyDown={tap ? pressKey(tap) : undefined}
        className={tap ? "cursor-pointer focus-visible:outline-none" : undefined}
      >
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={16}
          className={edge || undefined}
          fill={bad ? "rgb(var(--danger))" : r.color}
          fillOpacity={bad ? 0.2 : 0.14}
          stroke={bad || fixed ? undefined : r.color}
          strokeOpacity={bad || fixed ? 1 : 0.5}
          strokeWidth={bad || fixed ? 2 : 1.5}
        />
        <rect x={x + w / 2 - 14} y={y + h - 4} width={28} height={6} rx={3} fill={bad ? "rgb(var(--danger))" : r.color} />
        <circle cx={x + w - 16} cy={y + 16} r={10} fill={bad ? "rgb(var(--danger))" : r.color} />
        {createElement(iconByName(r.icon), { x: x + w - 23, y: y + 9, width: 14, height: 14, stroke: "white", strokeWidth: 2.4, "aria-hidden": true })}
        <text x={x + w - 31} y={y + 20} textAnchor="end" fontSize={11} fontWeight={800} className="fill-fg">
          {r.name.length > 11 ? `${r.name.slice(0, 10)}…` : r.name}
        </text>
        {say ? (
          <text x={x + w / 2} y={y + 35} textAnchor="middle" fontSize={10} fontWeight={800} className={bad ? "fill-danger" : "fill-ok"}>
            {bad ? "⚡ " : "✓ "}
            {say}
          </text>
        ) : null}
      </g>
      {r.people.map((p) => (
        <Person key={p.key} p={p} onDesk={onDesk} />
      ))}
      {r.more ? (
        <text x={x + 10} y={y + h - 10} fontSize={10} fontWeight={800} className="fill-fg-muted">
          {`+${r.more}`}
        </text>
      ) : null}
    </g>
  );
}

/** The 2D map of the office and its rooms, drawn from `flatMap`. The svg itself runs left to right (so `text-anchor: end` means the right edge of the number-line, as the map was laid out); the Arabic text inside still reads right to left. */
export function FlatMapSvg({ map, onRoom, onDesk }: { map: FlatMap; onRoom?: (key: string) => void; onDesk?: (key: string) => void }) {
  const h = map.layout.home;
  return (
    <svg viewBox={`0 0 ${MW} ${map.H}`} role="group" aria-label="خريطة الأنظمة: مين بأي نظام هلق" className="block h-auto w-full" direction="ltr">
      <rect x={0} y={0} width={MW} height={map.H} rx={24} className="fill-surface-2" />
      <rect x={h.x} y={h.y} width={h.w} height={h.h} rx={20} className="fill-surface-1 stroke-border" strokeWidth={1.5} />
      <text x={h.x + h.w - 12} y={h.y + 24} textAnchor="end" fontSize={15} fontWeight={800} className="fill-fg">
        المكتب
      </text>
      <text x={h.x + 12} y={h.y + 24} textAnchor="start" fontSize={11} fontWeight={600} className="fill-fg-muted">
        اللي فاضي بيقعد هون
      </text>
      <rect x={h.x + h.w / 2 - 18} y={h.y + h.h - 4} width={36} height={6} rx={3} className="fill-fg-muted" opacity={0.5} />
      {map.labels.map((l) => (
        <text key={l.title} x={MW - 16} y={l.y + 16} textAnchor="end" fontSize={13} fontWeight={800} className="fill-fg-muted">
          {l.title}
        </text>
      ))}
      {map.rooms.map((r) => (
        <Room key={r.key} r={r} onRoom={onRoom} onDesk={onDesk} />
      ))}
      {map.homePeople.map((p) => (
        <Person key={p.key} p={p} onDesk={onDesk} />
      ))}
    </svg>
  );
}
