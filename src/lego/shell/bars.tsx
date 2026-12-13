"use client";

import { Fragment } from "react";
import Link from "next/link";
import { APP_LOGO, APP_NAME, APP_TAGLINE } from "@/lib/brand";
import { SETTINGS } from "@/lib/nav";
import { Icon } from "../icon";
import { useCan, useCurrentPlace, useMyPlaces, useShellData } from "./data";
import { usePlusItems } from "./plus-items";
import { iconOfPlace } from "./places";
import { useShellUi } from "./ui";

/** The number that waits for the owner, on the office (the mockup's «ناطر» colour; never red). Nothing is drawn for 0. */
function Count({ n }: { n: number }) {
  if (!n) return null;
  return (
    <b className="shl-bdg" role="img" aria-label={`${n} بانتظارك`}>
      {n > 99 ? "99+" : n}
    </b>
  );
}

/** The places of this person's role in the order of the bar, with the «＋» in the middle slot (when this role may start anything). */
function useBarItems() {
  const current = useCurrentPlace();
  const { inbox } = useShellData();
  const { places, more, settings } = useMyPlaces();
  // the «＋» opens the assistant and what can be started: it is drawn when the role has either
  const mayAsk = useCan("assistant.use");
  const canAdd = usePlusItems().length > 0 || mayAsk;
  // the «＋» is the middle slot; a bar with a single place has it after that place
  const middle = Math.ceil(places.length / 2);
  return { current, inbox, places, more, settings, canAdd, middle };
}

function PlaceLink({ href, label, ic, on, count }: { href: string; label: string; ic: string; on: boolean; count?: number }) {
  return (
    <Link href={href} className={`nv${on ? " on" : ""}`} aria-current={on ? "page" : undefined}>
      <Icon n={ic} />
      <span>{label}</span>
      {count ? <Count n={count} /> : null}
    </Link>
  );
}

/**
 * THE BOTTOM BAR (v7 · step 7): an icon over a name for the four places of every day — الرئيسية · النتائج · ＋ · الإعلانات · الأرقام — the open one on `.nv.on`. The «＋» is the middle slot (it opens the panel of what can be
 * started, and the assistant is its first line; it is not a place). The home carries the number of what waits for the owner. المهام · القواعد · الإعدادات are in the header's «⋯» (المزيد). From 900 px it gives way to the side bar.
 */
export function LegoBottomNav() {
  const { current, inbox, places, canAdd, middle } = useBarItems();
  const ui = useShellUi();
  const add = (
    <button type="button" className="nv add" aria-label="جديد" onClick={() => ui.open("plus")}>
      <span className="pl">
        <Icon n="plus" />
      </span>
    </button>
  );
  return (
    <nav id="nav" aria-label="الأماكن">
      {places.map((p, i) => (
        <Fragment key={p.key}>
          {canAdd && i === middle ? add : null}
          <PlaceLink href={p.href} label={p.label} ic={iconOfPlace(p.key)} on={p.key === current.key} count={p.key === "office" ? inbox : 0} />
        </Fragment>
      ))}
      {canAdd && middle >= places.length ? add : null}
    </nav>
  );
}

/**
 * THE SIDE BAR (from 900 px): the same bar upright — same icons, same names, same order, the «＋» in the middle as the mockup's ink button, the open place on `.nv.on` — with the mark on top, then المهام · القواعد, and the settings at the
 * bottom. Drawn only when the screen is wide (CSS), so a phone never has both.
 */
export function LegoSidebar() {
  const { current, inbox, places, more, settings, canAdd, middle } = useBarItems();
  const ui = useShellUi();
  const add = (
    <button type="button" className="btn" onClick={() => ui.open("plus")}>
      <Icon n="plus" />
      جديد
    </button>
  );
  return (
    <aside className="shl-side">
      <div className="shl-brand">
        {/* D223: the logo of Zaki Task — a picture, a full square rounded here */}
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed local file with its size written (the image optimizer is off) */}
        <img className="shl-mark" src={APP_LOGO} alt="" width={40} height={40} decoding="async" aria-hidden="true" />
        <div>
          <b>{APP_NAME}</b>
          <small>{APP_TAGLINE}</small>
        </div>
      </div>
      <nav aria-label="الأماكن" style={{ display: "contents" }}>
        {places.map((p, i) => (
          <Fragment key={p.key}>
            {canAdd && i === middle ? add : null}
            <PlaceLink href={p.href} label={p.label} ic={iconOfPlace(p.key)} on={p.key === current.key} count={p.key === "office" ? inbox : 0} />
          </Fragment>
        ))}
        {canAdd && middle >= places.length ? add : null}
        <span className="shl-grow" />
        {more.map((p) => (
          <PlaceLink key={p.key} href={p.href} label={p.label} ic={iconOfPlace(p.key)} on={p.key === current.key} />
        ))}
        {settings ? (
          <div className="shl-set">
            <PlaceLink href={SETTINGS.href} label={SETTINGS.label} ic={iconOfPlace("settings")} on={current.key === "settings"} />
          </div>
        ) : null}
      </nav>
    </aside>
  );
}
