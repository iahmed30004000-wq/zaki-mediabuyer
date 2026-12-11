# AGENTS.md

قواعد هالمستودع كلها بـ`CLAUDE.md`، ووين الشغل اليوم بـ`docs/STATE.md`. هالملف فيه بس أمر المالك تبع 11/12 عن الكونتكس.

## Compact instructions

When this conversation is compacted, keep:

- the main task in one sentence, and its definition of done;
- the plan, the current step and the next one;
- the decisions made so far, in the owner's own words where the work rests on them;
- the files being changed, and what is committed, pushed or still uncommitted;
- what waits for the owner.

Drop:

- exploration: searches, file listings, and the contents of files that were only read;
- long command output (keep the one line that mattered);
- the text of documents that can be read again from the repository.

After every compaction, and at the start of every reply after a break, read `docs/STATE.md` first, before any work. That file
is the reference, not the session's memory. Update it at the end of every step.

## ملاحظتين (11/12)

- **هالملف ما بينقرا لحاله.** حسب توثيق Claude Code (صفحة الذاكرة)، لما المستودع فيه `CLAUDE.md` الجلسة بتقرا ملفات `CLAUDE.md` بس.
  ليشتغل القسم فوق لازم واحد من تنين: سطر `@AGENTS.md` بـ`CLAUDE.md`، أو نفس القسم مكتوب بـ`CLAUDE.md` (المكان اللي التوثيق
  بيسمّيه لتعليمات التلخيص، صفحة التكاليف). التنين تعديل على ملف القواعد، فهم قرار المالك، ولسا ما انعملوا.
- **`next dev` بيضيف فقرة منه على هالملف** لما يشتغل مع وكيل (`docs/rebuild-v6/NOTES.md`). هالفقرة ما انحطت بالمستودع: رجّع الملف
  بـgit، وما تحذفه.
