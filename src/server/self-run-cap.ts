/**
 * Step 17 · the owner's number for «شغلة بتشتغل لحالها»: the most the model may cost in a day on a job the assistant plans before the job asks him first (the pure half is src/core/job-card.ts).
 * Only the owner's door writes `assistant.selfRunCap`; every save writes its audit row in the same transaction. A stored value that is not a valid number is the safe start; a read that fails is the strictest number (the job asks first).
 */
import { SELF_RUN_CAP_MIN, checkSelfRunCap, selfRunCapOf } from "@/core/job-card";
import { getSetting, mutateSetting } from "./settings";

/** A save the owner can fix: the only error the door shows as it is. */
export class SelfRunCapError extends Error {}

export async function loadSelfRunCap(): Promise<number> {
  try {
    return selfRunCapOf(await getSetting("assistant.selfRunCap"));
  } catch {
    // an unreadable setting never loosens: the strictest number, so the job asks first
    return SELF_RUN_CAP_MIN;
  }
}

export async function saveSelfRunCap(input: unknown, by: string): Promise<number> {
  const check = checkSelfRunCap(input);
  if (!check.ok) throw new SelfRunCapError(check.message);
  const out = await mutateSetting(
    "assistant.selfRunCap",
    async (current, tx) => {
      await tx.auditLog.create({ data: { actorType: "user", actorId: by, action: "assistant.selfRunCap", targetType: "setting", targetId: "assistant.selfRunCap", before: selfRunCapOf(current) as never, after: check.cap as never } });
      return { value: check.cap as never, result: check.cap };
    },
    by,
  );
  return out!.result;
}
