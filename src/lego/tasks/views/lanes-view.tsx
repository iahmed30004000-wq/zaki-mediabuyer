"use client";

import Link from "next/link";
import { Icon } from "../../icon";
import type { Mood } from "../../types";
import { Av } from "../av";
import { pillOf, tks } from "../pill";
import type { TasksMapped } from "../types";
import { buildLanes, NOBODY } from "./lanes";

/**
 * «حسب المسؤول»: a lane for each doer — Claude, Muse, the people of the team, the owner (the approvals are his) — with the avatar the cards use, how many tasks it carries, and how many go or wait right now. A lane lists its tasks in
 * short rows (the icon, the name, when it starts, the state pill); a doer with nothing says so, calmly. The avatar's mood is the REAL state of its lane: working while a task goes, red while one needs somebody.
 */
export function LanesView({ data, q }: { data: TasksMapped; q: string }) {
  const lanes = buildLanes(data, q);
  if (!lanes.some((l) => l.rows.length)) return <p className="note">ما في مهمة بهالاسم.</p>;
  return (
    <div className="tkv-lanes">
      {lanes.map((l) => {
        const a = l.actor;
        const mood: Mood = l.stuck ? "bad" : l.run ? "work" : "";
        const name = l.key === NOBODY ? "بلا مسؤول" : (a?.n ?? l.key);
        const calm = a?.k === "person" ? "ما إله مهام هلق." : "ما إلها مهام هلق.";
        const sub = [l.rows.length ? tks(l.rows.length) : calm, l.run ? `${l.run} شغّالة هلق` : null, l.decision ? `${l.decision} بانتظار قرارك` : null, l.stuck ? `${l.stuck} بدها حدا` : null].filter(Boolean).join(" · ");
        return (
          <section key={l.key} className={`tkv-lane${l.rows.length ? "" : " nil"}`} data-doer={l.key}>
            <header className="tkv-lh">
              {a ? (
                <Av a={a} mood={mood} />
              ) : (
                <span className="tkv-lav" aria-hidden="true">
                  <Icon n="hand" />
                </span>
              )}
              <div className="tkv-lt">
                <h3>{name}</h3>
                {sub ? <p>{sub}</p> : null}
              </div>
            </header>
            {l.rows.length ? (
              <ul className="tkv-rows">
                {l.rows.map(({ t, x }) => {
                  const pill = pillOf(t, x, data.A);
                  return (
                    <li key={t.id}>
                      <Link href={x.href} className={`tkv-rw${t.on ? "" : " offc"}`} data-id={t.id}>
                        <span className="tic">
                          <Icon n={t.ic} />
                        </span>
                        <span className="tkv-rt">
                          <b>{t.n}</b>
                          <small>{x.trigText}</small>
                        </span>
                        <span className={pill.cls}>{pill.text}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
