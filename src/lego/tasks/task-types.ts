import type { WordState } from "@/core/state-word";

/** One past run of the task as the page lists it (the serialisable part of `JobRunLine`, src/lib/tasks-view.ts). */
export interface JobRunLineData {
  id: string;
  state: WordState;
  startedAt: string;
  duration: string | null;
  line: string | null;
  href: string;
}
