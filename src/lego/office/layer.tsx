"use client";

import type { ReactNode } from "react";
import { LegoSheet } from "../sheets";

/**
 * The sheet of this screen. The mockup's `#scrim` and `#sheet` are absolute inside its `#app` frame; on the site the page scrolls, so the lego stylesheet makes them `position: fixed` (centred, 560 px at most) and
 * the sheet lifts them over the bars (`Z_SCRIM`/`Z_SHEET`). They are NOT wrapped in a frame of their own: a wrapper with a higher z-index is a stacking context, and everything that opens from inside a sheet (the character and
 * logo pickers of a desk, the toast) would then sit BEHIND the sheet that opened it — the owner would tap «غيّر الشخصية» and see nothing happen. Nothing is drawn while it is closed.
 */
export function OfficeSheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <LegoSheet open={open} title={title} onClose={onClose}>
      {children}
    </LegoSheet>
  );
}
