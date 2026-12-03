/** The registry of the jobs rebuilt as chains of pieces (T8 · D161). One file per job; this list is the only place that names them all. */
import type { JobChain } from "../job-chains";
import { recoveryLists } from "./recovery-lists";
import { museChains } from "./muse-jobs";


import { endOfDayReport } from "./end-of-day-report";

import { shamOrdersRound } from "./sham-orders-round";

import { videosToBank } from "./videos-to-bank";

import { omsLesson } from "./oms-lesson";
import { zakiPagesFollowup } from "./zaki-pages-followup";
import { temuHunt } from "./temu-hunt";

import { productIdeas } from "./product-ideas";

import { facebookCompetitorRadar } from "./facebook-competitor-radar";

import { nightAdsRound } from "./night-ads-round";

import { seedChains } from "./seed-jobs";

import { facebookEveningPost } from "./facebook-evening-post";

export const JOB_CHAINS: readonly JobChain[] = [
  zakiPagesFollowup,
  recoveryLists,


  ...seedChains,
  endOfDayReport,

  shamOrdersRound,

  temuHunt,

  videosToBank,

  productIdeas,

  facebookCompetitorRadar,

  omsLesson,

  ...museChains,

  nightAdsRound,

  facebookEveningPost,
];
export const chainOf = (key: string): JobChain | undefined => JOB_CHAINS.find((c) => c.key === key);
