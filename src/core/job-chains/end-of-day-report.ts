import { CLAUDE, MUSE, SITE, type JobChain } from "../job-chains";

/**
 * #49 — تقرير نهاية اليوم (23:00). The original steps: read the day's task run table (done · broke · missed · why) · read the day's numbers (spend · orders · confirmed · delivered) · read the replies capacity (waiting · first
 * answer time) · write the unified report (numbers · problems · what is needed tomorrow) · a «missing» step: the staff blocks Muse prepares before the report and publishing on the Workspace. The three reads are the SITE's own
 * (D166, no outside call but the replies key it already holds); the report is Claude's writing; Muse prepares the staff blocks (a handoff, with the right doer); publishing is a team message, so it waits behind the owner's
 * approval and goes only to the place he types (a blank word: nobody defined where on the Workspace).
 */
export const endOfDayReport: JobChain = {
  key: "end-of-day-report",
  fromHash: "26ba1f570ef390d209b6898249d51547bbcd47d54c817a0130eb161cef98ab10",
  objects: [
    { system: "mediabuyer", capability: "read", label: "جدول تشغيل مهام اليوم", ref: "site:runs-today" },
    { system: "mediabuyer", capability: "read", label: "أرقام اليوم", ref: "site:numbers-today" },
    { system: "mediabuyer", capability: "read", label: "قدرة الرد", ref: "site:replies-last" },
  ],
  steps: [
    { id: "s1", piece: "read", slots: { sys: "mediabuyer", what: "جدول تشغيل مهام اليوم" }, doer: SITE },
    { id: "s2", piece: "read", slots: { sys: "mediabuyer", what: "أرقام اليوم" }, doer: SITE },
    { id: "s3", piece: "read", slots: { sys: "mediabuyer", what: "قدرة الرد" }, doer: SITE },
    { id: "s5", piece: "ask", slots: { actor: "muse", text: "جهّز بلوكات الموظفين لتقرير اليوم قبل ما يتكتب" }, doer: MUSE },
    { id: "s4", piece: "write", slots: { kind: "تقرير قصير" }, doer: CLAUDE, desc: "اكتب التقرير الموحّد من الأرقام والقوائم اللي قدامك بس: الأرقام، المشاكل، المطلوب بكرا. بلا بيانات زبون. رقم مش معروف اكتبه «—»." },
    { id: "s5b", piece: "approve", slots: { text: "نشر تقرير نهاية اليوم للفريق" }, otherwise: "وقّف" },
    { id: "s5c", piece: "post", gap: "وين بينكتب التقرير بالورك سبيس (أي لوح أو موضوع)", doer: SITE },
  ],
  undefined: ["وين بينكتب التقرير بالورك سبيس (أي لوح أو موضوع)", "بلوكات الموظفين من ميوز: شكلها ومكان تسليمها (الموقع ما بيستلمها لسا)"],
};
