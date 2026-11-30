/**
 * LANE W1-scene-env — what a room's sign says (pure). The sign is the room's name with its logo or icon; while the room has an outage it says the link is cut, and for a few seconds after a fix it says it is back.
 */
import type { RoomPhase } from "@/core/world-state";

export type SignMode = "normal" | "outage" | "fix";

/** The mockup's words, word for word. */
export const SIGN_TEXT: Readonly<Record<Exclude<SignMode, "normal">, string>> = {
  outage: "⚡ انقطعت الوصلة",
  fix: "✓ رجعت الوصلة",
};
/** The colour of the sign's plate in each mode (the mockup's alarm and ok sprites); `normal` is the room's own colour. */
export const SIGN_PLATE: Readonly<Record<Exclude<SignMode, "normal">, string>> = {
  outage: "#E0383B",
  fix: "#16A36A",
};

export function signMode(phase: RoomPhase): SignMode {
  return phase === "outage" ? "outage" : phase === "fix" ? "fix" : "normal";
}

/** Everything that makes the sign look different: when this changes, it is painted again. */
export function signSignature(name: string, logoUrl: string | null, icon: string, color: string): string {
  return [name, logoUrl ?? "", icon, color].join("|");
}
