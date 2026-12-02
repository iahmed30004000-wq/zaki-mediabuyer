/**
 * THE «إرسال أحداث الشراء لميتا» SWITCH, server side (T6 · D150). One setting (`capi.send`, versioned, with who and when), read here and by nothing else:
 * `refreshCapiSend()` re-reads the database (fails closed: any problem is «مطفي») and updates what this process believes; `saveCapiSend()` is the only writer.
 * Nothing here calls Meta.
 */
import { CAPI_OFF, CAPI_SEND_SETTING, checkCapiSwitch, currentSavedCapiSend, parseSavedCapiSend, resolveCapiSend, setCurrentSavedCapiSend, type CapiSource, type CapiSwitchRequest, type SavedCapiSend } from "@/core/capi-switch";
import { audit } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";
import { setSetting } from "./settings";

/** Re-read the saved switch. A database that does not answer is «مطفي» — never the old value, never on by accident. */
export async function refreshCapiSend(): Promise<SavedCapiSend | null> {
  let saved: SavedCapiSend | null;
  try {
    const row = await db.setting.findUnique({ where: { key: CAPI_SEND_SETTING } });
    saved = parseSavedCapiSend(row?.value);
  } catch {
    saved = CAPI_OFF;
  }
  setCurrentSavedCapiSend(saved);
  return saved;
}

export interface CapiSendView {
  on: boolean;
  /** «app» = the owner's switch · «env» = only the old server value · «none» = nothing anywhere */
  source: CapiSource;
  confirmedAt: string | null;
  by: string | null;
  hasToken: boolean;
  hasDataset: boolean;
}

const hasMetaToken = async (): Promise<boolean> => (await import("@/jobs/meta-sync")).metaToken().then((t) => t !== null, () => false);
const hasDataset = async (): Promise<boolean> => (await import("@/jobs/capi")).capiDataset().then((d) => !!d, () => false);

export async function capiSendView(): Promise<CapiSendView> {
  const saved = await refreshCapiSend();
  const r = resolveCapiSend(saved, process.env.CAPI_SEND);
  const user = saved?.by ? await db.user.findUnique({ where: { id: saved.by }, select: { name: true } }).catch(() => null) : null;
  return { on: r.on, source: r.source, confirmedAt: saved?.confirmedAt ?? null, by: user?.name ?? null, hasToken: await hasMetaToken(), hasDataset: await hasDataset() };
}

/** The owner flips it. «مطفي» always works; «شغّال» needs his confirmation, a Meta key and a dataset. Every flip is a new setting version and an audit row (who · when · from → to). */
export async function saveCapiSend(req: CapiSwitchRequest, userId: string): Promise<CapiSendView> {
  const before = await refreshCapiSend();
  const was = resolveCapiSend(before, process.env.CAPI_SEND).on;
  const checked = checkCapiSwitch(req, { hasToken: await hasMetaToken(), hasDataset: await hasDataset(), by: userId, now: new Date() });
  if (!checked.ok) throw new HttpError(400, checked.error);
  if (checked.next.on !== was || before === null) {
    await setSetting(CAPI_SEND_SETTING as "capi.send", checked.next, userId);
    await audit({ type: "user", id: userId }, "capi.send", { type: "setting", id: CAPI_SEND_SETTING }, { before: { on: was }, after: { on: checked.next.on, understood: checked.next.on } });
  }
  setCurrentSavedCapiSend(checked.next);
  return capiSendView();
}

export { currentSavedCapiSend };
