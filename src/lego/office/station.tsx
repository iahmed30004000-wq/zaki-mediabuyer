import { Icon } from "../icon";
import type { Actor, DeskStKey } from "../types";
import { chrIn, hsh, queueSVG, stationSVG, type Mood } from "./art";

/** The station's `<svg>` (scene2.js `stationSVG`): drawn from the actor and his state; the parts are the mockup's own. */
export function StationArt({ k, a, s, icon }: { k: string; a: Actor; s: DeskStKey; icon: string | null }) {
  const g = stationSVG(k, a, { s, icon });
  return <svg className={g.className} viewBox={g.viewBox} aria-hidden="true" dangerouslySetInnerHTML={{ __html: g.inner }} />;
}

/** scene2.js `stationH`: a desk as a station — the picture, his name (with the red plug when a link of his is cut but he still works), and what he is doing. */
export function Station({ k, a, s, line, icon, plug, onTap }: { k: string; a: Actor; s: DeskStKey; line: string; icon: string | null; plug: boolean; onTap: () => void }) {
  return (
    <button type="button" className={`st2 s-${s}`} onClick={onTap}>
      <StationArt k={k} a={a} s={s} icon={icon} />
      <span className="st2-n">
        {a.n}
        {plug ? (
          <>
            {" "}
            <i className="plug">
              <Icon n="plugs" />
            </i>
          </>
        ) : null}
      </span>
      <span className="st2-s">{line}</span>
    </button>
  );
}

/** art.js `av`: the small round face (the sheet's header, the lists). */
export function Av({ k, a, mood = "" }: { k: string; a: Actor; mood?: Mood }) {
  return <svg className="av" viewBox="0 0 64 64" aria-hidden="true" dangerouslySetInnerHTML={{ __html: chrIn(a, mood, hsh(k) % 5) }} />;
}

/** scene2.js `queueH`: one person waiting at the owner's door with the gold card; a tap opens his decision. */
export function QueueFigure({ k, a, label, who, index, onTap }: { k: string; a: Actor; label: string; who: string; index: number; onTap: () => void }) {
  const g = queueSVG(k, a);
  return (
    <button type="button" className="qp" aria-label={label} style={{ animationDelay: `-${index * 0.4}s` }} onClick={onTap}>
      <svg viewBox={g.viewBox} aria-hidden="true" dangerouslySetInnerHTML={{ __html: g.inner }} />
      <span>{who}</span>
    </button>
  );
}
