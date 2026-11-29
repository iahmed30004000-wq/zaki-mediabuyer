/**
 * THE KEYWORD READER (docs/lego/SPEC.md · L3): when the assistant is not connected, «احكيها بكلامك» still works — this reads the owner's sentence by its plain words and builds what it
 * understands as pieces, and SAYS what it did not (it never guesses a system, a person or a number it was not told). Pure: no model, no network, no clock but `now`.
 *
 *   «كل يوم الساعة 9:30 خلّي Claude يقرا الطلبات من نظام الطلبات، يشيل المكرر، ويبلّغني»
 *     → when daily 09:30 · who Claude · pieces: اقرا الطلبات من نظام الطلبات → شيل المكرر → نبّهني
 *
 * The same words work the assistant's way too: what it does here is the floor, the assistant is the ceiling.
 */
import { privacyHits } from "../gateway/privacy";
import { defaultSlots, pieceContext, pieceDef, type PieceContext } from "./pieces";
import { emptyDraft, pieceStep, suggestName, type DraftStep, type JobDraft, type When } from "./job-draft";

export interface ReaderPerson {
  key: string;
  name: string;
  kind: "agent" | "person";
}
export interface ReaderCatalog {
  systems: readonly { key: string; name: string; capabilities: readonly string[]; active: boolean }[];
  actors: readonly { key: string; name: string; kind: "person" | "agent" }[];
}

export interface Reading {
  draft: JobDraft;
  /** what was understood, one line each, in the owner's words: the time, the doer, each piece */
  understood: string[];
  /** the parts of the sentence nothing was made of */
  missed: string[];
  /** the draft has everything a save needs (a doer, at least one piece, every word filled): the screen offers «اعتمدها»; else only «عدّلها بإيدي» */
  complete: boolean;
  /** the sentence was not read at all, and why (a phone number, an e-mail or a key in it: those never go into a task) */
  refused?: string;
}

// ───────────────────────────── the words ─────────────────────────────

const AR_DIGITS = /[٠-٩]/g;
const normalize = (s: string): string =>
  s
    .replace(AR_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[ً-ْـ]/g, "") // the marks and the tatweel
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();

interface Rule {
  piece: string;
  /** what starts the clause (normalized: no marks, ا for أ إ آ, ي for ى, ه for ة) */
  re: RegExp;
}

/** The first rule that matches a clause is its piece. Specific before general («شيل المكرر» before «شيل»; «موافقتي» before «وافق»). */
const RULES: readonly Rule[] = [
  { piece: "approve", re: /(استني|انتظر|بدي|لازم)\s+(موافقتي|موافقه)|موافقتي (?:على|علي)|وافقني|اساليني قبل/ },
  { piece: "dedupe", re: /(شيل|احذف|امسح|استبعد|ما\s+تكرر)\s+(ال)?(مكرر|المتكرر|التكرار|المكررات)|بدون تكرار|مكرر/ },
  { piece: "top", re: /(اختار|خد|جيب|اعطيني)\s+(اقوي|افضل|اعلي)|اقوي\s+\d*|افضل\s+\d+/ },
  { piece: "filter", re: /^(خلي|ابقي|ابقي على|فلتر|رشح)(?=\s|$).*(?=\s|$)بس(?=\s|$)|^فلتر|خلي بس|بس اللي/ },
  { piece: "calc", re: /^(احسب|حسب|احسبلي)/ },
  { piece: "compare", re: /^(قارن|قارنه|قارنها)/ },
  { piece: "count", re: /^(عد|عدلي|اعد|احصي|عدها)(?=\s|$)/ },
  { piece: "sum", re: /^(لخص|لخصلي|اختصر|خلاصه)/ },
  { piece: "score", re: /^(قيم|قيملي|اعطي (تقييم|علامه))/ },
  { piece: "classify", re: /^(صنف|رتب حسب|قسم)/ },
  { piece: "extract", re: /^(طلع|استخرج)/ },
  { piece: "write", re: /^(اكتب|اكتبلي|جهز (نص|منشور|رساله|تقرير))/ },
  { piece: "deep", re: /^(ابحث بعمق|بحث عميق|ابحث عن .*بعمق)/ },
  { piece: "watch", re: /^(راقب|راقبلي|تابع|خلي عينك على)/ },
  { piece: "search", re: /^(دور|دورلي|ابحث|فتش|دوري)/ },
  { piece: "read", re: /^(اقرا|اقراي|اقرالي|جيب|اسحب|اجمع|اطلع علي|شوف|اعرض)/ },
  { piece: "wait", re: /^(استنى|انتظر|استني)/ },
  { piece: "hand", re: /^(سلم|اعطي|حول)(?=\s|$)/ },
  { piece: "remind", re: /^(ذكر|ذكرني|ذكرلي)/ },
  { piece: "ask", re: /^(اطلب من|اسال|اسالي)/ },
  { piece: "audit", re: /^(شيك|راجع|دقق)\s+(على|عيني|\d)/ },
  { piece: "draft", re: /^(جهز مسوده|جهزلي مسوده|حضر مسوده)/ },
  { piece: "post", re: /^(انشر|نزل|حط)(?=\s|$)/ },
  { piece: "rows", re: /^(سجل|دون|ضيف صف|ضيف على الشيت)/ },
  { piece: "save", re: /^(احفظ|خزن)/ },
  { piece: "upload", re: /^(ارفع)/ },
  { piece: "msg", re: /^(ابعت|ارسل|راسل)(?=\s|$)/ },
  { piece: "notify", re: /^(بلغ|بلغني|نبه|نبهني|خبرني|اعلمني|ابعتلي تنبيه|ابلغني)/ },
  { piece: "act", re: /^(نفذ|عمل|شغل|اوقف|ايقاف)/ },
];

const NOTIFY_HOW: [RegExp, string][] = [
  [/عالي|بصوت عالي/, "برنّة عالية"],
  [/بصمت|بهدوء/, "بصمت"],
  [/برنه|برنة|جرس|رنه/, "برنّة"],
];

const DUR_WORDS: [RegExp, string][] = [
  [/(نص ساعه|30 دقيقه|نصف ساعه)/, "30m"],
  [/ساعتين/, "2h"],
  [/(لاخر اليوم|لنهايه اليوم)/, "eod"],
  [/ساعه/, "1h"],
];

const DAY_INDEX: [RegExp, number][] = [
  [/احد/, 0],
  [/(اثنين|اتنين)/, 1],
  [/(ثلاثاء|تلاتاء|ثلاثا|تلات)/, 2],
  [/(اربعاء|اربعا)/, 3],
  [/خميس/, 4],
  [/جمعه/, 5],
  [/سبت/, 6],
];

const hh = (h: number, m: number) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

/** «9:30» · «9» · «الساعة 21:00» with «مساء» / «بعد الظهر» turning 9 into 21. Null when it is not a clock time. */
function clockIn(text: string): { time: string; at: number; len: number } | null {
  const m = /(?:الساعه\s+)?(\d{1,2})(?::(\d{2}))?\s*(صباحا|الصبح|مساء|المساء|بالليل|ليلا|عصرا|العصر|بعد الظهر)?/.exec(text);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? "0");
  if (h > 23 || min > 59) return null;
  const pm = m[3] && /مساء|المساء|بالليل|ليلا|عصرا|العصر|بعد الظهر/.test(m[3]);
  if (pm && h < 12) h += 12;
  return { time: hh(h, min), at: m.index, len: m[0].length };
}

// ───────────────────────────── the schedule ─────────────────────────────

function readWhen(text: string, now: Date): { when: When | null; rest: string; words: string | null } {
  const t = text;
  const cut = (re: RegExp) => t.replace(re, " ");
  // «هلق» · «فوراً»
  const nowRe = /(?:^|\s)(هلق|هلا|الان|الحين|فورا)(?=\s|$)/;
  // «كل ساعتين» · «كل ساعه» · «كل 3 ساعات»
  const every = /كل\s+(?:(\d)\s+ساعات|ساعتين|ساعه)(?:\s+من\s+(?:الساعه\s+)?(\d{1,2})(?::\d{2})?\s+(?:ل|الى|لحد)\s*(?:الساعه\s+)?(\d{1,2}))?/.exec(t);
  if (every) {
    const n = every[1] ? Number(every[1]) : /ساعتين/.test(every[0]) ? 2 : 1;
    const everyHours = ([1, 2, 3, 4, 6] as const).find((x) => x === n);
    if (everyHours) {
      const from = every[2] ? hh(Number(every[2]), 0) : "10:00";
      const to = every[3] ? hh(Number(every[3]), 0) : "22:00";
      const when: When = { kind: "hourly", from, to, everyHours };
      return { when, rest: cut(every[0] ? new RegExp(every[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) : /$^/), words: every[0].trim() };
    }
  }
  // «كل يوم الساعة 9:30» · «كل صباح 9»
  const daily = /كل\s+(?:يوم|صباح|مساء|ليله)(?:\s+(?:الساعه\s+)?(\d{1,2}(?::\d{2})?)\s*(صباحا|مساء|بالليل|الصبح|المساء)?)?/.exec(t);
  if (daily) {
    const c = daily[1] ? clockIn(`${daily[1]} ${daily[2] ?? (/مساء|ليله/.test(daily[0]) ? "مساء" : "")}`) : null;
    return { when: { kind: "daily", time: c?.time ?? "09:30" }, rest: cut(new RegExp(daily[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))), words: daily[0].trim() };
  }
  // «كل خميس» · «كل أحد وخميس الساعة 10»
  const weekly = /كل\s+((?:(?:احد|اثنين|اتنين|ثلاثاء|تلاتاء|ثلاثا|تلات|اربعاء|اربعا|خميس|جمعه|سبت)(?:\s*(?:و|،|,)\s*)?)+)(?:\s+(?:الساعه\s+)?(\d{1,2}(?::\d{2})?))?/.exec(t);
  if (weekly) {
    const days = DAY_INDEX.filter(([re]) => re.test(weekly[1]!)).map(([, d]) => d);
    if (days.length) {
      const c = weekly[2] ? clockIn(weekly[2]) : null;
      return { when: { kind: "weekly", days, time: c?.time ?? "09:30" }, rest: cut(new RegExp(weekly[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))), words: weekly[0].trim() };
    }
  }
  const n = nowRe.exec(t);
  if (n) return { when: { kind: "now" }, rest: cut(nowRe), words: "هلق" };
  void now;
  return { when: null, rest: t, words: null };
}

// ───────────────────────────── the clauses ─────────────────────────────

/** The ways a clause can start with a verb: as it is, without the «و» of «وبلّغني», with the «ي» of «يقرا» as the «ا» of «اقرا» (or gone, as in «يبلّغ» → «بلّغ»). */
function verbForms(clause: string): string[] {
  const c = clause.trim();
  const noAnd = c.replace(/^و(?=\S)/, "");
  const forms = [c, noAnd];
  for (const f of [c, noAnd]) if (f.startsWith("ي")) forms.push("ا" + f.slice(1), f.slice(1));
  return [...new Set(forms)];
}

const ruleOf = (clause: string): { rule: Rule; form: string } | null => {
  for (const form of verbForms(clause)) {
    const rule = RULES.find((r) => r.re.test(form));
    if (rule) return { rule, form };
  }
  return null;
};

/** The sentence cut into the things to do, in order: at commas, full stops, «ثم» and «بعدين», and at a «و» that starts a new verb. */
export function clausesOf(text: string): string[] {
  const parts = text.split(/[،,.؛;\n]|\s+(?:ثم|وبعدين|بعدين|وبعدها|بعدها|وبعد هيك|بعد هيك|وبعد ذلك)\s+/).map((c) => c.trim()).filter(Boolean);
  // a «و» that starts a new verb splits a clause: «يقرا المخزون ويبلغني» → two
  return parts.flatMap((part) => {
    const words = part.split(" ");
    const out: string[] = [];
    let cur: string[] = [];
    for (const word of words) {
      if (cur.length && word.startsWith("و") && word.length > 2 && ruleOf(word)) {
        out.push(cur.join(" "));
        cur = [word];
      } else cur.push(word);
    }
    if (cur.length) out.push(cur.join(" "));
    return out;
  });
}

const stripLead = (clause: string): string => clause.replace(/^(?:بعدها|ثم|خلي|ممكن|لو سمحت|ياريت)\s+/, "").replace(/^(?:ال)?(?:وكيل|المساعد)\s+/, "");

// ───────────────────────────── the reader ─────────────────────────────

export function readSentence(input: string, catalog: ReaderCatalog, opts: { now?: Date } = {}): Reading {
  const now = opts.now ?? new Date();
  if (privacyHits(input).length) return { draft: emptyDraft(), understood: [], missed: [], complete: false, refused: "فيها رقم هاتف أو إيميل أو مفتاح — هاي ما بتنحط بمهمة. شيلها واكتب الجملة كمان مرة." };
  const ctx: PieceContext = pieceContext({ systems: catalog.systems, actors: catalog.actors });
  const missed: string[] = [];
  const understood: string[] = [];
  let text = normalize(input);
  // the words come back in the spelling the owner wrote them (the reader matches on a simpler spelling, but shows his)
  const original = new Map<string, string>();
  for (const tok of input.replace(/[\u064B-\u0652\u0640]/g, "").split(/\s+/)) original.set(normalize(tok), tok);
  const restore = (s: string) => s.split(" ").map((w) => original.get(w) ?? w).join(" ");

  // who: a person or an agent of the team named in the sentence («خلّي Claude …»)
  let assigneeKey = "";
  const byName = [...catalog.actors].sort((a, b) => b.name.length - a.name.length);
  for (const a of byName) {
    const n = normalize(a.name);
    if (n.length >= 2 && new RegExp(`(?:^|\\s)${n.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}(?=\\s|$|،)`, "i").test(text)) {
      assigneeKey = a.key;
      text = text.replace(new RegExp(`(?:خلي\\s+)?${n.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}\\s*`, "i"), " ");
      understood.push(`بينفّذها: ${a.name}`);
      break;
    }
  }

  const w = readWhen(text, now);
  text = w.rest;
  if (w.when) understood.push(`الوقت: ${w.words}`);

  const steps: DraftStep[] = [];
  for (const raw of clausesOf(text)) {
    const clause = stripLead(raw);
    const hit = ruleOf(clause);
    if (!hit) {
      if (clause.length > 1) missed.push(raw.trim());
      continue;
    }
    steps.push(buildStep(hit.rule.piece, hit.form, catalog, ctx, restore));
  }

  const when = w.when ?? emptyDraft().when;
  const draft = { ...emptyDraft({ assigneeKey, when, steps }), name: suggestName(steps) };
  for (const s of steps) understood.push(s.text);
  const filled = steps.every((s) => !s.piece || !defaultMissing(s));
  return { draft, understood, missed, complete: !!assigneeKey && steps.length > 0 && filled && !missed.length };
}

/** A step with a chip still empty is not complete. */
function defaultMissing(s: DraftStep): boolean {
  const def = s.piece ? pieceDef(s.piece) : undefined;
  if (!def) return false;
  return def.slots.some((sp) => !sp.optional && !(s.slots?.[sp.key] ?? "").trim() && !(def.alt && (sp.key === def.alt.when || sp.key === def.slots[0]!.key))) || (def.tail?.stores === "otherwise" && !s.otherwise);
}

function buildStep(piece: string, clause: string, catalog: ReaderCatalog, ctx: PieceContext, restore: (s: string) => string): DraftStep {
  const def = pieceDef(piece)!;
  const d = defaultSlots(piece, ctx);
  const slots = { ...d.slots };
  let rest = clause;

  // a system of the owner's named in the clause (and able to do the piece)
  const sysSpec = def.slots.find((s) => s.type === "sys");
  if (sysSpec) {
    const hit = [...catalog.systems]
      .filter((s) => s.active && (!def.cap || s.capabilities.includes(def.cap)))
      .sort((a, b) => b.name.length - a.name.length)
      .find((s) => normalize(clause).includes(normalize(s.name)));
    // a system nobody named is not guessed: the chip stays empty and the screen says so
    delete slots[sysSpec.key];
    if (hit) {
      slots[sysSpec.key] = hit.key;
      rest = rest.replace(normalize(hit.name), " ").replace(/\s(?:من|على|ب|بال|في)\s*$/, "");
    }
  }
  // a number
  const num = /(\d{1,4})/.exec(clause);
  if (num && def.slots.some((s) => s.key === "n")) slots.n = String(Math.max(1, Number(num[1])));
  // who, for the pieces that name somebody
  for (const spec of def.slots) {
    if (spec.type !== "actor" && spec.type !== "actors") continue;
    const people = catalog.actors.filter((a) => (!spec.peopleOnly || a.kind === "person") && normalize(clause).includes(normalize(a.name)));
    if (people.length) slots[spec.key] = spec.type === "actors" ? people.map((p) => p.key).join(",") : people[0]!.key;
  }
  // a wait: how long, or until when
  if (piece === "wait") {
    const dur = DUR_WORDS.find(([re]) => re.test(clause));
    const c = /الساعه\s+\d/.test(clause) ? clockIn(clause) : null;
    if (c) {
      delete slots.dur;
      slots.until = c.time;
    } else if (dur) slots.dur = dur[1];
  }
  // one of the offered words said in the clause («تقرير قصير», «من 10»)
  for (const spec of def.slots) {
    if (spec.type !== "pick" || !spec.options) continue;
    const hit = spec.options.find((o) => normalize(clause).includes(normalize(o)));
    if (hit) slots[spec.key] = hit;
  }
  if (piece === "approve") {
    const m = /(?:^|\s)(?:على|علي)\s+(.+)$/.exec(clause);
    if (m) slots.text = restore(m[1]!.trim().slice(0, 120));
  }
  if (piece === "notify") for (const [re, how] of NOTIFY_HOW) if (re.test(clause)) slots.how = how;
  // the words that say WHAT (an object): what is left of the clause after its verb
  const whatSpec = def.slots.find((s) => s.type === "what" || (s.type === "text" && ["text", "topic"].includes(s.key)));
  if (whatSpec && !slots[whatSpec.key]) {
    const verbEnd = rest.search(/\s/);
    const what = (verbEnd < 0 ? "" : rest.slice(verbEnd))
      .replace(/^\s*(?:(?:على|علي|عن|من|في|ب|ل|الى)\s+)+/, " ")
      .replace(/\s+(?:من|على|علي|ب|في|الى|ل)\s*$/, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    if (what && what.length > 1) slots[whatSpec.key] = restore(what);
  }
  return pieceStep(piece, { slots, ...(d.otherwise ? { otherwise: d.otherwise } : {}) }, ctx);
}

