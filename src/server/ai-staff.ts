/**
 * «أسماء الموظفات للذكاء» server side (step 18). The mask every model call passes (the assistant's loop, the tasks' «ask Claude» brain) and the owner's only door to change it. Nothing here calls a model.
 */
import { buildStaffMask, NO_MASK, parseStaffNames, STAFF_CODES, type StaffMask, type StaffNamesSetting } from "@/core/staff-mask";
import { audit } from "./audit";
import { HttpError } from "./auth";
import { loadDirectory } from "./directory";
import { getSetting, setSetting } from "./settings";

/** What the setting says now. A database that does not answer is «codes»: the safe side. */
export async function staffNamesSetting(): Promise<StaffNamesSetting> {
  try {
    return parseStaffNames(await getSetting("ai.staff_names"));
  } catch {
    return STAFF_CODES;
  }
}

/** The mask for one model call: names → codes unless the owner chose «بالأسماء». A directory that cannot be read means NO call may go out unmasked: the error is thrown, never swallowed. */
export async function staffMask(): Promise<StaffMask> {
  if ((await staffNamesSetting()).mode === "names") return NO_MASK;
  const people = (await loadDirectory({ includeInactive: true })).filter((e) => e.kind === "person");
  return buildStaffMask(people);
}

export interface StaffNamesView {
  mode: "codes" | "names";
  at: string | null;
  by: string | null;
  /** what the model reads instead of each person — the owner sees both (real name, code) */
  people: { key: string; name: string; code: string }[];
}

export async function staffNamesView(): Promise<StaffNamesView> {
  const s = await staffNamesSetting();
  const people = (await loadDirectory({ includeInactive: true })).filter((e) => e.kind === "person");
  const mask = buildStaffMask(people);
  return { mode: s.mode, at: s.at, by: s.by, people: people.map((p) => ({ key: p.key, name: p.name, code: mask.codes[p.key] ?? "" })) };
}

/** The owner's choice. Back to codes is always one press; «بالأسماء» needs his confirmation. Logged both ways. */
export async function saveStaffNames(req: { mode: "codes" | "names"; confirmed?: boolean }, userId: string): Promise<StaffNamesView> {
  const before = await staffNamesSetting();
  if (req.mode === "names" && req.confirmed !== true) throw new HttpError(400, "لازم تأكّد إنو الذكاء يشوف الأسماء الحقيقية");
  if (before.mode !== req.mode) {
    const next: StaffNamesSetting = req.mode === "names" ? { mode: "names", by: userId, at: new Date().toISOString() } : STAFF_CODES;
    await setSetting("ai.staff_names", next, userId);
    await audit({ type: "user", id: userId }, "ai.staff_names", { type: "setting", id: "ai.staff_names" }, { before: { mode: before.mode }, after: { mode: req.mode } });
  }
  return staffNamesView();
}
