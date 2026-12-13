/**
 * WHO IS AWAKE, the server half (v7 · step 3-A, D245): the owner's marked hours read safely. The pure rules are src/core/presence.ts.
 */
import { asleepOf, type AsleepSetting } from "@/core/presence";
import { getSetting } from "./settings";

export async function loadAsleepHours(): Promise<AsleepSetting> {
  return asleepOf(await getSetting("agents.asleep_hours"));
}
