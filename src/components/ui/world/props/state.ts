/**
 * LANE W3-room-props — WHAT THE PROPS SHOW, as pure functions of (phase, index, time) (the mockup's `w3Fx` for the rack LEDs, the lamp and the panel LED). The phase is the room's phase from `roomPhase` (the database), nothing here has a clock of its own:
 * `t` is the world's time, and with reduced motion the module passes 0 so every pattern is a still picture.
 *   working  the rack runs: the LEDs blink fast, the lamp is on in the colour of the desk that works here
 *   idle     calm and dim: a few LEDs blink slowly, the lamp is low and warm
 *   outage   every LED red and flashing, the lamp off, the panel LED red and flashing
 *   fix      all green and steady, the lamp on
 */
import type { RoomPhase } from "@/core/world-state";

export const LED_COUNT = 12;
export const LED_OFF = 0.08;
export const GREEN = "#38E0A8";
export const AMBER = "#FFC533";
export const RED = "#FF2A2A";
export const WARM = "#FFD978";
export const PANEL_OK = "#20C98A";
export const PANEL_OFF = "#330000";

/** The light of one thing: the emissive colour and its strength. */
export interface Glow {
  color: string;
  intensity: number;
}

/** The glow of the six desk tones (the colour a desk gives its room while it works). */
export const TONE_GLOW: readonly string[] = ["#6C7BF5", "#FF9A52", "#35C9A8", "#F58FB9", "#7AA7FF", "#FFC533"];
export const toneGlow = (tone: number | undefined): string => TONE_GLOW[tone && tone >= 1 && tone <= 6 ? tone - 1 : 0]!;

/** The colour an LED is when it is not an alarm: every fifth is amber, the rest green. */
export const ledBase = (i: number): string => (i % 5 === 0 ? AMBER : GREEN);

/** Is LED `i` lit at time `t`? A pure function of the phase, the index and the time (`seed` is the room's own, so two rooms do not blink together). */
export function ledOn(phase: RoomPhase, i: number, t: number, seed = 0): boolean {
  switch (phase) {
    case "outage":
      return (Math.floor(t * 6) + i) % 2 === 1;
    case "working":
      return Math.sin(t * 14 + i * 2.3 + seed) > -0.2;
    case "fix":
      return true;
    default:
      return Math.sin(t * 0.9 + i * 2.3 + seed) > 0.55;
  }
}

export function ledState(phase: RoomPhase, i: number, t: number, seed = 0): Glow {
  const on = ledOn(phase, i, t, seed);
  if (phase === "outage") return { color: RED, intensity: on ? 1.3 : LED_OFF };
  if (phase === "fix") return { color: GREEN, intensity: 1.3 };
  if (phase === "working") return { color: ledBase(i), intensity: on ? 1.3 : LED_OFF };
  return { color: ledBase(i), intensity: on ? 0.5 : LED_OFF };
}

/** The desk lamp's bulb. `deskColor` is the colour of the desk that works here (null: the warm white of a bulb). */
export function lampState(phase: RoomPhase, deskColor: string | null): Glow {
  switch (phase) {
    case "outage":
      return { color: WARM, intensity: 0 };
    case "working":
      return { color: deskColor ?? WARM, intensity: 1.4 };
    case "fix":
      return { color: WARM, intensity: 1.4 };
    default:
      return { color: WARM, intensity: 0.45 };
  }
}

/** The power panel's LED: green while there is power, red and flashing while it is cut. */
export function panelLedState(phase: RoomPhase, t: number): Glow {
  if (phase === "outage") return Math.floor(t * 6) % 2 === 1 ? { color: RED, intensity: 1.2 } : { color: PANEL_OFF, intensity: 0.2 };
  return { color: PANEL_OK, intensity: phase === "idle" ? 0.7 : 1.2 };
}

/** A small stable number from a room's key, so each room's rack blinks on its own beat. */
export const seedOf = (key: string): number => (Math.abs([...key].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7)) % 628) / 100;
