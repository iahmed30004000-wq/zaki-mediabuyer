"use client";

/**
 * LANE W5-logo-picker — «حط شعار …»: choose or upload a logo for a system (its room sign) or a bot (next to his name). Used by sheets that the Phase 0 owner wires (desk sheet, the system sheet).
 * STUB from Phase 0: draws nothing. Owned paths: this file and `tests/logo-picker.test.ts`.
 */
export function LogoPicker(_props: { kind: "desk" | "system"; keyOf: string; current: string | null; onClose: () => void; onSaved?: (logoUrl: string | null) => void }) {
  void _props;
  return null;
}
