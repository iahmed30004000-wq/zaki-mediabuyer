import type { Actor, Mood } from "../types";

/**
 * THE CHARACTER (mockup art.js `av(a, mood)` / `chrIn`): the drawn person or robot that stands for an actor — a head and shoulders for a person (a crown for the owner), a rounded bot with a lamp on top for an agent, the lamp and the eyes
 * following the mood (`work` green · `wait` gold · `bad` red cross eyes). An actor with a picture (`img`) shows it. Same shapes and classes as the mockup (`.av`, `.c-eyes`, `.imgc`); nothing here is a timer — a mood is only ever the real state.
 */
function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const t = k < 0 ? 0 : 255;
  const a = Math.abs(k);
  r = Math.round(r + (t - r) * a);
  g = Math.round(g + (t - g) * a);
  b = Math.round(b + (t - b) * a);
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

/** A steady delay for the blink of this actor (the mockup counts a global; a sum of the name keeps it the same on the server and in the browser). */
const delayOf = (a: Actor): string => `-${(([...a.n].reduce((s, ch) => s + ch.charCodeAt(0), 0) * 1.37) % 5).toFixed(2)}s`;

function Chr({ a, mood }: { a: Actor; mood: Mood }) {
  if (a.img) return (
    <g className={`imgc${mood === "bad" ? " bad" : mood === "work" ? " work" : ""}`}>
      <image href={a.img} x="8" y="3" width="48" height="60" preserveAspectRatio="xMidYMax meet" />
    </g>
  );
  const c = a.off ? "#9AA1B8" : a.c;
  const d = shade(c, -0.3);
  const l = shade(c, 0.58);
  const dl = { animationDelay: delayOf(a) };
  if (a.k === "person") {
    return (
      <>
        <path d="M8 70C8 54 19 47.5 32 47.5S56 54 56 70z" fill={c} />
        <circle cx="32" cy="27" r="18" fill={l} />
        <circle cx="20" cy="32.5" r="3.2" fill={c} opacity=".65" />
        <circle cx="44" cy="32.5" r="3.2" fill={c} opacity=".65" />
        <g className="c-eyes c-dk" style={dl}>
          <circle cx="25.5" cy="27" r="2.6" />
          <circle cx="38.5" cy="27" r="2.6" />
        </g>
        {mood === "bad" ? <path d="M27 36.5q5-3.6 10 0" className="c-ln" /> : <path d="M26.5 33q5.5 5 11 0" className="c-ln" />}
        {a.boss ? <path d="M19.5 13.5l5.5 6 7-9.5 7 9.5 5.5-6v11h-25z" fill="#FFC533" stroke="#B98200" strokeWidth="1.7" strokeLinejoin="round" /> : null}
      </>
    );
  }
  const lamp = mood === "bad" ? "#FF5A5F" : mood === "work" ? "#3DDC84" : mood === "wait" ? "#FFC533" : "#FFFFFF";
  return (
    <>
      <rect x="16" y="52" width="32" height="20" rx="9" fill={d} />
      <path d="M32 9v7" stroke={d} strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="32" cy="7" r="4.2" fill={lamp} stroke={d} strokeWidth="2.2" />
      <rect x="7" y="27" width="8" height="13" rx="4" fill={d} />
      <rect x="49" y="27" width="8" height="13" rx="4" fill={d} />
      <rect x="11" y="14" width="42" height="38" rx="14" fill={c} />
      <rect x="16.5" y="21.5" width="31" height="20" rx="10" fill="#1C2033" />
      {a.off ? null : mood === "bad" ? (
        <path d="M22.5 28.5l6 6m0-6l-6 6M35.5 28.5l6 6m0-6l-6 6" fill="none" stroke="#FF8A8D" strokeWidth="2.6" strokeLinecap="round" />
      ) : (
        <g className="c-eyes" style={dl} fill={mood === "work" ? "#8CF7CF" : "#FFFFFF"}>
          <circle cx="25.5" cy="31.5" r="3.7" />
          <circle cx="38.5" cy="31.5" r="3.7" />
        </g>
      )}
      <rect x="27" y="45" width="10" height="3" rx="1.5" fill={d} />
    </>
  );
}

export function Av({ a, mood = "" }: { a: Actor; mood?: Mood }) {
  return (
    <svg className="av" viewBox="0 0 64 64" aria-hidden="true">
      <Chr a={a} mood={mood} />
    </svg>
  );
}
