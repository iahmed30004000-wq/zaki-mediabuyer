/**
 * THE OFFICE'S DRAWING (mockup art.js · scene2.js): the character (a robot, or a person made of the Humaaans parts), the station a desk is drawn as (`stationSVG`), the small avatar (`av`), the clock and the walker
 * in the queue at the owner's door. PURE: strings of svg in, strings out — the screens put them in an `<svg dangerouslySetInnerHTML>` (the parts are the mockup's own, an icon name is a key of the sprite, a name is
 * escaped by React outside and by `esc` inside). Same numbers, same shapes, same ids as the mockup.
 * Differences from the mockup, all on purpose: nothing random (the blink delay comes from the name, so the server and the browser draw the same thing), the owner is the actor with `boss` (not the key `ahmad`),
 * and the clock reads the time of Amman, given by the caller.
 */
import { SPRITE_URL } from "../sprite-url";
import type { Actor, DeskStKey } from "../types";
import { HP } from "./humaaans";

export const esc = (s: unknown): string => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

/** The mockup's hash (index.html `hsh`): the same name always gives the same look. */
export const hsh = (s: string): number => {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
};

export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16,
    g = (n >> 8) & 255,
    b = n & 255;
  const t = k < 0 ? 0 : 255,
    a = Math.abs(k);
  r = Math.round(r + (t - r) * a);
  g = Math.round(g + (t - g) * a);
  b = Math.round(b + (t - b) * a);
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

// ───────────────────────────── the avatar (art.js `chrIn` / `av`) ─────────────────────────────

export type Mood = "" | "work" | "wait" | "bad";

/** The inside of the 64×64 face of an actor (art.js:5). `seed` sets the blink delay (the mockup counted up; the site derives it from the name). */
export function chrIn(a: Actor, mood: Mood, seed = 0): string {
  if (a.img) return `<g class="imgc${mood === "bad" ? " bad" : mood === "work" ? " work" : ""}"><image href="${esc(a.img)}" x="8" y="3" width="48" height="60" preserveAspectRatio="xMidYMax meet"/></g>`;
  const c = a.off ? "#9AA1B8" : a.c,
    d = shade(c, -0.3),
    l = shade(c, 0.58),
    dl = `style="animation-delay:-${((seed * 1.37) % 5).toFixed(2)}s"`;
  if (a.k === "person") {
    const eyes = `<g class="c-eyes c-dk" ${dl}><circle cx="25.5" cy="27" r="2.6"/><circle cx="38.5" cy="27" r="2.6"/></g>`;
    const mouth = mood === "bad" ? '<path d="M27 36.5q5-3.6 10 0" class="c-ln"/>' : '<path d="M26.5 33q5.5 5 11 0" class="c-ln"/>';
    return (
      `<path d="M8 70C8 54 19 47.5 32 47.5S56 54 56 70z" fill="${c}"/><circle cx="32" cy="27" r="18" fill="${l}"/>` +
      `<circle cx="20" cy="32.5" r="3.2" fill="${c}" opacity=".65"/><circle cx="44" cy="32.5" r="3.2" fill="${c}" opacity=".65"/>` +
      eyes +
      mouth +
      (a.boss ? '<path d="M19.5 13.5l5.5 6 7-9.5 7 9.5 5.5-6v11h-25z" fill="#FFC533" stroke="#B98200" stroke-width="1.7" stroke-linejoin="round"/>' : "")
    );
  }
  const lamp = mood === "bad" ? "#FF5A5F" : mood === "work" ? "#3DDC84" : mood === "wait" ? "#FFC533" : "#FFFFFF";
  let eyes = "";
  if (a.off) eyes = "";
  else if (mood === "bad") eyes = '<path d="M22.5 28.5l6 6m0-6l-6 6M35.5 28.5l6 6m0-6l-6 6" fill="none" stroke="#FF8A8D" stroke-width="2.6" stroke-linecap="round"/>';
  else eyes = `<g class="c-eyes" ${dl} fill="${mood === "work" ? "#8CF7CF" : "#FFFFFF"}"><circle cx="25.5" cy="31.5" r="3.7"/><circle cx="38.5" cy="31.5" r="3.7"/></g>`;
  return (
    `<rect x="16" y="52" width="32" height="20" rx="9" fill="${d}"/>` +
    `<path d="M32 9v7" stroke="${d}" stroke-width="3.2" stroke-linecap="round"/><circle cx="32" cy="7" r="4.2" fill="${lamp}" stroke="${d}" stroke-width="2.2"/>` +
    `<rect x="7" y="27" width="8" height="13" rx="4" fill="${d}"/><rect x="49" y="27" width="8" height="13" rx="4" fill="${d}"/>` +
    `<rect x="11" y="14" width="42" height="38" rx="14" fill="${c}"/><rect x="16.5" y="21.5" width="31" height="20" rx="10" fill="#1C2033"/>` +
    eyes +
    `<rect x="27" y="45" width="10" height="3" rx="1.5" fill="${d}"/>`
  );
}

// ───────────────────────────── the people (scene2.js, Humaaans · Pablo Stanley, CC BY 4.0) ─────────────────────────────

const SKN = [
  ["#D4A285", "#B58466"],
  ["#C38E6B", "#A47252"],
  ["#B28B67", "#997659"],
  ["#E2B596", "#C49478"],
  ["#8D5B3E", "#744A32"],
];
const SHR = [
  ["#FF4133", "#DB2721"],
  ["#2B44FF", "#1F28CF"],
  ["#2FB67C", "#23925F"],
  ["#FFB020", "#E0901A"],
  ["#8A5CF6", "#6D45D6"],
  ["#F25C8E", "#D14473"],
  ["#18A0B8", "#11829A"],
];
const HJB = ["#8991DC", "#89C5CC", "#E8A0BF", "#F2C14E", "#7FC8A9", "#C3A6FF", "#F09A8C"];
const recol = (s: string, m: Record<string, string>): string => s.replace(/#[0-9A-Fa-f]{6}/g, (c) => m[c.toUpperCase()] ?? c);

interface Look {
  head: string;
  torso: string;
  bottom: string;
  m: Record<string, string>;
}
/** scene2.js `look`: the head, the shirt and the trousers of a person, from his name; the boss is always the same man in dark clothes. */
export function look(key: string, a: Pick<Actor, "fem" | "boss">): Look {
  const h = hsh(key);
  if (a.boss) return { head: "ShortBeard", torso: "TurtleNeck", bottom: "BaggyPants", m: { "#B28B67": "#D9A587", "#997659": "#B98667", "#191847": "#17130F", "#FF4133": "#4A4D57", "#DB2721": "#3A3D46", "#2F3676": "#2A2D38", "#5C63AB": "#454A5E" } };
  const sk = SKN[h % SKN.length]!,
    sh = SHR[(h >> 2) % SHR.length]!,
    m: Record<string, string> = { "#B28B67": sk[0]!, "#997659": sk[1]! };
  const head = a.fem ? ["Hijab", "Hijab2"][(h >> 4) % 2]! : ["Short", "Short2", "Caesar", "Top", "ShortBeard"][(h >> 4) % 5]!;
  if (a.fem) {
    m["#8991DC"] = HJB[(h >> 6) % HJB.length]!;
    m["#89C5CC"] = HJB[(h >> 6) % HJB.length]!;
  }
  const torso = ["TurtleNeck", "LongSleeve", "Jacket2", "PointingForward"][(h >> 8) % 4]!;
  Object.assign(m, { "#FF4133": sh[0]!, "#DB2721": sh[1]!, "#AFB9C5": sh[0]!, "#C5CFD6": sh[1]!, "#1F28CF": sh[1]!, "#2026A2": shade(sh[1]!, -0.15) });
  const bottom = ["SkinnyJeans", "SweatPants", "BaggyPants"][(h >> 10) % 3]!;
  return { head, torso, bottom, m };
}

/**
 * The Humaaans parts come from a design tool that named every layer (`id="Head"`, `id="Skin"`…), and the page draws many people: the same id would sit in the page dozens of times (an id must be unique, and a screen reader
 * reads the duplicates as an error). Nothing in the drawing or the stylesheet uses those names, so they go; the one mask the hijab uses (`mask-2` over `path-1`) is the only id something points at, so it gets the person's own suffix.
 */
export function unid(svg: string, key: string): string {
  const sfx = hsh(key).toString(36);
  const refs = new Set([...svg.matchAll(/(?:url\(#|href="#)([^)"]+)/g)].map((m) => m[1]!));
  return svg
    .replace(/ id="([^"]*)"/g, (m, id: string) => (refs.has(id) ? ` id="${id}-${sfx}"` : ""))
    .replace(/(url\(#|href="#)([^)"]+)/g, (_m, a: string, id: string) => `${a}${id}-${sfx}`);
}

const HC = new Map<string, string>();
function human(key: string, a: Pick<Actor, "fem" | "boss">, pose: "sit" | "stand" | "walk"): string {
  const ck = `${key}|${a.fem ? 1 : 0}${a.boss ? 1 : 0}|${pose}`;
  const hit = HC.get(ck);
  if (hit) return hit;
  const L = look(key, a),
    m = L.m,
    bm = Object.assign({}, m);
  ["#FF4133", "#DB2721", "#AFB9C5", "#1F28CF", "#2026A2"].forEach((c) => delete bm[c]);
  bm["#C5CFD6"] = "#C5CFD6";
  const bot = pose === "walk" ? "standing/SkinnyJeansWalk" : pose === "stand" ? "standing/SkinnyJeans" : "sitting/" + L.bottom;
  const r = `<g class="hd" transform="translate(82,0)"><g class="hd-i">${recol(HP["head/" + L.head] ?? "", m)}</g></g><g transform="translate(0,187)">${recol(HP[bot] ?? "", bm)}</g><g class="tso" transform="translate(22,82)">${recol(HP["torso/" + L.torso] ?? "", m)}</g>`;
  const u = unid(r, key);
  HC.set(ck, u);
  return u;
}

/** scene2.js `robot`: an agent — the picture the owner chose, or the drawn robot. */
function robot(a: Actor, mood: Mood, stand: boolean): string {
  if (a.img) return `<g class="imgc${mood === "bad" ? " bad" : mood === "work" ? " work" : ""}"><image href="${esc(a.img)}" x="-14" y="34" width="284" height="366" preserveAspectRatio="xMidYMax meet"/></g>`;
  const c = a.off ? "#AEB4C6" : a.c,
    cd = shade(c, -0.3),
    cl = shade(c, 0.35);
  const glow = mood === "work" ? "#5CFFC2" : mood === "wait" ? "#FFD15C" : mood === "bad" ? "#FF5A5F" : "#E8F4FF";
  const legs = stand
    ? `<rect x="98" y="300" width="26" height="92" rx="12" fill="${cd}"/><rect x="132" y="300" width="26" height="92" rx="12" fill="${shade(cd, -0.15)}"/><rect x="92" y="384" width="40" height="14" rx="7" fill="#2A2F48"/><rect x="128" y="384" width="40" height="14" rx="7" fill="#2A2F48"/>`
    : `<path d="M76 318h92l-10 72H86Z" fill="#C5CFD6"/><path d="M96 292h118a14 14 0 0 1 14 14v8H96Z" fill="${cd}"/><rect x="204" y="300" width="26" height="86" rx="12" fill="${cd}"/><rect x="198" y="378" width="46" height="16" rx="8" fill="#2A2F48"/>`;
  const arm = stand
    ? `<rect x="150" y="188" width="22" height="92" rx="11" fill="${cd}" transform="rotate(-8 161 194)"/><circle cx="170" cy="284" r="12" fill="${cd}"/>`
    : `<path d="M150 190L276 196" stroke="${cd}" stroke-width="22" stroke-linecap="round" class="tso"/><circle cx="284" cy="198" r="12" fill="${cd}" class="tso"/>`;
  return (
    legs +
    `<g class="tso"><rect x="80" y="156" width="96" height="146" rx="44" fill="${c}"/><path d="M96 180q30-16 64 0" stroke="${cl}" stroke-width="7" fill="none" stroke-linecap="round" opacity=".6"/><circle cx="128" cy="236" r="12" fill="${glow}" opacity=".9"/></g>${arm}
<rect x="118" y="138" width="22" height="22" rx="6" fill="${shade(c, -0.45)}"/>
<g class="hd"><g class="hd-i"><path d="M128 64V34" stroke="${cd}" stroke-width="6" stroke-linecap="round"/><circle cx="128" cy="28" r="10" fill="${glow}" class="${mood === "bad" ? "blinkfast" : "blink"}"/><circle cx="128" cy="28" r="18" fill="${glow}" opacity=".2"/>
<rect x="84" y="60" width="108" height="86" rx="34" fill="${c}"/><path d="M98 76q40-18 80 0" stroke="${cl}" stroke-width="8" fill="none" stroke-linecap="round" opacity=".65"/>
<rect x="122" y="84" width="76" height="42" rx="21" fill="#1A1E33"/>${a.off ? "" : mood === "bad" ? `<path d="M150 96l12 12m0-12l-12 12M174 96l12 12m0-12l-12 12" stroke="${glow}" stroke-width="5" stroke-linecap="round"/>` : `<g class="c-eyes"><rect x="150" y="96" width="12" height="${mood === "wait" ? 6 : 14}" rx="6" fill="${glow}"/><rect x="174" y="96" width="12" height="${mood === "wait" ? 6 : 14}" rx="6" fill="${glow}"/></g>`}
<rect x="74" y="88" width="14" height="30" rx="7" fill="${cd}"/></g></g>`
  );
}

/** scene2.js `figureH`. */
export function figureH(key: string, a: Actor, mood: Mood, pose?: "sit" | "stand" | "walk"): string {
  return a.k === "person" ? `<g transform="translate(40,24)">${human(key, a, pose ?? "sit")}</g>` : robot(a, mood, pose === "stand" || pose === "walk");
}

// ───────────────────────────── the station of a desk (scene2.js `stationSVG`) ─────────────────────────────

/** What a station needs to know about the desk: its state and the name of the sprite icon of the piece he is on (a key of the sprite, or null). */
export interface StationState {
  s: DeskStKey;
  icon: string | null;
}

const SCR: Record<DeskStKey, string> = { work: "#2FD27E", wait: "#FFC533", bad: "#FF4F55", idle: "#5B6B9C", off: "#2A2F48" };

/** The class, the viewBox and the inside of the station's `<svg>` (React puts the inside with `dangerouslySetInnerHTML`). */
export function stationSVG(key: string, a: Actor, st: StationState): { className: string; viewBox: string; inner: string } {
  const s = st.s,
    off = s === "off",
    mood: Mood = s === "work" ? "work" : s === "bad" ? "bad" : s === "wait" ? "wait" : "",
    scr = SCR[s],
    hh = hsh(key);
  let g = `<ellipse cx="240" cy="398" rx="215" ry="12" class="gnd"/>`;
  g += `<rect x="262" y="222" width="9" height="176" rx="3" fill="#B9C3CE"/><rect x="462" y="222" width="9" height="176" rx="3" fill="#B9C3CE"/><rect x="394" y="226" width="56" height="74" rx="6" fill="#DDE3E9"/><rect x="416" y="244" width="14" height="4" rx="2" fill="#B9C3CE"/>`;
  if (off) g += `<path d="M76 318h92l-10 72H86Z" fill="#C5CFD6" opacity=".8"/>`;
  else g += `<g class="fig">${figureH(key, a, mood)}</g>`;
  g += `<rect x="248" y="208" width="232" height="16" rx="6" fill="#E4E9EF"/><rect x="248" y="220" width="232" height="4" fill="#C9D2DC"/>`;
  g += `<rect x="370" y="168" width="12" height="42" fill="#2A2F48"/><rect x="344" y="202" width="64" height="8" rx="4" fill="#2A2F48"/>`;
  g += `<rect x="316" y="92" width="124" height="84" rx="10" fill="#2A2F48"/><rect x="323" y="99" width="110" height="70" rx="5" fill="${scr}" class="scr"/>`;
  if (s === "work") g += `<g class="code" fill="#fff" opacity=".85"><rect x="333" y="110" width="44" height="6" rx="3"/><rect x="333" y="124" width="70" height="6" rx="3"/><rect x="345" y="138" width="50" height="6" rx="3"/><rect x="333" y="152" width="30" height="6" rx="3"/></g>`;
  if (s === "wait") g += `<g fill="#7A5200"><rect x="352" y="118" width="52" height="8" rx="4"/><rect x="352" y="134" width="34" height="8" rx="4"/></g>`;
  if (s === "bad") g += `<path d="M378 112v26m0 12v1" stroke="#fff" stroke-width="10" stroke-linecap="round"/>`;
  if (s === "idle") g += `<circle cx="378" cy="134" r="16" fill="#fff" opacity=".25"/>`;
  g += `<rect x="436" y="180" width="26" height="30" rx="7" fill="#fff" stroke="#DDE3E9" stroke-width="2"/><rect x="436" y="188" width="26" height="7" fill="${a.c}"/><path d="M462 188q12 6 0 14" stroke="#DDE3E9" stroke-width="5" fill="none"/>`;
  if (s === "idle" || s === "work") g += `<path d="M444 172q-8-10 0-20t0-20M454 172q-8-10 0-20" stroke="#B9C3CE" stroke-width="4" fill="none" stroke-linecap="round" class="steam"/>`;
  if (hh % 3 === 1) g += `<g transform="translate(268 150)"><path d="M6 58h28l-4-22H10Z" fill="#E59A6A"/><path d="M20 36C6 24 4 8 12-2M20 36c12-10 16-24 8-36M20 36c0-14 2-26 6-34" stroke="#36A26A" stroke-width="7" fill="none" stroke-linecap="round"/></g>`;
  if (!off && (s === "work" || s === "wait" || s === "bad")) {
    const bx = 190,
      by = -66;
    const inner =
      s === "work"
        ? st.icon
          ? `<use href="${SPRITE_URL}#i-${esc(st.icon)}" x="${bx + 14}" y="${by + 10}" width="30" height="30" fill="#1C2033"/><g class="dots"><circle cx="${bx + 60}" cy="${by + 25}" r="5"/><circle cx="${bx + 76}" cy="${by + 25}" r="5"/><circle cx="${bx + 92}" cy="${by + 25}" r="5"/></g>`
          : ""
        : s === "wait"
          ? `<g class="hg" style="transform-origin:${bx + 29}px ${by + 25}px"><path d="M${bx + 16} ${by + 10}h26M${bx + 16} ${by + 40}h26M${bx + 19} ${by + 10}q0 13 10 15q-10 2-10 15M${bx + 39} ${by + 10}q0 13-10 15q10 2 10 15" stroke="#7A5200" stroke-width="4.5" fill="none" stroke-linecap="round"/></g>`
          : `<path d="M${bx + 33} ${by + 8}l-12 20h12l-5 15 17-22h-12l5-13Z" fill="#fff"/>`;
    const bw = s === "work" && st.icon ? 110 : 58,
      bf = s === "bad" ? "#E0383B" : s === "wait" ? "#FFC533" : "#fff";
    g += `<g class="bub"><g transform="translate(${bx} ${by}) scale(1.35) translate(${-bx} ${-by})"><rect x="${bx}" y="${by}" width="${bw}" height="50" rx="25" fill="${bf}" class="bub-b"/><path d="M${bx + 14} ${by + 46}l-14 18 30-12Z" fill="${bf}"/>${inner}</g></g>`;
  }
  return { className: `stn s-${s}`, viewBox: "0 -70 490 480", inner: g };
}

/** scene2.js `queueH`'s drawing: the person at the owner's door with the gold card (the hand icon). */
export function queueSVG(key: string, a: Actor): { viewBox: string; inner: string } {
  return {
    viewBox: "0 -40 380 520",
    inner: `<ellipse cx="170" cy="472" rx="110" ry="10" class="gnd"/><g class="walker">${figureH(key, a, "wait", "stand")}</g><g class="qcard"><rect x="230" y="-30" width="120" height="70" rx="16" fill="#FFC533"/><use href="${SPRITE_URL}#i-hand-palm" x="266" y="-17" width="46" height="46" fill="#2A1F00"/></g>`,
  };
}

// ───────────────────────────── the clock (art.js `clockArt`) ─────────────────────────────

/** The hands of the clock at a time (the caller gives the hour and the minute of Amman). */
export function clockAngles(h: number, m: number): { ha: number; ma: number } {
  return { ha: ((h % 12) + m / 60) * 30, ma: m * 6 };
}

/** The hour and the minute in Amman at an instant (never the phone's own zone: the office is in Amman). */
export function ammanHM(at: Date): { h: number; m: number } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { h: n("hour") % 24, m: n("minute") };
}
