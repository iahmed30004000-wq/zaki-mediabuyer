"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SETTINGS } from "@/lib/nav";
import { guideOf } from "@/lib/guide";
import { callJson } from "@/lib/call";
import { Icon } from "../icon";
import { useBell } from "./bell";
import { useCan, useCurrentPlace, useMyPlaces, useShellData } from "./data";
import { CONSULTANT_EVENT, SEARCH_EVENT, TOUR_EVENT } from "./events";
import { usePlusItems } from "./plus-items";
import { useSleepMode } from "./sleep-mode";
import { LegoSheet, useLegoToast } from "../sheets";
import { iconOfPlace } from "./places";
import { useShellUi } from "./ui";

/** The lamp of a notice → the mockup's icon: a stop is a warning, a question for him is a clock, the rest is news. */
const LAMP_ICON: Record<string, string> = { fail: "warning-octagon", wait: "clock", off: "bell" };

/** A line of the mockup's option list (`.opt` + `.oi`): the same shape for the «＋», the bell and the menu. */
function Opt({ ic, label, sub, onClick, href, red }: { ic: string; label: string; sub?: string | undefined; onClick?: () => void; href?: string | undefined; red?: boolean }) {
  const inner = (
    <>
      <span className="oi">
        <Icon n={ic} />
      </span>
      <span>
        {label}
        {sub ? <small>{sub}</small> : null}
      </span>
    </>
  );
  const cls = `opt${red ? " red" : ""}`;
  return href ? (
    <Link href={href} className={cls} onClick={onClick}>
      {inner}
    </Link>
  ) : (
    <button type="button" className={cls} onClick={onClick}>
      {inner}
    </button>
  );
}

/** «شو بدك تعمل؟»: what the «＋» can start (mockup `pickSheet`). Only what has a real screen, and only for the roles that hold its capability. */
function PlusPanel() {
  const ui = useShellUi();
  const items = usePlusItems();
  const mayAsk = useCan("assistant.use");
  return (
    <LegoSheet open title="شو بدك تعمل؟" onClose={ui.close}>
      <div className="opts">
        {/* the assistant's button is the middle of the bar, from every screen (step 7): it is the first line of the «＋» */}
        {mayAsk ? (
          <Opt
            ic="chat-circle-dots"
            label="اسأل المساعد"
            sub="اسأله أو خلّيه يجهّز لك شي"
            onClick={() => {
              ui.close();
              setTimeout(() => window.dispatchEvent(new Event(CONSULTANT_EVENT)), 0);
            }}
          />
        ) : null}
        {items.length === 0 && !mayAsk ? <p>ما في شي تبدأه من هون لدورك.</p> : null}
        {items.map((i) => (
          <Opt key={i.key} ic={i.ic} label={i.label} sub={i.hint} href={i.href} onClick={ui.close} />
        ))}
      </div>
    </LegoSheet>
  );
}

/** «الإشعارات»: the last 30 notices of the person, a lamp each, with «علّم الكل مقروء». Only reads and marks; it sends nothing. */
function BellPanel() {
  const ui = useShellUi();
  const b = useBell();
  return (
    <LegoSheet open title="الإشعارات" onClose={ui.close}>
      <div className="opts">
        {b.unread ? (
          <button type="button" className="btn w" disabled={b.marking} onClick={b.markAll}>
            <Icon n="check" />
            علّم الكل مقروء
          </button>
        ) : null}
        {b.markError ? <p>{b.markError}</p> : null}
        {b.isError ? <p>ما قدرنا نقرا الإشعارات — جرّب كمان شوي.</p> : null}
        {b.items && b.items.length === 0 ? <p>ما في إشعارات.</p> : null}
        {(b.items ?? []).map((n) => (
          <Opt key={n.id} ic={LAMP_ICON[n.lamp] ?? "bell"} label={n.title} sub={[n.body, n.when].filter(Boolean).join(" · ") || undefined} href={n.href ?? undefined} onClick={n.href ? ui.close : undefined} red={n.lamp === "fail"} />
        ))}
      </div>
    </LegoSheet>
  );
}

/** «شو هاي الصفحة؟»: what this page is, the next step and «فرجيني» (the guide of the place, src/lib/guide.ts). */
function HelpPanel() {
  const ui = useShellUi();
  const place = useCurrentPlace();
  const g = guideOf(place.key);
  return (
    <LegoSheet open title={place.label} onClose={ui.close}>
      <div className="opts">
        <p>
          <b>شو هاي الصفحة</b>
          <br />
          {g.what}
        </p>
        <p>
          <b>شو بعدها</b>
          <br />
          {g.next}
        </p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            ui.close();
            setTimeout(() => window.dispatchEvent(new CustomEvent(TOUR_EVENT, { detail: place.key })), 250);
          }}
        >
          <Icon n="play" />
          فرجيني
        </button>
        <Opt ic="books" label="الدليل والمصطلحات" href="/settings/advanced/guide" onClick={ui.close} />
      </div>
    </LegoSheet>
  );
}

/** «⋯» (المزيد): search · the assistant · صاحي/نايم (the owner's) · what this page is · المهام · القواعد · the settings · sign out. On a phone the three places of arranging are only here. */
function MenuPanel() {
  const ui = useShellUi();
  const router = useRouter();
  const say = useLegoToast();
  const mayAsk = useCan("assistant.use");
  const isOwner = useCan("owner_only");
  const { more, settings } = useMyPlaces();
  const { signedIn, roleLabel } = useShellData();
  const sleep = useSleepMode(isOwner, (m) => say(m));
  // the panel closes first, then the thing it opens (a box, the assistant) takes the screen
  const later = (fn: () => void) => () => {
    ui.close();
    setTimeout(fn, 0);
  };
  async function signOut() {
    ui.close();
    const r = await callJson("/api/auth/logout", { method: "POST", body: {} });
    if (!r.ok) return say(r.error ?? "ما قدرنا نطلّعك — جرّب كمان مرة");
    router.replace("/login");
    router.refresh();
  }
  return (
    <LegoSheet open title={roleLabel ?? "المزيد"} onClose={ui.close}>
      <div className="opts">
        <Opt ic="magnifying-glass" label="بحث" onClick={later(() => window.dispatchEvent(new Event(SEARCH_EVENT)))} />
        {mayAsk ? <Opt ic="chat-circle-dots" label="اسأل المساعد" onClick={later(() => window.dispatchEvent(new Event(CONSULTANT_EVENT)))} /> : null}
        {/* صاحي / نايم is the owner's switch (the same rule as the endpoint behind it); the line is not drawn until the state is read */}
        {isOwner && sleep.mode ? (
          <Opt ic="moon" label={sleep.mode === "awake" ? "صاحي — حوّل لنايم" : "نايم — حوّل لصاحي"} onClick={later(() => void sleep.flip())} />
        ) : null}
        <Opt ic="lightbulb" label="شو هاي الصفحة؟" onClick={() => ui.open("help")} />
        {more.map((p) => (
          <Opt key={p.key} ic={iconOfPlace(p.key)} label={p.label} sub={p.question} href={p.href} onClick={ui.close} />
        ))}
        {settings ? <Opt ic="faders" label={SETTINGS.label} href={SETTINGS.href} onClick={ui.close} /> : null}
        {signedIn ? <Opt ic="power" label="تسجيل الخروج" onClick={() => void signOut()} /> : null}
      </div>
    </LegoSheet>
  );
}

/** Whichever panel is open (one at a time). */
export function ShellPanels() {
  const { sheet } = useShellUi();
  if (sheet === "plus") return <PlusPanel />;
  if (sheet === "bell") return <BellPanel />;
  if (sheet === "menu") return <MenuPanel />;
  if (sheet === "help") return <HelpPanel />;
  return null;
}
