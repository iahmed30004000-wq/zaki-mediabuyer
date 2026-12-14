/**
 * THE META WRITE SWITCH, server side (T5 · D144). One setting (`meta.write_mode`, versioned, with who and when), read here and nowhere else:
 * `refreshWriteMode()` re-reads the database (fails closed: any problem is a trial) and updates what this process believes; `saveWriteMode()` is the only writer.
 * The environment (`META_WRITE_MODE` / `META_LIVE_VERIFIED`) is not consulted. Nothing here calls Meta.
 */
import { checkSwitch, parseSavedWriteMode, setCurrentSavedWriteMode, TRIAL, WRITE_MODE_SETTING, type SavedWriteMode, type SwitchRequest } from "@/core/meta-write-mode";
import { audit } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";
import { clearCleanMarks } from "./account-permission";
import { setSetting } from "./settings";

/** Re-read the saved switch from the database. A database that does not answer, or a row that is not a complete «live», is a TRIAL — never the old value, never live by accident. */
export async function refreshWriteMode(): Promise<SavedWriteMode> {
  let saved: SavedWriteMode;
  try {
    const row = await db.setting.findUnique({ where: { key: WRITE_MODE_SETTING } });
    saved = parseSavedWriteMode(row?.value);
  } catch {
    saved = TRIAL;
  }
  setCurrentSavedWriteMode(saved);
  return saved;
}

export interface WriteModeView {
  mode: "dry_run" | "live";
  confirmedAt: string | null;
  /** the name of the person who confirmed «حقيقي» */
  by: string | null;
  /** a Meta key is saved (without it «حقيقي» cannot be opened) */
  hasToken: boolean;
}

/** Is a Meta key saved (from the site or the server)? Loaded lazily so the refresh above stays a leaf. */
const hasMetaToken = async (): Promise<boolean> => (await import("@/jobs/meta-sync")).metaToken().then((t) => t !== null, () => false);

export async function writeModeView(): Promise<WriteModeView> {
  const saved = await refreshWriteMode();
  const user = saved.by ? await db.user.findUnique({ where: { id: saved.by }, select: { name: true } }).catch(() => null) : null;
  const hasToken = await hasMetaToken();
  return { mode: saved.mode, confirmedAt: saved.confirmedAt, by: user?.name ?? null, hasToken };
}

/** The owner flips the switch. Back to a trial is always allowed; «حقيقي» needs his explicit confirmation and a Meta key. Every flip is a new setting version and an audit row (who · when · from → to). */
export async function saveWriteMode(req: SwitchRequest, userId: string): Promise<WriteModeView> {
  const before = await refreshWriteMode();
  const hasToken = await hasMetaToken();
  const checked = checkSwitch(req, { hasToken, by: userId, now: new Date() });
  if (!checked.ok) throw new HttpError(400, checked.error);
  if (checked.next.mode !== before.mode) {
    // step 11: every writable account starts again with a trial of its own when real writing goes from trial to live — cleared BEFORE the switch opens, so a change that starts right after it never sees an old mark
    if (checked.next.mode === "live") await clearCleanMarks();
    await setSetting(WRITE_MODE_SETTING as "meta.write_mode", checked.next, userId);
    await audit({ type: "user", id: userId }, "meta.write_mode", { type: "setting", id: WRITE_MODE_SETTING }, { before: { mode: before.mode }, after: { mode: checked.next.mode, confirmed: checked.next.mode === "live" } });
  }
  setCurrentSavedWriteMode(checked.next);
  return writeModeView();
}
