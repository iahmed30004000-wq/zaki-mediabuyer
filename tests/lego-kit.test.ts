/**
 * LEGO · L1 — the kit (docs/lego/SPEC.md, 2.5 «the phone is the product», D86). Every state of every component is rendered; the phone rules are held by reading the kit's own source,
 * because a class that is not there cannot be tapped, read or scrolled.
 */
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { BookOpen } from "lucide-react";
import { describe, expect, it } from "vitest";
import { Character, CHARACTER_STATES } from "@/components/ui/character";
import { Desk } from "@/components/ui/desk";
import { GoalBar, goalNumber } from "@/components/ui/goal-bar";
import { MiniChain } from "@/components/ui/mini-chain";
import { OfficeRoom } from "@/components/ui/office-room";
import { PIECE_ICONS, iconByName } from "@/components/ui/piece-icons";
import { FAMILY_TONE, ON_TONE } from "@/components/ui/piece-tones";
import { PIECE_STATES, Piece, PieceChain, WordChip } from "@/components/ui/piece";
import { PieceTray } from "@/components/ui/piece-tray";
import { SuggestRow } from "@/components/ui/suggest-row";
import { CAPABILITIES, FAMILY_KEYS, PIECES, STARTER_SYSTEMS, TRIGGERS, pieceBlurb, pieceVerb } from "@/core/pieces";

/** createElement without the strict props of each component: the test says what it passes, the component says what it needs. */
const h = createElement as unknown as (type: unknown, props?: object | null, ...children: unknown[]) => ReactElement;

const KIT = path.resolve(__dirname, "../src/components/ui");
const KIT_FILES = ["piece.tsx", "piece-tray.tsx", "suggest-row.tsx", "mini-chain.tsx", "character.tsx", "desk.tsx", "office-room.tsx", "goal-bar.tsx", "piece-tones.ts", "piece-motion.css"];
const read = (f: string) => fs.readFileSync(path.join(KIT, f), "utf8");

describe("the icons and colours of the catalog", () => {
  it("every icon the catalog names (pieces, triggers, systems) is in the icon map, so nothing falls back to the plug by accident", () => {
    const names = [...PIECES, ...TRIGGERS].map((p) => p.icon).concat(STARTER_SYSTEMS.map((s) => s.icon));
    for (const n of names) expect(PIECE_ICONS[n], n).toBeDefined();
    expect(iconByName("nope")).toBe(PIECE_ICONS.Plug);
    expect(iconByName(undefined)).toBe(PIECE_ICONS.Plug);
  });

  it("each of the six families has its own colour (cat-1…cat-6, no repeats) and a readable ink on it", () => {
    const bgs = FAMILY_KEYS.map((f) => FAMILY_TONE[f].bg);
    expect(new Set(bgs).size).toBe(6);
    for (const b of bgs) expect(b).toMatch(/^bg-cat-[1-6]$/);
    for (const f of FAMILY_KEYS) {
      expect(ON_TONE[f]).toBe("text-accent-fg");
      expect(FAMILY_TONE[f].chipInk).toBe(`text-${FAMILY_TONE[f].bg.slice(3)}`);
    }
  });

  it("the verb and the blurb of a piece come from its sentence", () => {
    expect(pieceVerb("read")).toBe("اقرا");
    expect(pieceVerb("dedupe")).toBe("شيل المكرر مقابل");
    expect(pieceBlurb("read")).toBe("اقرا … من …");
    expect(pieceVerb("nope")).toBe("");
    for (const p of PIECES) expect(pieceVerb(p.key).length, p.key).toBeGreaterThan(0);
  });
});

describe("Piece — every state", () => {
  const piece = (state: (typeof PIECE_STATES)[number], extra: object = {}) => render(h(Piece, { family: "get", icon: BookOpen, verb: "اقرا", state, ...extra }, h(WordChip, { onClick: () => undefined }, "الطلبات")));

  it("renders all seven states, each marked on the element and named for a screen reader", () => {
    for (const st of PIECE_STATES) {
      const out = piece(st);
      expect(out, st).toContain(`data-state="${st}"`);
      expect(out, st).toContain('role="group"');
      expect(out, st).toContain("bg-cat-4");
      expect(out, st).toContain("text-accent-fg");
    }
    expect(piece("running")).toContain('aria-busy="true"');
    expect(piece("resting")).not.toContain("aria-busy");
  });

  it("the verb is heavy; an off piece fades and strikes its verb; done and stopped carry their one-line result", () => {
    expect(piece("resting")).toContain("font-extrabold");
    expect(piece("off")).toContain("line-through");
    expect(piece("off")).toContain("saturate-0");
    expect(piece("done", { result: "قرا 12 طلب" })).toContain("قرا 12 طلب");
    expect(piece("stopped", { result: "النظام ما رد" })).toContain("النظام ما رد");
    // a resting piece shows no result even if one is given (a result belongs to a run that happened)
    expect(piece("resting", { result: "x" })).not.toContain(">x<");
  });

  it("the depth is the edge of a key, never a blurred shadow", () => {
    expect(piece("resting")).toContain("shadow-key");
    for (const f of KIT_FILES.filter((x) => x.endsWith(".tsx"))) expect(read(f), f).not.toMatch(/\bshadow-(sm|md|lg|xl|2xl)\b|drop-shadow|blur-/);
  });

  it("the doer is a badge on the end corner you can tap; a cut link rings it red", () => {
    const withDoer = piece("resting", { doer: h("i", null, "d"), doerLabel: "بدّل المنفّذ", onDoerTap: () => undefined });
    expect(withDoer).toContain('aria-label="بدّل المنفّذ"');
    expect(withDoer).toContain("-end-2");
    expect(withDoer).toContain("ring-surface");
    expect(piece("resting", { doer: h("i", null, "d"), doerCut: true })).toContain("ring-danger");
  });

  it("the joints: a tab for the piece below, a socket for the piece above", () => {
    expect(piece("resting", { joint: "bottom" })).toContain("rounded-b-lg");
    expect(piece("resting", { joint: "top" })).toContain("--zk-socket");
    expect(piece("resting", { joint: "none" })).not.toContain("rounded-b-lg");
    const chain = render(h(PieceChain, { socket: "surface-1" }, h("div", null, "x")));
    expect(chain).toContain("--zk-socket:var(--surface-1)");
  });

  it("a fresh piece snaps in once", () => {
    expect(piece("resting", { fresh: true })).toContain("zk-snap");
    expect(piece("resting")).not.toContain("zk-snap");
  });
});

describe("WordChip — 36px to see, 44px to touch, never hover", () => {
  it("is a 36px chip (h-9) whose touch area reaches 44px (an invisible edge of 4px above and below), wrapping with the sentence", () => {
    const out = render(h(Piece, { family: "ai", icon: BookOpen, verb: "لخّص" }, h(WordChip, { onClick: () => undefined }, "سطرين")));
    expect(out).toContain("h-9");
    expect(out).toContain("after:-inset-y-1");
    expect(out).toContain("min-w-11");
    expect(out).toContain("mx-1.5"); // enough gap not to mis-tap
    expect(out).toContain("text-cat-1"); // the ink of its family
    expect(out).toContain("bg-surface-1");
  });

  it("empty is a dashed outline, open is ringed, pop pops once; without a tap it is only a word", () => {
    const f = (props: object, tap = true) => render(h(Piece, { family: "get", icon: BookOpen, verb: "اقرا" }, h(WordChip, { ...(tap ? { onClick: () => undefined } : {}), ...props }, "…")));
    expect(f({ empty: true })).toContain("border-dashed");
    expect(f({ open: true })).toContain('aria-expanded="true"');
    expect(f({ pop: true })).toContain("zk-pop");
    const word = f({}, false);
    expect(word).not.toContain("<button");
    expect(word).toContain("<span");
  });
});

describe("the tray", () => {
  it("is closed when it is not open", () => {
    expect(render(h(PieceTray, { open: false, onClose: () => undefined, onAdd: () => undefined }))).toBe("");
  });

  it("shows six family tabs, the line of the family and a grid of two columns of its pieces, and «تم»", () => {
    const out = render(h(PieceTray, { open: true, inline: true, onClose: () => undefined, onAdd: () => undefined }));
    expect((out.match(/role="tab"/g) ?? []).length).toBe(6);
    for (const name of ["جيب", "رتّب", "فكّر", "قرّر", "ناس", "طلّع"]) expect(out).toContain(`<span>${name}</span>`);
    expect(out).toContain("جيب معلومات من أي مكان");
    expect(out).toContain("grid-cols-2");
    expect(out).toContain("اقرا … من …");
    expect(out).toContain(">تم<");
  });

  it("fixed to the bottom it respects the safe area and never takes more than about half the screen, so the last piece stays in view", () => {
    const out = render(h(PieceTray, { open: true, onClose: () => undefined, onAdd: () => undefined }));
    expect(out).toContain("fixed inset-x-0 bottom-0");
    expect(out).toContain("pb-[env(safe-area-inset-bottom)]");
    expect(out).toContain("max-h-[52dvh]");
    expect(read("piece-tray.tsx")).toContain("--zk-tray-h");
    expect(read("piece-tray.tsx")).toContain("useBackClose");
    expect(read("piece-tray.tsx")).toContain("useSwipeDown");
  });

  it("leaves out a piece that no system of the owner could carry out", () => {
    const all = render(h(PieceTray, { open: true, inline: true, initialFamily: "out", onClose: () => undefined, onAdd: () => undefined }));
    const few = render(h(PieceTray, { open: true, inline: true, initialFamily: "out", capabilities: ["post"], onClose: () => undefined, onAdd: () => undefined }));
    expect(all).toContain("انشر منشور على");
    expect(few).not.toContain("انشر منشور على");
    expect(few).toContain("انشر بـ");
  });
});

describe("SuggestRow, MiniChain", () => {
  it("«شو بعدها؟» shows three keys and «كل القطع»", () => {
    const s = (key: string) => ({ key, family: "proc" as const, icon: BookOpen, verb: key });
    const out = render(h(SuggestRow, { suggestions: [s("a"), s("b"), s("c"), s("d")], onPick: () => undefined, onAll: () => undefined }));
    expect(out).toContain("شو بعدها؟");
    expect(out).toContain("كل القطع");
    expect((out.match(/min-h-14/g) ?? []).length).toBe(3); // a fourth is not shown; each key is 56px
  });

  it("the small chain: a square per piece, the off one faded, more than the limit folds into +N", () => {
    const pcs = (n: number) => Array.from({ length: n }, () => ({ family: "get" as const, icon: BookOpen }));
    expect((render(h(MiniChain, { pieces: pcs(4) })).match(/<li/g) ?? []).length).toBe(4);
    const many = render(h(MiniChain, { pieces: pcs(12), max: 9 }));
    expect(many).toContain("+4");
    expect((many.match(/<li/g) ?? []).length).toBe(9);
    expect(render(h(MiniChain, { pieces: [{ family: "get", icon: BookOpen, state: "off" }] }))).toContain("opacity-40");
    expect(render(h(MiniChain, { pieces: [{ family: "get", icon: BookOpen, state: "running" }] }))).toContain("ring-info");
  });
});

describe("Character", () => {
  it("draws an agent (visor, antenna, lamp) and a person (round head, smile) and the owner (a crown), in every state", () => {
    for (const st of CHARACTER_STATES) {
      expect(render(h(Character, { kind: "agent", state: st })), st).toContain("fill-scrim");
      expect(render(h(Character, { kind: "person", state: st })), st).toContain("<circle");
    }
    expect(render(h(Character, { kind: "owner" }))).toContain("fill-warn stroke-fg");
    expect(render(h(Character, { kind: "person" }))).not.toContain("fill-warn stroke-fg");
  });

  it("the lamp is the state: green working, orange waiting, red cut, white ready; a cut link is a worried face in a red ring", () => {
    expect(render(h(Character, { kind: "agent", state: "working" }))).toContain("fill-ok");
    expect(render(h(Character, { kind: "agent", state: "waiting" }))).toContain("fill-warn");
    const cut = render(h(Character, { kind: "agent", state: "cut" }));
    expect(cut).toContain("fill-danger");
    expect(cut).toContain("stroke-danger");
    expect(render(h(Character, { kind: "agent", state: "ready" }))).toContain("fill-white");
    expect(render(h(Character, { kind: "agent", state: "off" }))).toContain("opacity-50");
  });

  it("is decoration unless it has a name; eyes blink", () => {
    expect(render(h(Character, { kind: "agent" }))).toContain('aria-hidden="true"');
    expect(render(h(Character, { kind: "agent", title: "Claude" }))).toContain('aria-label="Claude"');
    expect(render(h(Character, { kind: "agent" }))).toContain("zk-blink");
  });

  it("no photo, no initials, no logo: only shapes", () => {
    const src = read("character.tsx");
    expect(src).not.toMatch(/<image|<img|<text|href=/);
  });
});

describe("Desk and OfficeRoom", () => {
  it("a working desk has its dots and a screen in the state colour; the name and ONE line are under it", () => {
    const out = render(h(Desk, { name: "وكيل", line: "عم يقرا من نظام الطلبات", kind: "agent", state: "working", icon: BookOpen, onTap: () => undefined }));
    expect(out).toContain("zk-dot");
    expect(out).toContain("bg-ok");
    expect(out).toContain("عم يقرا من نظام الطلبات");
    expect(out).toContain('aria-label="وكيل: عم يقرا من نظام الطلبات"');
    expect(out).toContain("line-clamp-2");
    expect(render(h(Desk, { name: "وكيل", line: "جاهز", kind: "agent", state: "ready" }))).not.toContain("zk-dot");
  });

  it("an inactive actor is an empty chair at a dim desk; a cut link is the red plug", () => {
    const off = render(h(Desk, { name: "وكيل", line: "موقوف", kind: "agent", state: "working", inactive: true }));
    expect(off).toContain("opacity-60");
    expect(off).not.toContain("zk-dot");
    expect(off).not.toContain("fill-scrim"); // nobody sits there
    const cut = render(h(Desk, { name: "وكيل", line: "مقطوع", kind: "agent", state: "cut", cut: true }));
    expect(cut).toContain("bg-danger");
    expect(cut).toContain("<svg"); // the plug
  });

  it("a room is a tiled floor with a sign and a plant; two desks to a row for agents, three for people", () => {
    const two = render(h(OfficeRoom, { name: "الوكلاء", count: 4, columns: 2 }, h("div", null, "d")));
    const three = render(h(OfficeRoom, { name: "فريق", columns: 3 }, h("div", null, "d")));
    expect(two).toContain("zk-floor");
    expect(two).toContain("grid-cols-2");
    expect(three).toContain("grid-cols-3");
    expect(two).toContain("الوكلاء");
    expect(two).toContain("<svg"); // the plant
  });
});

describe("GoalBar", () => {
  it("shows the numbers, the tick of where we should be, and the pace line", () => {
    const out = render(h(GoalBar, { name: "هدف", reached: 2700, target: 5000, expected: 2400, state: "ahead", pace: "لازم 620 باليوم، وإحنا على 740", unit: "لايك", period: "هالأسبوع" }));
    expect(out).toContain("2,700");
    expect(out).toContain("5,000 لايك");
    expect(out).toContain("لازم 620 باليوم، وإحنا على 740");
    expect(out).toContain("scaleX(0.54)");
    expect(out).toContain("bg-ok");
    expect(out).toContain("قدّام");
  });

  it("an unknown number is «—», never a zero and never a guess: no bar, no tick, no state", () => {
    const out = render(h(GoalBar, { name: "هدف", reached: null, target: null, state: null, pace: null }));
    expect(out).not.toContain("scaleX");
    expect(out).not.toContain("قدّام");
    expect(out).toContain("—");
    expect(out).not.toMatch(/>0</);
    expect(goalNumber(null)).toBe("—");
    expect(goalNumber(undefined)).toBe("—");
    expect(goalNumber(Number.NaN)).toBe("—");
    expect(goalNumber(0)).toBe("0"); // a real zero is a zero
    // a target of zero has no pace to draw
    expect(render(h(GoalBar, { name: "x", reached: 5, target: 0, state: "behind" }))).not.toContain("scaleX");
  });

  it("colour tells the state: green ahead, blue on pace, orange behind; the source badge is the caller's", () => {
    const f = (state: "ahead" | "onpace" | "behind") => render(h(GoalBar, { name: "x", reached: 1, target: 2, state, source: h("b", null, "المصدر") }));
    expect(f("ahead")).toContain("bg-ok");
    expect(f("onpace")).toContain("bg-info");
    expect(f("behind")).toContain("bg-warn");
    expect(f("ahead")).toContain("المصدر");
  });
});

describe("the phone rules (2.5) hold in the kit's own source", () => {
  it("nothing depends on hover, and nothing is under the sentence size (no text-xs), no raw hex colour", () => {
    for (const f of KIT_FILES.filter((x) => x.endsWith(".tsx") || x.endsWith(".ts"))) {
      const src = read(f);
      expect(src, f).not.toMatch(/\bhover:|group-hover/);
      expect(src, f).not.toMatch(/\btext-xs\b|text-\[\d+px\]/);
      expect(src, f).not.toMatch(/#[0-9A-Fa-f]{6}\b/);
    }
  });

  it("motion is transform and opacity only, and it stops under reduced motion", () => {
    const css = read("piece-motion.css");
    expect(css).toContain("prefers-reduced-motion: no-preference");
    const frames = [...css.matchAll(/@keyframes[^{]+\{([\s\S]*?)\n  \}/g)].map((m) => m[1]!);
    expect(frames.length).toBeGreaterThanOrEqual(6);
    for (const body of frames) {
      const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]!);
      for (const p of props) expect(["transform", "opacity"], p).toContain(p);
    }
    for (const f of KIT_FILES.filter((x) => x.endsWith(".tsx"))) expect(read(f), f).not.toMatch(/transition-all|animate-(?!none)\w*width/);
  });

  it("every sentence is at least 14px: the smallest text the kit uses is text-sm", () => {
    for (const f of ["piece.tsx", "piece-tray.tsx", "desk.tsx", "goal-bar.tsx", "suggest-row.tsx"]) expect(read(f), f).toMatch(/text-sm|text-base/);
  });

  it("the tray, the sheet and the back button: a history entry per open sheet, a swipe on the handle", () => {
    const sheet = fs.readFileSync(path.join(KIT, "sheet.tsx"), "utf8");
    expect(sheet).toContain("useBackClose");
    expect(sheet).toContain("useSwipeDown");
    expect(sheet).not.toContain("decoration: dragging is not wired");
    expect(CAPABILITIES.length).toBeGreaterThan(0);
  });
});
