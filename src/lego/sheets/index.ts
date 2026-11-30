/**
 * Lane folder `src/lego/sheets/` — the sheet chrome, the toast and the pickers (docs/lego/PARITY_LANES.md · P3-sheets-motion). The lead's first stubs below are the CONTRACT other lanes import:
 * `LegoSheet({open,title,onClose,children})` · `LegoToastHost` / `useLegoToast()(message, undo?)` · `buzz()`. The lane refines them without changing these signatures.
 */
export { LegoSheet } from "./sheet";
export { LegoToastHost, useLegoToast, buzz } from "./toast";

/** CONTRACT (lane P3-sheets-motion fills them): the character picker «اختار شخصية» (mockup `charBtn`/`charApply`/`charup`) and the logo picker «حط شعار» (`logoBtn`/`logoApply`/`logoup`). Stubs: nothing drawn. */
export function LegoCharPicker(_p: { deskKey: string; current: string | null; onClose: () => void; onSaved?: (avatarUrl: string | null) => void }): null {
  void _p;
  return null;
}
export function LegoLogoPicker(_p: { kind: "desk" | "system"; keyOf: string; current: string | null; onClose: () => void; onSaved?: (logoUrl: string | null) => void }): null {
  void _p;
  return null;
}
