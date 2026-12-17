/** The last country a person chose (D359): kept per person in `country.last:<user id>`, so the numbers open on it on the phone, the browser and the app alike. First time: nothing is kept and the site opens on Syria. */
import { normalizeChoice } from "@/core/country-scope";
import { db } from "./db";

const keyOf = (userId: string) => `country.last:${userId}`;

export async function loadLastCountry(userId: string): Promise<string | null> {
  const row = await db.setting.findUnique({ where: { key: keyOf(userId) }, select: { value: true } });
  return typeof row?.value === "string" ? normalizeChoice(row.value) : null;
}

export async function saveLastCountry(userId: string, choice: string): Promise<void> {
  await db.setting.upsert({ where: { key: keyOf(userId) }, create: { key: keyOf(userId), value: choice, updatedBy: userId }, update: { value: choice, updatedBy: userId, version: { increment: 1 } } });
}
