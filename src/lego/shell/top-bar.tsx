"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "../icon";
import { useBell } from "./bell";
import { useCurrentPlace } from "./data";
import { CLOCK_ROOTS, iconOfPlace } from "./places";
import { useShellUi } from "./ui";

/** The site's clock is Amman's (the office wall and every time on the site use it), whatever the device says. */
const AMMAN = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", ...opts });

/** The real time in Amman, to the minute (drawn only once the page is in the browser, so the server and the browser never disagree). Before that: «—». */
export function useClock(): { day: string; time: string } | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!now) return null;
  return { day: AMMAN({ weekday: "long" }).format(now), time: AMMAN({ hour: "2-digit", minute: "2-digit", hour12: false }).format(now) };
}

/**
 * THE HEADER (mockup `topH` + `#top`): the place's mark (`.tic`) and its name, then the buttons (`.ib`) — the full stop (the owner's, with its two confirmations), the bell with the number not read yet,
 * and «⋯» (search · the assistant · صاحي/نايم · what this page is · the settings · sign out). Under the name: the one question of the place, or — on the three screens that carry their own big title —
 * the day and the time.
 */
export function LegoTopBar({ stop, country }: { stop?: ReactNode; country?: ReactNode }) {
  const place = useCurrentPlace();
  const pathname = usePathname() ?? "/";
  const { unread } = useBell();
  const ui = useShellUi();
  const clock = useClock();
  const onRoot = CLOCK_ROOTS.includes(pathname);
  return (
    <header id="top">
      <div className="shl-top-in">
        <div className="shl-ttl">
          <span className="tic">
            <Icon n={iconOfPlace(place.key)} />
          </span>
          <div>
            <h1>{place.title}</h1>
            {onRoot ? (
              <p className="shl-sub">
                {clock ? (
                  <>
                    {clock.day} · <span className="shl-clock">{clock.time}</span>
                  </>
                ) : (
                  "—"
                )}
              </p>
            ) : (
              <p className="shl-sub">{place.question}</p>
            )}
          </div>
        </div>
        <div className="shl-acts">
          {country ? <span className="shl-country">{country}</span> : null}
          {stop ? <span className="shl-stop">{stop}</span> : null}
          <button type="button" className="ib" aria-label={unread ? `الإشعارات — ${unread} ما انقرت` : "الإشعارات"} onClick={() => ui.open("bell")}>
            <Icon n="bell" />
            {unread ? <b className="shl-bdg" aria-hidden="true">{unread > 99 ? "99+" : unread}</b> : null}
          </button>
          <button type="button" className="ib" aria-label="المزيد" onClick={() => ui.open("menu")}>
            <Icon n="dots-three" />
          </button>
        </div>
      </div>
    </header>
  );
}
