/**
 * LOGESTECHS, READ ONLY (audit fix A8, D120) — the shipping platform some couriers run on, per its API document («LogesTechs API Documentation», 9/6/2026).
 * Two reads and nothing else: `GET /guests/packages/status?barcode=` and `GET /addresses/cities?returnAll=true`. The document also has create, cancel and
 * print: they are NOT here — the OMS is the source of shipments. Neither read takes the account's e-mail or password, so none is asked, stored or sent. The
 * free `notes` of an answer may hold a customer's words: it is dropped where it is read.
 */
import { z } from "zod";

export const LOGESTECHS_BASE = "https://apisv2.logestechs.com/api";

export interface LogestechsOptions {
  baseUrl?: string | null;
  /** their numeric id of the courier company, sent as `company-id` */
  companyId?: string | null;
  fetch?: typeof fetch;
}

/**
 * THE TENANT HEADER — NOT IN THEIR DOCUMENT. LogesTechs is one server for many courier companies, and the OMS, which already talks to it, learned from their
 * own refusal that the company must be named on a request; it sends this header on every call. We send what the OMS sends.
 */
export const COMPANY_HEADER = "company-id";

export class LogestechsError extends Error {
  constructor(
    public path: string,
    public status: number,
  ) {
    super(`LogesTechs ${path} answered ${status}`);
    this.name = "LogestechsError";
  }
}

async function get(o: LogestechsOptions, path: string): Promise<unknown> {
  const base = (o.baseUrl?.trim() || LOGESTECHS_BASE).replace(/\/+$/, "");
  const headers: Record<string, string> = { accept: "application/json", ...(o.companyId?.trim() ? { [COMPANY_HEADER]: o.companyId.trim() } : {}) };
  const res = await (o.fetch ?? fetch)(`${base}${path}`, { headers, redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new LogestechsError(path.split("?")[0]!, res.status);
  return res.json();
}

const StatusAnswer = z.object({
  status: z.string().regex(/^[A-Z_]{2,80}$/),
  cost: z.number().nullable().optional(),
  cod: z.number().nullable().optional(),
  id: z.union([z.number(), z.string()]).nullable().optional(),
});

/** One parcel's state. Only these four fields leave this function. */
export async function readParcelStatus(o: LogestechsOptions, barcode: string): Promise<{ status: string; cost: number | null; cod: number | null; id: string | null }> {
  const a = StatusAnswer.parse(await get(o, `/guests/packages/status?barcode=${encodeURIComponent(barcode)}`));
  return { status: a.status, cost: a.cost ?? null, cod: a.cod ?? null, id: a.id == null ? null : String(a.id) };
}

const City = z.object({ id: z.number(), name: z.string(), arabicName: z.string().nullable().optional(), regionId: z.number().nullable().optional() });

export async function readCities(o: LogestechsOptions): Promise<z.infer<typeof City>[]> {
  const a = await get(o, "/addresses/cities?returnAll=true");
  return z.array(City).parse(Array.isArray(a) ? a : (a as { data?: unknown }).data);
}
