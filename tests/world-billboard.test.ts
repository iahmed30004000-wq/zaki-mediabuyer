/**
 * WORLD · W2 — the picture characters: the waddle, the float and the shake as functions of time, the round-picture test, which picture a desk gets, the bubble's words and colours, the name tag's key.
 */
import { describe, expect, it } from "vitest";
import {
  BILL_TINT,
  BILL_TINT_BLOCKED,
  BUBBLE_BAD_TEXT,
  bubbleSpec,
  billStep,
  billboardSize,
  isRoundPicture,
  nameTagKey,
  resolveAvatar,
  tintSvg,
  wantsBillboard,
} from "@/components/ui/world/characters/billboard/logic";

const base = { H: 1.75, lift: 0.2, round: false };

describe("the round picture", () => {
  it("is round when it is almost square, and only then", () => {
    expect(isRoundPicture(512, 512)).toBe(true);
    expect(isRoundPicture(500, 512)).toBe(true);
    expect(isRoundPicture(400, 512)).toBe(false);
    expect(isRoundPicture(600, 512)).toBe(false);
    expect(isRoundPicture(0, 0)).toBe(false);
  });
  it("sizes it: a round one is smaller and floats higher", () => {
    expect(billboardSize(512, 512)).toEqual({ asp: 1, round: true, H: 1.25, lift: 0.55 });
    const tall = billboardSize(300, 512);
    expect(tall.round).toBe(false);
    expect(tall.H).toBe(1.75);
    expect(tall.lift).toBe(0.2);
    expect(tall.asp).toBeCloseTo(300 / 512);
  });
});

describe("the waddle, the float, the shake", () => {
  it("walking: bounces up (never below the lift) and tilts side to side", () => {
    const ys: number[] = [];
    const tilts: number[] = [];
    for (let i = 0; i < 100; i++) {
      const s = billStep({ ...base, t: i * 0.03, phase: "walk", working: false });
      ys.push(s.y);
      tilts.push(s.tilt);
    }
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0.2);
    expect(Math.max(...ys)).toBeLessThanOrEqual(0.2 + 0.13 + 1e-9);
    expect(Math.max(...ys)).toBeGreaterThan(0.3);
    expect(Math.max(...tilts)).toBeGreaterThan(0.08);
    expect(Math.min(...tilts)).toBeLessThan(-0.08);
  });
  it("blocked: shakes fast (small tilt, no bounce) and goes red", () => {
    const a = billStep({ ...base, t: 0.049, phase: "blocked", working: true });
    expect(a.y).toBe(0.2);
    expect(Math.abs(a.tilt)).toBeLessThanOrEqual(0.07 + 1e-9);
    expect(a.tint).toBe(BILL_TINT_BLOCKED);
    const ts = Array.from({ length: 60 }, (_, i) => billStep({ ...base, t: i * 0.01, phase: "blocked", working: true }).tilt);
    expect(Math.max(...ts)).toBeGreaterThan(0.06);
    expect(Math.min(...ts)).toBeLessThan(-0.06);
  });
  it("working in a room: a small bounce and a slow sway; sitting in the office: breathes", () => {
    const w = billStep({ ...base, t: 0.3, phase: "work", working: true });
    expect(w.y).toBeGreaterThan(0.2);
    expect(w.y).toBeLessThanOrEqual(0.24 + 1e-9);
    expect(w.sy).toBe(1);
    expect(w.tint).toBe(BILL_TINT);
    const idle = Array.from({ length: 200 }, (_, i) => billStep({ ...base, t: i * 0.05, phase: "rest", working: false }));
    expect(Math.max(...idle.map((s) => s.sy))).toBeGreaterThan(1.01);
    expect(Math.min(...idle.map((s) => s.sy))).toBeLessThan(0.99);
    expect(idle.every((s) => s.y === 0.2 && s.tilt === 0)).toBe(true);
  });
  it("a round picture floats, a standing one does not", () => {
    const r = { H: 1.25, lift: 0.55, round: true };
    const ys = Array.from({ length: 200 }, (_, i) => billStep({ ...r, t: i * 0.05, phase: "rest", working: false }).y);
    expect(Math.max(...ys)).toBeGreaterThan(0.55 + 0.05);
    expect(Math.min(...ys)).toBeLessThan(0.55 - 0.05);
    const flat = Array.from({ length: 200 }, (_, i) => billStep({ ...base, t: i * 0.05, phase: "rest", working: false }).y);
    expect(new Set(flat)).toEqual(new Set([0.2]));
  });
  it("less motion: nothing breathes, floats or sways at rest or at work; walking and the shake stay", () => {
    const r = { H: 1.25, lift: 0.55, round: true };
    for (let i = 0; i < 50; i++) {
      const t = i * 0.37;
      expect(billStep({ ...r, t, phase: "rest", working: false, reduced: true })).toEqual({ y: 0.55, tilt: 0, sy: 1, tint: BILL_TINT });
      expect(billStep({ ...r, t, phase: "work", working: true, reduced: true })).toEqual({ y: 0.55, tilt: 0, sy: 1, tint: BILL_TINT });
    }
    const walk = Array.from({ length: 60 }, (_, i) => billStep({ ...base, t: i * 0.03, phase: "walk", working: false, reduced: true }).tilt);
    expect(Math.max(...walk)).toBeGreaterThan(0.05);
    const shake = Array.from({ length: 60 }, (_, i) => billStep({ ...base, t: i * 0.01, phase: "blocked", working: true, reduced: true }).tilt);
    expect(Math.max(...shake)).toBeGreaterThan(0.05);
  });
  it("is a pure function of time", () => {
    const a = billStep({ ...base, t: 12.34, phase: "walk", working: false });
    expect(billStep({ ...base, t: 12.34, phase: "walk", working: false })).toEqual(a);
  });
});

describe("which picture a desk gets", () => {
  const chars = { muse: "/world/chars/muse.webp", claude: "/world/chars/claude.webp", grok: "/world/chars/grok.webp", dot3: "/world/chars/dot3.webp" };
  it("his own first, then the default of his preset, else none", () => {
    expect(resolveAvatar({ avatarUrl: "/u/me.png", preset: "muse" }, chars)).toBe("/u/me.png");
    expect(resolveAvatar({ avatarUrl: null, preset: "muse" }, chars)).toBe(chars.muse);
    expect(resolveAvatar({ avatarUrl: null, preset: "grok" }, chars)).toBe(chars.grok);
    expect(resolveAvatar({ avatarUrl: null, preset: "chatgpt" }, chars)).toBeNull();
    expect(resolveAvatar({ avatarUrl: null, preset: null }, chars)).toBeNull();
    expect(resolveAvatar({ avatarUrl: null, preset: "muse" }, {})).toBeNull();
  });
  it("the assets lane can add presets", () => {
    expect(resolveAvatar({ avatarUrl: null, preset: "kimi" }, chars, { kimi: "dot3" })).toBe(chars.dot3);
    expect(wantsBillboard({ avatarUrl: null, preset: "kimi" }, { kimi: "dot3" })).toBe(true);
  });
  it("the factory takes a desk with a picture or a default preset, and no other", () => {
    expect(wantsBillboard({ avatarUrl: "/x.png", preset: null })).toBe(true);
    expect(wantsBillboard({ avatarUrl: null, preset: "claude" })).toBe(true);
    expect(wantsBillboard({ avatarUrl: null, preset: "staff" })).toBe(false);
    expect(wantsBillboard({ avatarUrl: null, preset: null })).toBe(false);
    expect(wantsBillboard({ avatarUrl: null, preset: "toString" })).toBe(false);
  });
});

describe("the bubble", () => {
  it("none: no bubble", () => {
    expect(bubbleSpec(null)).toBeNull();
  });
  it("a shut door: red, white words «مسكّر!», whatever text came", () => {
    const b = bubbleSpec({ kind: "bad", icon: "send", text: "شي تاني" })!;
    expect(b.text).toBe(BUBBLE_BAD_TEXT);
    expect(b.text).toBe("مسكّر!");
    expect(b.bg).toBe("#E0383B");
    expect(b.fg).toBe("#ffffff");
    expect(b.iconColor).toBe("#ffffff");
  });
  it("waiting: amber with dark words; working: white with the piece's icon and his words", () => {
    const w = bubbleSpec({ kind: "wait", icon: null, text: "بستنى" })!;
    expect(w.bg).toBe("#FFC533");
    expect(w.fg).toBe("#171A2B");
    expect(w.text).toBe("بستنى");
    const k = bubbleSpec({ kind: "work", icon: "calculator", text: "عم يحسب" })!;
    expect(k.bg).toBe("#ffffff");
    expect(k.icon).toBe("calculator");
    expect(k.iconColor).toBe("#171A2B");
  });
  it("repaints only when something changed: the key is the same for the same bubble", () => {
    const a = bubbleSpec({ kind: "work", icon: "send", text: "x" })!;
    expect(bubbleSpec({ kind: "work", icon: "send", text: "x" })!.key).toBe(a.key);
    expect(bubbleSpec({ kind: "work", icon: "send", text: "y" })!.key).not.toBe(a.key);
    expect(bubbleSpec({ kind: "work", icon: "mail", text: "x" })!.key).not.toBe(a.key);
    expect(bubbleSpec({ kind: "wait", icon: "send", text: "x" })!.key).not.toBe(a.key);
    // a shut door says the same thing whatever the text: no repaint
    expect(bubbleSpec({ kind: "bad", icon: null, text: "a" })!.key).toBe(bubbleSpec({ kind: "bad", icon: null, text: "b" })!.key);
  });
  it("tints the white icon", () => {
    expect(tintSvg('<svg stroke="#ffffff" fill="none"><path stroke="#FFF"/></svg>', "#171A2B")).toBe('<svg stroke="#171A2B" fill="none"><path stroke="#171A2B"/></svg>');
    expect(tintSvg('<svg stroke="currentColor"/>', "#E0383B")).toBe('<svg stroke="#E0383B"/>');
    expect(tintSvg('<path d="M0 0" stroke="#ff5a5f"/>', "#000")).toBe('<path d="M0 0" stroke="#ff5a5f"/>');
  });
});

describe("the name tag", () => {
  it("repaints when the name or the logo changes", () => {
    const a = nameTagKey({ name: "ميوز", logoUrl: null });
    expect(nameTagKey({ name: "ميوز", logoUrl: null })).toBe(a);
    expect(nameTagKey({ name: "ميوز 2", logoUrl: null })).not.toBe(a);
    expect(nameTagKey({ name: "ميوز", logoUrl: "/l.png" })).not.toBe(a);
  });
});
