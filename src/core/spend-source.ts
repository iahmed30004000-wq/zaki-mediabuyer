/**
 * WHERE THE SPEND ON THE ADS SCREEN COMES FROM, and what to say when there is none (T4 · D140) — pure. Until a Meta key is saved the screen used to show «—» in every cell and no reason. Now one line says it:
 * «ناقص مفتاح ميتا» (and where to put it); and when the spend is there but it came from Claude's numbers (`push_metrics`, the night round) and not from Meta itself, the line says THAT, with its own badge and its «ليش؟».
 * A number that is not known stays «—» everywhere else — this is the only new sentence. Nothing here reads a database.
 */
import type { Source } from "@/lib/glossary";

export interface SpendSourceFacts {
  /** a Meta key is saved (or set on the server) */
  metaLinked: boolean;
  /** spend rows of the window that Meta's own pull wrote (`source` api) */
  fromMeta: number;
  /** spend rows of the window that Claude pushed (`source` mcp) or the owner typed (`manual`) */
  pushed: number;
  /** spend rows that were imported from a file */
  imported?: number;
}

export type SpendSourceState = "meta" | "pushed" | "mixed" | "no_key" | "no_rows";
export interface SpendSourceNote {
  state: SpendSourceState;
  /** nothing to say: the spend is Meta's own */
  quiet: boolean;
  /** the line on the screen */
  text: string;
  /** the badge beside it (null: none) */
  badge: Source | null;
  /** «ليش؟» — one or two sentences */
  why: string;
  /** the button that fixes it, when pressing something does */
  action: { label: string; href: string } | null;
}

const LINK = "/settings/connections";

export function spendSourceNote(f: SpendSourceFacts): SpendSourceNote {
  const rows = f.fromMeta + f.pushed + (f.imported ?? 0);
  if (rows === 0) {
    if (!f.metaLinked) {
      return {
        state: "no_key",
        quiet: false,
        text: "ناقص مفتاح ميتا",
        badge: null,
        why: "الصرف بيجي من ميتا، وما في مفتاح محفوظ، وClaude ما بعت أرقام الصرف لهالفترة. حط المفتاح من «الإعدادات ← الربط» أو استنى جولة الليل.",
        action: { label: "اربط ميتا", href: LINK },
      };
    }
    return { state: "no_rows", quiet: false, text: "ميتا مربوطة بس ما وصل صرف لهالفترة لسا", badge: null, why: "المفتاح محفوظ بس ما انسحب أي صرف للفترة، وClaude ما بعت أرقام. السحب بيصير تلقائي؛ إذا بيضل هيك شوف «اختبر الربط» بالإعدادات.", action: { label: "افتح الربط", href: LINK } };
  }
  if (f.fromMeta === 0 && (f.imported ?? 0) === 0) {
    return {
      state: "pushed",
      quiet: false,
      text: "الصرف من أرقام Claude مش من ميتا مباشرة",
      badge: "pushed",
      why: "الصرف اللي بتشوفه بعتتو Claude بجولة الليل. لما تحط مفتاح ميتا بتصير أرقام ميتا نفسها هي اللي بتحل مكانه، وبنفس اللحظة بتتغيّر الشارة.",
      action: f.metaLinked ? null : { label: "اربط ميتا", href: LINK },
    };
  }
  if (f.pushed > 0) {
    return { state: "mixed", quiet: false, text: "بعض أيام الصرف من أرقام Claude والباقي من ميتا", badge: "pushed", why: "الأيام اللي سحبناها من ميتا هي أرقام ميتا نفسها، والأيام اللي ما انسحبت ظلّت من أرقام Claude لحد ما ميتا تسحبها.", action: null };
  }
  return { state: "meta", quiet: true, text: "", badge: null, why: "", action: null };
}
