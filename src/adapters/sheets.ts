/**
 * GOOGLE SHEETS (LEGO · L18) — read a sheet's rows and add rows, with the service account the owner linked in «الإعدادات ← الربط» (the same one Drive uses; the sheet must be shared with it).
 * Google Sheets API v4: `GET /v4/spreadsheets/{id}/values/{range}` and `POST …/values/{range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`. Plain REST, no extra dependency. Never returns or logs the token;
 * what comes back is rows of short values, and the caller (not this file) decides what may leave.
 */
import { googleFetch, type DriveOptions } from "./drive";

const API = "https://sheets.googleapis.com/v4/spreadsheets";
export const MAX_ROWS = 200;
export const MAX_COLS = 12;

export class SheetsError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** `<spreadsheetId>` or `<spreadsheetId>!<range or tab>` (the ref of an object). */
export function parseRef(ref: string): { id: string; range: string } | null {
  const m = /^([A-Za-z0-9_-]{10,100})(?:!(.{1,80}))?$/.exec(ref.trim());
  return m ? { id: m[1]!, range: m[2] ?? "" } : null;
}

const words = (status: number): string => (status === 403 ? "الشيت مش مشارَك مع الحساب المربوط" : status === 404 ? "الشيت مش موجود" : status === 429 ? "جوجل طلب نتمهّل" : `جوجل ردّ ${status}`);

/** The rows of a range as objects keyed by the header row (the first row). At most 200 rows and 12 columns; empty rows are left out. */
export async function readRows(o: DriveOptions, ref: string): Promise<{ headers: string[]; rows: Record<string, string>[] }> {
  const p = parseRef(ref);
  if (!p) throw new SheetsError("معرّف الشيت مش صح", 400);
  const range = p.range ? (p.range.includes(":") ? p.range : `${p.range}!A1:L${MAX_ROWS + 1}`) : `A1:L${MAX_ROWS + 1}`;
  const res = await googleFetch(o, `${API}/${encodeURIComponent(p.id)}/values/${encodeURIComponent(range)}?majorDimension=ROWS`);
  if (!res.ok) throw new SheetsError(words(res.status), res.status);
  const body = (await res.json().catch(() => null)) as { values?: unknown[][] } | null;
  const values = (body?.values ?? []).slice(0, MAX_ROWS + 1);
  if (!values.length) return { headers: [], rows: [] };
  const headers = (values[0] ?? []).slice(0, MAX_COLS).map((h, i) => String(h ?? "").trim().replace(/[^\w؀-ۿ ]/g, "").slice(0, 24) || `c${i + 1}`);
  const rows = values.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, String(r[i] ?? "").trim().slice(0, 120)]).filter(([, v]) => v !== ""))).filter((r) => Object.keys(r).length > 0);
  return { headers, rows };
}

/** Adds rows at the end of the sheet (as typed text: nothing is evaluated as a formula). */
export async function appendRows(o: DriveOptions, ref: string, values: (string | number | boolean)[][]): Promise<number> {
  const p = parseRef(ref);
  if (!p) throw new SheetsError("معرّف الشيت مش صح", 400);
  if (!values.length) return 0;
  const range = p.range && !p.range.includes(":") ? p.range : p.range || "A1";
  const res = await googleFetch(o, `${API}/${encodeURIComponent(p.id)}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ majorDimension: "ROWS", values: values.slice(0, MAX_ROWS) }),
  });
  if (!res.ok) throw new SheetsError(words(res.status), res.status);
  return Math.min(values.length, MAX_ROWS);
}
