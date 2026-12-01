"use client";

import { useEffect, useState } from "react";

/**
 * S4 — a sheet that comes down with its own script only when it is first asked to open. Use it with `next/dynamic` (`ssr: false`) and draw the sheet once this says yes:
 *
 *   const Sheet = dynamic(() => import("./x").then((m) => m.XSheet), { ssr: false });
 *   const seen = useOpenedOnce(open);
 *   {seen ? <Sheet open={open} … /> : null}
 *
 * After the first ask it stays in the page, so closing still plays the sheet's own motion. The sheet is mounted with `open` already true on the first ask, as it would have been before.
 */
export function useOpenedOnce(open: boolean): boolean {
  const [seen, setSeen] = useState(open);
  useEffect(() => {
    if (open) setSeen(true);
  }, [open]);
  return seen || open;
}
