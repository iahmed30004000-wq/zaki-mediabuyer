import { Pill } from "@/components/ui/pill";
import { GENERAL_WORDS } from "@/core/country-scope";

/** The word «عام» on a settings page or row that is for every country together (T11 · D184). */
export function GeneralTag() {
  return <Pill tone="neutral">{GENERAL_WORDS}</Pill>;
}

/** What a «عام» settings page says under its title: it is for every country at once, so the country in the header changes nothing here. */
export function GeneralStrip() {
  return (
    <p data-tour="general" className="rounded-card border border-border bg-surface-1 px-4 py-3 text-base text-fg">
      هاي الصفحة «{GENERAL_WORDS}»: لكل البلدان مع بعض، فالبلد اللي فوق بالهيدر ما بيغيّر شي فيها.
    </p>
  );
}
