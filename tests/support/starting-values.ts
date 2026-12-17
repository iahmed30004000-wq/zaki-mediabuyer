/** The owner's STARTING numbers as the tests read them: the very values the settings start with (src/core/starting-values.ts), never a copy. */
import { parseResultRules } from "@/core/ad-results";
import { STARTING_AD_RESULTS, STARTING_VIDEO_VERDICT } from "@/core/starting-values";
import { parseVideoDoc } from "@/core/video-verdict";

export const startingResultRules = () => parseResultRules(STARTING_AD_RESULTS);
export const startingVideoDoc = () => parseVideoDoc(STARTING_VIDEO_VERDICT);
