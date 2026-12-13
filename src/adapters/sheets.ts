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

export const PAGE_ROWS = 200;
export const PAGE_TIMEOUT_MS = 15_000;

/**
 * The rows of a TAB read in pages of 200 (the bank table's reader: a bank is larger than one page). The first row is the header, shaped like `readRows`; `maxRows` caps the whole run
 * (what comes after is left, and `truncated` says so), every page has its own timeout, and a page that fails ends the read with the error (the caller keeps what it had). Read only.
 * A ref that names an explicit range is refused: a tab name is the only thing that can be paged.
 */
export async function readRowsPaged(o: DriveOptions, ref: string, maxRows: number): Promise<{ headers: string[]; rows: Record<string, string>[]; truncated: boolean }> {
  const p = parseRef(ref);
  if (!p || !p.range || p.range.includes(":")) throw new SheetsError("اكتب اسم التبويب بعد معرّف الشيت (id!اسم التبويب)", 400);
  const cap = Math.max(1, Math.min(maxRows, 10_000));
  let headers: string[] = [];
  const rows: Record<string, string>[] = [];
  let start = 1;
  let truncated = false;
  let empty = 0;
  const maxPages = Math.ceil(cap / PAGE_ROWS) + 10; // blank rows are never rows: a tab that is mostly empty still ends the read
  const tab = `'${p.range.replace(/^'(.*)'$/, "$1").replace(/'/g, "''")}'`; // a tab name with a space needs quotes in A1 notation
  for (let page = 0; ; page++) {
    if (page >= maxPages) {
      truncated = true;
      break;
    }
    const end = start + PAGE_ROWS - 1;
    const range = `${tab}!A${start}:L${end}`;
    const res = await googleFetch(o, `${API}/${encodeURIComponent(p.id)}/values/${encodeURIComponent(range)}?majorDimension=ROWS`, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) });
    if (!res.ok) throw new SheetsError(words(res.status), res.status);
    const body = (await res.json().catch(() => null)) as { values?: unknown[][] } | null;
    const values = (body?.values ?? []).slice(0, PAGE_ROWS);
    if (start === 1) {
      if (!values.length) return { headers: [], rows: [], truncated: false };
      headers = (values[0] ?? []).slice(0, MAX_COLS).map((h, i) => String(h ?? "").trim().replace(/[^\w؀-ۿ ]/g, "").slice(0, 24) || `c${i + 1}`);
    }
    // the API leaves out the blank rows at the end of a range, so a short page is NOT the end of the tab: only an empty page is, and three empty pages in a row end the read (a blank stretch inside the tab of up to two pages does not)
    empty = values.length ? 0 : empty + 1;
    for (const r of start === 1 ? values.slice(1) : values) {
      const row = Object.fromEntries(headers.map((h, i) => [h, String(r[i] ?? "").trim().slice(0, 120)]).filter(([, v]) => v !== ""));
      if (!Object.keys(row).length) continue;
      if (rows.length >= cap) {
        truncated = true; // another real row after the cap: only then is the tab "too big" (a tab of exactly the cap is read whole)
        break;
      }
      rows.push(row);
    }
    if (truncated || empty >= 3) break;
    start = end + 1;
  }
  return { headers, rows, truncated };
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
