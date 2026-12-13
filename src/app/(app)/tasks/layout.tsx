import { headers } from "next/headers";
import { PlaceTabs } from "@/components/shell/place-tabs";

/** The places a task's data lives besides the list (the day board, the whole list, the results, the team's tasks): they still open, with their tabs. `/tasks` itself is the mockup's task list only (LEGO PARITY · P3-2), and a task's own page is the builder — neither shows the old tabs. */
const SECONDARY = /^\/tasks\/(day|all|results|team)(\/|$)/;

export default async function TasksLayout({ children }: { children: React.ReactNode }) {
  const path = (await headers()).get("x-pathname") ?? "";
  if (!SECONDARY.test(path)) return <>{children}</>;
  // `/tasks/results` is the place «النتائج» (step 7, D266); the other three are tabs of «المهام»
  const place = /^\/tasks\/results(\/|$)/.test(path) ? "results" : "tasks";
  return (
    <>
      <div data-tour="views">
        <PlaceTabs place={place} />
      </div>
      {children}
    </>
  );
}
