"use client";

import { useEffect, useState } from "react";
import { ammanHM, clockAngles } from "./art";

/** art.js `clockArt`: the wall clock of the header. It shows the REAL time of Amman: it starts from the time the server gave (`at`, so the first paint is the same on the server and in the browser) and then follows the real clock every 20 seconds. */
export function OfficeClock({ at }: { at: string }) {
  const [t, setT] = useState(() => ammanHM(new Date(at)));
  useEffect(() => {
    const tick = () => setT(ammanHM(new Date()));
    tick();
    const id = window.setInterval(tick, 20_000);
    return () => window.clearInterval(id);
  }, []);
  const { ha, ma } = clockAngles(t.h, t.m);
  return (
    <svg className="clk" viewBox="0 0 48 48" role="img" aria-label={`الساعة ${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")}`}>
      <circle cx="24" cy="24" r="21" className="k-f" />
      <path d="M24 24V13" className="k-h" transform={`rotate(${ha} 24 24)`} />
      <path d="M24 24V8.5" className="k-m" transform={`rotate(${ma} 24 24)`} />
      <circle cx="24" cy="24" r="2.4" className="k-d" />
    </svg>
  );
}
