"use client";

import { useEffect, type ReactNode } from "react";
import { Icon } from "../icon";

/**
 * THE SHEET (mockup app.js `sheet(title, body)` / `closeSheet`): a scrim and a bottom sheet with the grab bar, the title row with the close button (`.ib`, icon `x`) and the body (`.sh-b`). Same ids and classes as the mockup (`#scrim`, `#sheet`, `.grab`, `.sh-h`, `.sh-b`):
 * its CSS is the mockup's. Closes on the scrim, the close button and the Escape key. `open=false` renders nothing. One sheet at a time per page (ids).
 * Lead stub of the lane P3-sheets-motion, which refines it (drag-to-close, the history entry the mockup pushes). The API (`open`, `title`, `onClose`, `children`) is the contract every lane uses.
 */
export function LegoSheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div id="scrim" onClick={onClose} />
      <div id="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="grab" aria-hidden="true" />
        <div className="sh-h">
          <h2>{title}</h2>
          <button type="button" className="ib" aria-label="سكّر" onClick={onClose}>
            <Icon n="x" />
          </button>
        </div>
        <div className="sh-b">{children}</div>
      </div>
    </>
  );
}
