/** The registry of the jobs rebuilt as chains of pieces (T8 · D161). One file per job; this list is the only place that names them all. */
import type { JobChain } from "../job-chains";
import { zakiPagesFollowup } from "./zaki-pages-followup";
import { facebookEveningPost } from "./facebook-evening-post";

export const JOB_CHAINS: readonly JobChain[] = [
  zakiPagesFollowup,
  facebookEveningPost,
];
export const chainOf = (key: string): JobChain | undefined => JOB_CHAINS.find((c) => c.key === key);
