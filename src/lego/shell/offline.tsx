"use client";

import { SPRITE_URL } from "../sprite-url";
import { useEffect, useState } from "react";

/** True while the browser says it is offline (the real state: the browser's own online / offline events). */
function useOffline(): boolean {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const sync = () => setOff(typeof navigator !== "undefined" && navigator.onLine === false);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  return off;
}

/** A line at the top of the page while there is no internet (spec 18.5: what was opened before stays; approvals and the full stop need the net). Nothing is drawn while online. */
export function OfflineNote() {
  if (!useOffline()) return null;
  return (
    <p role="status" className="shl-off">
      <svg className="i" aria-hidden="true" style={{ width: "1.2em", height: "1.2em", fill: "currentColor" }}>
        <use href={`${SPRITE_URL}#i-warning`} />
      </svg>
      ما في نت هلأ — اللي فتحته قبل بيضل ظاهر، والموافقات والإيقاف بدهم نت.
    </p>
  );
}
