/**
 * DEV-ONLY (the parity harness, `/dev/parity/*`). The mockup's office (data.js `A0` actors, `LK0` links, `S` systems; the desks' lines are what `deskSt` (app.js:106) wrote for the seed tasks at load) in the SHAPES the
 * office screen reads (`OfficeView`, `InboxItem`, `WorldSnapshot`), so `mapOffice` and the real screen draw it. Every name and sentence is the mockup's own.
 */
import type { DeskView, OfficeView } from "@/core/office";
import type { InboxItem } from "@/core/inbox";
import type { WorldDeskView, WorldSnapshot, WorldSystemView } from "@/core/world";
import { PARITY_NOW } from "./time";

type Over = Partial<DeskView> & { key: string; name: string; line: string };

const desk = (o: Over): DeskView => ({
  kind: "agent",
  team: null,
  tone: 1,
  state: "ready",
  work: null,
  pending: null,
  cut: false,
  cutFrom: [],
  reach: [],
  carries: [],
  queued: 0,
  tasks: 0,
  inactive: false,
  silent: false,
  lastSeenAt: PARITY_NOW,
  deskOrder: null,
  ...o,
});

const work = (jobKey: string, jobName: string, sentence: string, icon: string, system: string | null) => ({ jobKey, jobName, nodeId: null, sentence, icon, system, blocked: null });

/** data.js:41 `A0[k].c`: the colour of each character (the site's tones are only six). */
const COLOR: Record<string, string> = {
  site: "#8A9BBD", claude: "#FF9A52", muse: "#35C9A8", n8n: "#FF7A8A", gpt: "#5FD0A0", gemini: "#7AA7FF", hermes: "#9AA1B8", grok: "#9AA1B8",
  ahmad: "#FFC533", abeer: "#F58FB9", salwa: "#B79BFF", manar: "#6FCBF5", aya: "#7FDB9A", shaimaa: "#FFB38A", laith: "#7AA7FF", omm: "#E3A6E8", mkour: "#8FDDC6", abdullah: "#F2C66D", mustafa: "#A9B8FF",
};
const painted = (d: DeskView): DeskView => ({ ...d, color: COLOR[d.key] ?? "#9AA1B8" });

/** data.js:41 `A0` in the order of the mockup's office (the agents, then the team); `state`/`line` as `deskSt` wrote them at load. */
const AGENTS: DeskView[] = ([
  desk({ key: "site", name: "الموقع", tone: 4, line: "جاهز، عليه 28 قطعة", tasks: 7 }),
  desk({ key: "claude", name: "Claude", tone: 1, state: "working", line: "عم يقرا بـمدير الإعلانات", work: work("t3", "جولة الليل للحملات", "اقرا صرف وطلبات آخر 3 أيام من مدير الإعلانات", "BookOpen", "meta"), carries: [{ key: "t3", name: "جولة الليل للحملات" }, { key: "t4", name: "جمع الفيديوهات للبنك" }] }),
  desk({
    key: "muse",
    name: "ميوز",
    tone: 2,
    state: "working",
    line: "عم يشتغل على: جهّز بلوكات الموظفين",
    cut: true,
    cutFrom: [{ system: "fbg", name: "جروبات فيسبوك", note: "الجلسة طالعة، بدها تسجيل دخول منك", checkedAt: null }],
    work: work("t6", "تقرير آخر اليوم", "اطلب من ميوز: جهّز بلوكات الموظفين", "MessageCircleQuestion", null),
  }),
  desk({ key: "n8n", name: "n8n", tone: 3, line: "جاهز" }),
  desk({ key: "gpt", name: "ChatGPT", tone: 2, line: "جاهز، عليه قطعة وحدة" }),
  desk({ key: "gemini", name: "Gemini", tone: 4, line: "جاهز، عليه قطعة وحدة" }),
  desk({ key: "hermes", name: "هيرمز", tone: 5, state: "off", inactive: true, line: "موقوف من 23/11" }),
  desk({ key: "grok", name: "بوت جروك", tone: 5, state: "off", inactive: true, line: "موقوف" }),
]).map(painted);

const person = (key: string, name: string, team: string, line: string, over: Partial<DeskView> = {}): DeskView => desk({ key, name, kind: "person", team, tone: 5, line, ...over });

const PEOPLE: DeskView[] = ([
  person("abeer", "عبير", "confirm", "ما في شغل هلق", { tone: 5 }),
  person("salwa", "سلوى", "confirm", "ما في شغل هلق", { tone: 6 }),
  person("manar", "منار", "shipping", "إلها قطعة وحدة بالمهام", { tone: 4, tasks: 1 }),
  person("aya", "آية", "office", "عندها شغل ناطر", { tone: 2, state: "waiting", work: work("t5", "دورة طلبات أبو طلال", "سلّم لآية واستنّى «تم»", "Handshake", null) }),
  person("shaimaa", "شيماء", "shipping", "إلها قطعة وحدة بالمهام", { tone: 1, tasks: 1 }),
  person("laith", "ليث", "video", "ما في شغل هلق", { tone: 4 }),
  person("omm", "أم أحمد", "video", "ما في شغل هلق", { tone: 6 }),
  person("mkour", "محمد كور", "tech", "ما في شغل هلق", { tone: 2 }),
  person("abdullah", "عبدالله", "ops", "ما في شغل هلق", { tone: 1 }),
  person("mustafa", "مصطفى", "office", "ما في شغل هلق", { tone: 4 }),
]).map(painted);

const BOSS: DeskView = painted(desk({ key: "ahmad", name: "أحمد", kind: "owner", tone: 1, state: "waiting", line: "بانتظار قرارك" }));

export const FIXTURE_OFFICE: OfficeView = {
  at: PARITY_NOW,
  rooms: [
    { key: "agents", name: "الوكلاء", kind: "agents", columns: 2, desks: AGENTS },
    { key: "team", name: "الفريق", kind: "team", columns: 3, desks: [BOSS, ...PEOPLE] },
  ],
  counters: { working: 2, waiting: 2, cut: 1 },
  deciding: 1,
  total: AGENTS.length + PEOPLE.length + 1,
  big: false,
};

/** data.js:12 `S`: the systems the map draws (their rooms). The map itself is not compared (see docs/lego/shots/PARITY/NOTES.md). */
const SYSTEMS: WorldSystemView[] = [
  ["oms", "الـOMS", "Receipt", "#F5A623"],
  ["ws", "الورك سبيس", "MessagesSquare", "#5B6CFF"],
  ["pages", "صفحات ذكي", "LayoutTemplate", "#35C9A8"],
  ["replies", "نظام الردود", "MessageCircleQuestion", "#9B7BFF"],
  ["bank", "بنك الفيديوهات", "Film", "#F58FB9"],
  ["mb", "الميديا باير", "Megaphone", "#3B8BFF"],
  ["meta", "مدير الإعلانات", "Megaphone", "#2F6BFF"],
  ["sheet", "Google Sheets", "Sheet", "#1FA552"],
  ["drive", "Google Drive", "FolderTree", "#F2C66D"],
  ["gmail", "Gmail", "Mail", "#E0383B"],
].map(([key, name, icon, color]) => ({ key: key!, name: name!, icon: icon!, color: color!, logoUrl: null }));

const wd = (d: DeskView, o: Partial<WorldDeskView> = {}): WorldDeskView => ({
  key: d.key,
  name: d.name,
  kind: d.kind,
  tone: d.tone,
  preset: null,
  avatarUrl: null,
  logoUrl: null,
  fem: false,
  off: d.inactive,
  at: null,
  blocked: false,
  line: d.line,
  icon: null,
  ...o,
});

const FEM = new Set(["abeer", "salwa", "manar", "aya", "shaimaa", "omm"]);
const IMG: Record<string, string> = { claude: "/world/chars/claude.webp", muse: "/world/chars/muse.webp", grok: "/world/chars/grok.webp" };

export const FIXTURE_WORLD: WorldSnapshot = {
  at: PARITY_NOW,
  systems: SYSTEMS,
  desks: [...AGENTS, ...PEOPLE, BOSS].map((d) => wd(d, { fem: FEM.has(d.key), avatarUrl: IMG[d.key] ?? null })),
  events: { outages: [], fixes: [], packets: [] },
};

/** The one decision at the door (the task «جمع الفيديوهات للبنك» waits on «استنّى موافقتي على ننزّل التيست؟»). */
export const FIXTURE_DECISIONS: InboxItem[] = [
  {
    id: "approval:parity1",
    kind: "other",
    domain: "work",
    title: "ننزّل التيست؟",
    why: null,
    effect: null,
    from: { label: "جمع الفيديوهات للبنك", jobKey: "t4" },
    at: PARITY_NOW,
    urgency: "yellow",
    expiresAt: null,
    actions: [
      { key: "approve", label: "وافق", variant: "primary", capability: "owner_only" },
      { key: "reject", label: "ارفض", variant: "secondary", capability: "owner_only" },
    ],
  },
];
