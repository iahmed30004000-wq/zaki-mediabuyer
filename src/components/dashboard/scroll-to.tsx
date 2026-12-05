"use client";

import { useEffect } from "react";

/** The old address `?tab=ads` / `?tab=numbers` means «show me that screen»: the page opens that fold and brings it to the top once, instead of leaving it under the first screen. */
export function ScrollTo({ id }: { id: string }) {
  useEffect(() => {
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [id]);
  return null;
}
