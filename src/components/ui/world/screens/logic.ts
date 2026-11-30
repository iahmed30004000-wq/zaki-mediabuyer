/**
 * LANE W3-screens-canvas — the pure part of the screens (no DOM, no three.js, testable in node): which painter a room's phase picks, how far the rows have scrolled, when a frame is due, what the office TV counts. The painters themselves are `paint.ts`.
 * Nothing here is random: a screen is a function of the time it is given and of the snapshot the site gave.
 */
import type { WorldSnapshot } from "@/core/world";
import { roomPhase, type RoomPhase } from "@/core/world-state";

export type ScreenMode = "idle" | "work" | "out" | "fix";
export type HomeMode = "idle" | "work";

export const SCREEN_W = 256;
export const SCREEN_H = 150;
/** The cap of the repaint rate (the mockup repainted every 0.16 s; 12 fps is as smooth as a monitor needs to look). */
export const SCREEN_FPS = 12;
export const SCREEN_STEP_S = 1 / SCREEN_FPS;
/** Row height of the scrolling text on a monitor, in canvas pixels. */
export const ROW_H = 13;
/** Scroll speed in canvas pixels per second: calm when nobody works here, fast when a desk does. */
export const SCROLL_IDLE = 10;
export const SCROLL_WORK = 46;

/** The painter a room's phase picks (`roomPhase` of world-state.ts is the one place that says what a room is doing). */
export function modeOf(phase: RoomPhase): ScreenMode {
  switch (phase) {
    case "outage":
      return "out";
    case "fix":
      return "fix";
    case "working":
      return "work";
    default:
      return "idle";
  }
}

/** The colours a desk's tone (1…6) gives on a dark monitor: the site's six category colours in their light-on-dark form. */
export const TONE_SCREEN = ["#B592F5", "#E07AD0", "#F38BAF", "#6FD0DD", "#B5DA6A", "#7DA2F2"] as const;
export const toneColor = (tone: number | undefined): string => TONE_SCREEN[tone && tone >= 1 && tone <= 6 ? tone - 1 : 0]!;

/** What a room's screens show now: the painter, and the colour the working desk gives it (the room's own colour when nobody works). */
export function roomScreen(world: WorldSnapshot, systemKey: string, roomColor: string): { mode: ScreenMode; color: string } {
  const st = roomPhase(world, systemKey);
  const first = st.workers[0];
  const desk = first ? world.desks.find((d) => d.key === first) : undefined;
  return { mode: modeOf(st.phase), color: st.phase === "working" && desk ? toneColor(desk.tone) : roomColor };
}

/** The rows of text scrolled to the time: `base` is how far, `off` the sub-row shift, `row0` the first row's index (rows keep their shape as they scroll by). */
export function scrollState(mode: ScreenMode, t: number): { base: number; off: number; row0: number } {
  const base = t * (mode === "work" ? SCROLL_WORK : SCROLL_IDLE);
  return { base, off: base % ROW_H, row0: Math.floor(base / ROW_H) };
}

/** The shape of row number `ri` (stable: the same row looks the same wherever it scrolls to): its width, its indent and which of the four tints it wears. */
export function rowShape(ri: number): { w: number; ind: number; tint: 0 | 1 | 2 | 3 } {
  return { w: 26 + ((ri * 73) % 97) * 1.15, ind: ((ri * 31) % 4) * 12, tint: ((ri * 7) % 4) as 0 | 1 | 2 | 3 };
}

/** The outage screen flashes four times a second (it stays lit when the owner asked for less motion). */
export const outFlash = (t: number, reduced: boolean): boolean => reduced || Math.floor(t * 4) % 2 === 1;
/** The indeterminate bar of a working screen: 0…1, loops. */
export const workProgress = (t: number): number => (t * 0.35) % 1;
/** The blinking caret of a working screen. */
export const caretOn = (t: number): boolean => Math.floor(t * 3) % 2 === 1;

/** The office monitors: working while a desk works on a system right now, else idle. */
export function homeMode(world: WorldSnapshot): HomeMode {
  return world.desks.some((d) => d.at && !d.off && !d.blocked) ? "work" : "idle";
}
/** The colour the office monitors take while working: the first working desk's tone, else the office blue. */
export const HOME_BLUE = "#4D6BDB";
export function homeColor(world: WorldSnapshot): string {
  const d = world.desks.find((x) => x.at && !x.off && !x.blocked);
  return d ? toneColor(d.tone) : HOME_BLUE;
}

/** What the office TV counts: the desks working on a system now, the outages now, the rooms. All from the snapshot. */
export interface OfficeSummary {
  working: number;
  outages: number;
  rooms: number;
}
export function officeSummary(world: WorldSnapshot): OfficeSummary {
  return {
    working: world.desks.filter((d) => d.at && !d.off && !d.blocked).length,
    outages: world.events.outages.length,
    rooms: world.systems.length,
  };
}

/** The repaint clock: adds `dt`, and says a frame is due once a step has gone by (never more than one per call, so a slow frame does not make a burst). Nothing is due while paused or hidden. */
export function frameClock(acc: number, dt: number, on: boolean): { acc: number; due: boolean } {
  if (!on) return { acc, due: false };
  const a = acc + dt;
  return a >= SCREEN_STEP_S ? { acc: a % SCREEN_STEP_S, due: true } : { acc: a, due: false };
}

/** Under reduced motion a screen is painted once per change, not every frame: this says whether it must be painted now. */
export function mustPaint(reduced: boolean, due: boolean, key: string, last: string | undefined): boolean {
  return reduced ? key !== last : due || last === undefined;
}
