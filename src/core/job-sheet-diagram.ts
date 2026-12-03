/**
 * THE DRAWING OF A TASK (T10 · D169) — pure. The steps one under the other, in the order the work goes, each a box with its number; a line from each step to the next, and for a line that skips steps (a «لا» that goes
 * back or jumps) a lane at the side. One column, 340 wide, so it is as readable on a 390px phone as on a desk: no zoom, no sideways scroll. Same graph → same drawing.
 */
import { sheetSteps } from "./job-sheet";
import type { WfGraph, WfNode } from "./workflow";

export const DIAGRAM_W = 340;
export const BOX_X = 8;
export const BOX_W = 270;
export const BOX_H = 56;
export const ROW_GAP = 28;
const LANES = [290, 304, 318, 332] as const;
const LINE_CHARS = 30;

export interface DiagramBox {
  id: string;
  n: number;
  type: WfNode["type"];
  off: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  /** one or two lines of the title (the rest is cut with «…») */
  lines: string[];
}
export interface DiagramLine {
  key: string;
  /** the path of the line, ending at the arrow */
  d: string;
  label?: string;
  /** which side of `lx` the label grows to */
  anchor: "start" | "end";
  lx: number;
  ly: number;
}
export interface Diagram {
  width: number;
  height: number;
  boxes: DiagramBox[];
  lines: DiagramLine[];
}

const cut = (t: string): string => (t.length > LINE_CHARS ? `${t.slice(0, LINE_CHARS - 1)}…` : t);

/** The title cut into at most two lines at word breaks (the second ends with «…» when there is more). */
export function titleLines(title: string): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  let first = words[0]!;
  let i = 1;
  while (i < words.length && `${first} ${words[i]}`.length <= LINE_CHARS) first = `${first} ${words[i++]}`;
  const rest = words.slice(i).join(" ");
  return rest ? [cut(first), cut(rest)] : [cut(first)];
}

export function diagramOf(graph: WfGraph): Diagram {
  const steps = sheetSteps(graph);
  const byId = new Map(steps.map((s, i) => [s.id, i]));
  const boxes: DiagramBox[] = steps.map((s, i) => ({ id: s.id, n: s.n, type: s.type, off: s.off, x: BOX_X, y: 4 + i * (BOX_H + ROW_GAP), w: BOX_W, h: BOX_H, lines: titleLines(s.title) }));
  const lines: DiagramLine[] = [];
  let lane = 0;
  for (const e of graph.edges) {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (a === undefined || b === undefined) continue;
    const A = boxes[a]!;
    const B = boxes[b]!;
    const key = `${e.from}>${e.to}`;
    if (b === a + 1) {
      const cx = A.x + A.w / 2;
      lines.push({ key, d: `M${cx} ${A.y + A.h} L${cx} ${B.y - 3}`, ...(e.label ? { label: e.label } : {}), anchor: "start", lx: cx + 10, ly: A.y + A.h + ROW_GAP / 2 + 4 });
    } else {
      const lx = LANES[lane++ % LANES.length]!;
      const ay = A.y + A.h / 2;
      const by = B.y + B.h / 2;
      lines.push({ key, d: `M${A.x + A.w} ${ay} L${lx} ${ay} L${lx} ${by} L${B.x + B.w + 3} ${by}`, ...(e.label ? { label: e.label } : {}), anchor: lx <= LANES[1] ? "start" : "end", lx: lx <= LANES[1] ? lx + 6 : lx - 6, ly: (ay + by) / 2 });
    }
  }
  return { width: DIAGRAM_W, height: boxes.length ? 4 + boxes.length * (BOX_H + ROW_GAP) - ROW_GAP + 4 : 8, boxes, lines };
}
