/**
 * W4 · task cards that move with the REAL run: the pure helpers (state → classes, what changed between two renders), the chain as drawn, and the card as drawn.
 * Nothing here is a timer: every motion is a class a real state put on, and idle is calm.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined }), usePathname: () => "/tasks", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));

import { RunCard, type RunCardData } from "@/components/tasks/run-card";
import { MiniChain } from "@/components/ui/mini-chain";
import {
  CLAUDE_TOOK_WORD,
  NO_FX,
  beltPercent,
  cardMotionClass,
  completedPieces,
  currentIndex,
  fxBetween,
  isFresh,
  pieceMotionClass,
  pieceMotionOf,
  showsChain,
  snapSignature,
  zapIndex,
  type CardSnap,
  type StepSnap,
} from "@/components/ui/motion/task-card-motion";
import { BookOpen } from "lucide-react";
import type { Lamp } from "@/core/run-state";
import type { WordState } from "@/core/state-word";

const steps = (...lamps: Lamp[]): StepSnap[] => lamps.map((lamp, i) => ({ id: `s${i}`, lamp }));
const snap = (state: WordState, lamps: Lamp[], claudeTook = false): CardSnap => ({ state, steps: steps(...lamps), claudeTook });

describe("pieces: the lamp is the motion", () => {
  it("a lamp maps to the one motion it means", () => {
    expect(pieceMotionOf("run")).toBe("running");
    expect(pieceMotionOf("done")).toBe("done");
    expect(pieceMotionOf("fail")).toBe("failed");
    for (const l of ["off", "wait", "missed"] as const) expect(pieceMotionOf(l)).toBe("idle");
  });

  it("only the running piece rings; only a done piece in a going run flows; only a just-finished one flips; only a taken one sparks", () => {
    expect(pieceMotionClass("running")).toContain("zk-pc--cur");
    expect(pieceMotionClass("done")).toBe("zk-pc zk-pc--done");
    expect(pieceMotionClass("done", { flow: true })).toContain("zk-pc--flow");
    expect(pieceMotionClass("done", { just: true })).toContain("zk-pc--just");
    expect(pieceMotionClass("done", { zap: true })).not.toContain("zap");
    expect(pieceMotionClass("failed")).toBe("zk-pc zk-pc--fail");
    expect(pieceMotionClass("failed")).not.toContain("zap");
    expect(pieceMotionClass("failed", { zap: true })).toContain("zk-pc--zap");
    expect(pieceMotionClass("idle", { flow: true, just: true, zap: true })).toBe(""); // idle is calm
  });

  it("the current piece: the running one, else the one that stopped or waits, else none", () => {
    expect(currentIndex(steps("done", "run", "off"))).toBe(1);
    expect(currentIndex(steps("done", "fail", "off"))).toBe(1);
    expect(currentIndex(steps("done", "wait", "off"))).toBe(1);
    expect(currentIndex(steps("done", "done"))).toBeNull();
    expect(currentIndex(steps("off", "off"))).toBeNull();
  });

  it("the belt: the done pieces and half of the current one; no belt when the run is on no piece", () => {
    expect(beltPercent(steps("done", "run", "off", "off"))).toBe(38);
    expect(beltPercent(steps("run"))).toBe(50);
    expect(beltPercent(steps("done", "done"))).toBeNull();
    expect(beltPercent([])).toBeNull();
  });
});

describe("what changed between two renders", () => {
  it("a piece that finished is found by its id, once — the first render and a new piece flip nothing", () => {
    expect(completedPieces(null, steps("done", "run"))).toEqual([]);
    expect(completedPieces(steps("done", "run", "off"), steps("done", "done", "run"))).toEqual([1]);
    expect(completedPieces(steps("done", "done"), steps("done", "done"))).toEqual([]);
    expect(completedPieces(steps("run"), steps("done", "done"))).toEqual([0]); // s1 was not there before: not counted
    expect(completedPieces(steps("run", "off"), steps("done", "done"))).toEqual([0, 1]); // two at once are both found
  });

  it("a card seen for the first time is calm, unless it is going", () => {
    expect(fxBetween(null, snap("done", ["done", "done"]))).toBe(NO_FX);
    expect(fxBetween(null, snap("fail", ["done", "fail"]))).toBe(NO_FX);
    expect(fxBetween(null, snap("run", ["done", "run"])).card).toBe("running");
  });

  it("the same state again changes nothing", () => {
    expect(fxBetween(snap("run", ["done", "run", "off"]), snap("run", ["done", "run", "off"]))).toEqual({ card: "running", just: [] });
    expect(fxBetween(snap("fail", ["done", "fail"]), snap("fail", ["done", "fail"]))).toBe(NO_FX);
    expect(fxBetween(snap("done", ["done"]), snap("done", ["done"]))).toBe(NO_FX);
  });

  it("a run that goes on flips the piece that finished", () => {
    expect(fxBetween(snap("run", ["done", "run", "off"]), snap("run", ["done", "done", "run"]))).toEqual({ card: "running", just: [1] });
  });

  it("a run that has just stopped jolts the card once; one that was already stopped does not", () => {
    expect(fxBetween(snap("run", ["done", "run"]), snap("fail", ["done", "fail"])).card).toBe("failed");
    expect(fxBetween(snap("run", ["done", "run"]), snap("stuck", ["done", "fail"])).card).toBe("failed");
    expect(fxBetween(snap("fail", ["done", "fail"]), snap("stuck", ["done", "fail"])).card).toBe("idle");
  });

  it("a run that was going and is now done takes one lap; a done run that stays done does not", () => {
    expect(fxBetween(snap("run", ["done", "run"]), snap("done", ["done", "done"]))).toEqual({ card: "lap", just: [1] });
    expect(fxBetween(snap("approval", ["done", "wait"]), snap("done", ["done", "done"])).card).toBe("lap");
    expect(fxBetween(snap("done", ["done", "done"]), snap("done", ["done", "done"])).card).toBe("idle");
    expect(fxBetween(snap("fail", ["done", "fail"]), snap("missed", ["off", "off"])).card).toBe("idle");
  });

  it("a card remembered a long time ago is not animated from", () => {
    expect(isFresh(1_000, 2_000)).toBe(true);
    expect(isFresh(1_000, 1_000 + 60_000)).toBe(true);
    expect(isFresh(1_000, 1_000 + 60_001)).toBe(false);
    expect(isFresh(5_000, 1_000)).toBe(false); // a clock that went back
  });

  it("the signature moves with the state, a step, or the hand-off — and with nothing else", () => {
    const a = snapSignature(snap("run", ["done", "run"]));
    expect(snapSignature(snap("run", ["done", "run"]))).toBe(a);
    expect(snapSignature(snap("run", ["done", "done"]))).not.toBe(a);
    expect(snapSignature(snap("fail", ["done", "run"]))).not.toBe(a);
    expect(snapSignature(snap("run", ["done", "run"], true))).not.toBe(a);
  });
});

describe("Claude took it: only for a real hand-off", () => {
  it("no hand-off, no spark — whatever the state", () => {
    expect(zapIndex(snap("fail", ["done", "fail"]))).toBeNull();
    expect(zapIndex(snap("stuck", ["done", "fail"], false))).toBeNull();
  });
  it("a hand-off for a stopped step sparks the step that failed; a hand-off on a run that is going does not", () => {
    expect(zapIndex(snap("fail", ["done", "fail", "off"], true))).toBe(1);
    expect(zapIndex(snap("stuck", ["done", "fail"], true))).toBe(1);
    expect(zapIndex(snap("run", ["done", "run"], true))).toBeNull();
    expect(zapIndex(snap("fail", ["done", "done"], true))).toBeNull(); // no failed step to point at
  });
  it("the moving chain shows while a run goes, or when Claude really took a stopped step — never for a calm card", () => {
    expect(showsChain(snap("run", ["run"]))).toBe(true);
    expect(showsChain(snap("fail", ["done", "fail"], true))).toBe(true);
    expect(showsChain(snap("fail", ["done", "fail"]))).toBe(false);
    expect(showsChain(snap("done", ["done"]))).toBe(false);
    expect(showsChain(snap("approval", ["wait"]))).toBe(false);
    expect(showsChain(snap("run", []))).toBe(false);
  });
});

describe("the card classes", () => {
  it("idle wears nothing; running, the jolt and the lap each wear their own", () => {
    expect(cardMotionClass("idle")).toBe("");
    expect(cardMotionClass("running")).toContain("zk-tc--run");
    expect(cardMotionClass("failed")).toContain("zk-tc--jolt");
    expect(cardMotionClass("lap")).toContain("zk-tc--lap");
  });
});

describe("the chain as drawn", () => {
  const family = "get" as const;
  it("without `motion` it is the chain it always was: no motion class, no belt, the same squares", () => {
    const out = render(h(MiniChain, { pieces: [{ family, icon: BookOpen, state: "running" }, { family, icon: BookOpen, state: "done" }, { family, icon: BookOpen }] }));
    expect(out).not.toContain("zk-");
    expect(out).toContain("ring-info");
    expect(out).toContain("3 قطعة");
  });

  it("with `motion` the running piece rings, the done ones flow, the just-finished one flips, and the belt shows its place", () => {
    const pieces = [
      { family, text: "1", state: "done" as const },
      { family, text: "2", state: "done" as const },
      { family, text: "3", state: "running" as const },
      { family, text: "4" },
    ];
    const out = render(h(MiniChain, { pieces, motion: { live: true, just: [1], belt: true } }));
    expect(out).toContain("zk-pc--cur");
    expect(out.match(/zk-pc--flow/g)?.length).toBe(2);
    expect(out.match(/zk-pc--just/g)?.length).toBe(1);
    expect(out).toContain("zk-mtrack");
    expect(out).toContain("--zk-p:63%");
    expect(out).toContain('data-live="on"');
    expect(out).not.toContain("zk-pc--zap");
  });

  it("a stopped piece sparks only when it is named, and then the belt does not run", () => {
    const pieces = [{ family, text: "1", state: "done" as const }, { family, text: "2", state: "stopped" as const }];
    expect(render(h(MiniChain, { pieces, motion: { live: false, belt: true } }))).not.toContain("zk-pc--zap");
    const out = render(h(MiniChain, { pieces, motion: { live: false, zap: 1, belt: true } }));
    expect(out).toContain("zk-pc--zap");
    expect(out).toContain('data-tone="danger"');
    expect(out).toContain('data-live="off"');
  });

  it("a chain with no current piece draws no belt", () => {
    const out = render(h(MiniChain, { pieces: [{ family, text: "1", state: "done" as const }], motion: { live: true, belt: true } }));
    expect(out).not.toContain("zk-mtrack");
  });
});

describe("the card as drawn", () => {
  const lamps = (...l: Lamp[]) => l.map((lamp, i) => ({ id: `s${i}`, lamp, label: `خطوة ${i + 1}` }));
  const card = (state: WordState, l: Lamp[], over: Partial<RunCardData> = {}): RunCardData => ({
    id: "r1",
    jobKey: "stock",
    runId: "r1",
    number: 3,
    name: "تنبيهات المخزون",
    who: "Claude",
    state,
    sentence: "هلق عند الخطوة 2",
    steps: lamps(...l),
    actions: [],
    href: "/tasks/stock/runs/r1",
    at: "2026-11-22T16:00:00.000Z",
    more: 0,
    ...over,
  });

  it("a running card carries the chain, the belt and the live class", () => {
    const out = render(h(RunCard, { card: card("run", ["done", "run", "off"]), canControl: false }));
    expect(out).toContain("zk-tc--run");
    expect(out).toContain("zk-pc--cur");
    expect(out).toContain("zk-mtrack");
  });

  it("a stopped card nobody took is plainly «وقفت»: no pill, no spark, no chain", () => {
    const out = render(h(RunCard, { card: card("fail", ["done", "fail"]), canControl: false }));
    expect(out).not.toContain(CLAUDE_TOOK_WORD);
    expect(out).not.toContain("zk-pc--zap");
    expect(out).not.toContain("zk-mtrack");
    expect(out).toContain("وقفت");
  });

  it("a stopped card whose step Claude really took says so and sparks that step", () => {
    const out = render(h(RunCard, { card: card("fail", ["done", "fail", "off"], { claudeHandoff: true }), canControl: false }));
    expect(out).toContain(CLAUDE_TOOK_WORD);
    expect(out).toContain("zk-pc--zap");
  });

  it("a hand-off on a card that is not stopped claims nothing", () => {
    const out = render(h(RunCard, { card: card("run", ["done", "run"], { claudeHandoff: true }), canControl: false }));
    expect(out).not.toContain(CLAUDE_TOOK_WORD);
    expect(out).not.toContain("zk-pc--zap");
  });

  it("a finished or waiting card is calm: no motion class", () => {
    for (const c of [card("done", ["done", "done"]), card("approval", ["done", "wait"]), card("next", ["off", "off"])]) {
      const out = render(h(RunCard, { card: c, canControl: false }));
      expect(out).not.toContain("zk-");
    }
  });
});

describe("the style sheet", () => {
  const css = readFileSync(new URL("../src/components/ui/motion/task-card-motion.css", import.meta.url), "utf8");
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  it("has no hex colour and no rgb() without a token", () => {
    expect(noComments).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(noComments).not.toMatch(/rgba?\(\s*\d/);
  });
  it("every moving rule is inside prefers-reduced-motion: no-preference", () => {
    const at = noComments.indexOf("@media (prefers-reduced-motion: no-preference)");
    expect(at).toBeGreaterThan(0);
    const outside = noComments.slice(0, at);
    expect(outside).not.toMatch(/animation\s*:/);
    expect(outside).not.toMatch(/@keyframes/);
  });
  it("never scales a card", () => {
    expect(noComments).not.toMatch(/scale\(/i);
  });
});
