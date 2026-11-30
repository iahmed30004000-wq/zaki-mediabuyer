"use client";

import type { ReactNode } from "react";
import { LegoSheet } from "../sheets";

/**
 * The sheet of this screen. The mockup's `#scrim` and `#sheet` are absolute inside its `#app` frame; on the site the page scrolls, so the sheet sits in a fixed frame of the same width (520 px, centred) that covers the screen
 * while a sheet is open — the scrim and the sheet then lie exactly where the mockup puts them. Nothing is drawn while it is closed.
 */
export function OfficeSheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  if (!open) return null;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 70, maxWidth: 520, marginInline: "auto" }}>
      <LegoSheet open title={title} onClose={onClose}>
        {children}
      </LegoSheet>
    </div>
  );
}
