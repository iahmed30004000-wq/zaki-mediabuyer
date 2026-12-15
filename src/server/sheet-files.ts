/**
 * Step 18 · the server half of «ملفات الشيت» (the pure half is in src/core/sheet-target.ts). The site never reads or writes a sheet (D222): it only keeps the owner's list of name + link and opens a link.
 * Only the owner's door writes `sheets.files`; every save writes its audit row in the same transaction.
 */
import { randomBytes } from "node:crypto";
import { checkSheetFiles, sheetFilesOf, type SheetFileDef } from "@/core/sheet-target";
import { getSetting, mutateSetting } from "./settings";

/** A save the owner can fix (a bad link, a missing name): the only error the door shows as it is. */
export class SheetFilesError extends Error {}

export async function loadSheetFiles(): Promise<SheetFileDef[]> {
  try {
    return sheetFilesOf(await getSetting("sheets.files"));
  } catch {
    // unreadable = the three built-in files, as before the list existed
    return sheetFilesOf(null);
  }
}

const newKey = () => `f${randomBytes(4).toString("hex")}`;

/** Saves the whole list (add · rename · re-link · remove · reorder) in the order the owner sent it. Throws SheetFilesError when it does not hold. */
export async function saveSheetFiles(input: unknown, by: string): Promise<SheetFileDef[]> {
  const check = checkSheetFiles(input, newKey);
  if (!check.ok) throw new SheetFilesError(check.message);
  const out = await mutateSetting(
    "sheets.files",
    async (current, tx) => {
      const before = sheetFilesOf(current);
      await tx.auditLog.create({ data: { actorType: "user", actorId: by, action: "sheets.files", targetType: "setting", targetId: "sheets.files", before: before as never, after: check.files as never } });
      return { value: check.files as never, result: check.files };
    },
    by,
  );
  return out!.result;
}
