/**
 * B9 · the switch that turns every read and every write of Google Sheets off (setting `sheets.off`, the owner's: «الشيتات ملغية، الموقع ودرايف بس»). Off by default: nothing changes until he turns it on.
 * The code that reads and writes sheets stays (a feature is marked, never removed): when the switch is on, its callers say so in a sentence and touch no sheet. A link to a sheet that is only OPENED (the sheet files of a task) is not a read and is not affected.
 */
import { getSetting } from "./settings";

export const SHEETS_OFF_WORDS = "الشيتات مطفية بقرارك: ما في قراءة ولا كتابة عليها";

export async function sheetsOff(): Promise<boolean> {
  return (await getSetting("sheets.off")) === true;
}
