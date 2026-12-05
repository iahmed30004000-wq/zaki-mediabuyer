/**
 * The pure parts of the sheet (mockup app.js `sheet` / `closeSheet` / the drag IIFE at the end of the file): the history entry, the drag threshold and the Tab trap.
 * No React and no `window` here — the sheet hands in the browser's pieces, the tests hand in fakes.
 */

/** app.js:445 `dy>90`: a pull of more than 90 px down closes the sheet. */
export const DRAG_CLOSE_PX = 90;
/** app.js:445 `transform .18s ease-out`: how the sheet slides back when it is let go below the threshold. */
export const DRAG_BACK_TRANSITION = "transform .18s ease-out";

/** How far the sheet follows the finger: only downwards (app.js:444 `if(dy>0)`), never up. */
export const dragOffset = (y0: number, y: number): number => Math.max(0, y - y0);
/** Does letting go here close the sheet? (strictly past the threshold, like the mockup) */
export const dragCloses = (dy: number): boolean => dy > DRAG_CLOSE_PX;

/**
 * Where a touch may start a drag (app.js:443): on the grab bar or the title row, or anywhere in the body when the body is scrolled to its top and the touch is not on a field.
 * `onHandle` = the target is inside `.grab,.sh-h`; `bodyScrollTop` = the scroll of `.sh-b` (null when there is no body); `onField` = the target is inside an input / textarea.
 */
export function dragStarts(t: { onHandle: boolean; bodyScrollTop: number | null; onField: boolean }): boolean {
  return t.onHandle || (t.bodyScrollTop !== null && t.bodyScrollTop <= 0 && !t.onField);
}

/** The browser's history, as the sheet uses it (a fake in the tests). */
export interface HistoryEnv {
  /** `history.state`'s `sh` flag: is the entry the mockup pushes the current one? */
  hasEntry(): boolean;
  push(): void;
  back(): void;
  /** the entry stays in the history but stops being the sheet's (`sh` removed from its state, everything else kept): used when a link inside the sheet is followed */
  release(): void;
  /** run after the current task (the mockup's `setTimeout(…,0)`) */
  later(fn: () => void): void;
}

/**
 * The history entry of the open sheet (app.js:96–97 + :441): the first sheet that opens pushes `{sh:1}` so the phone's Back closes it (the page listens to `popstate`);
 * a sheet that closes any other way (scrim, ×, Escape, a pick) goes back over that entry — unless another sheet opened in the same task (a pick that opens the next sheet keeps the one entry),
 * or a link inside it was followed (`leave`: the entry is kept, and the navigation goes on).
 */
export function createSheetHistory(env: HistoryEnv) {
  let open = 0;
  let leaving = false;
  return {
    opened(): void {
      open++;
      if (!env.hasEntry()) env.push();
    },
    /**
     * A link inside the sheet was followed (a tap on «الإعدادات», a bell notice…): the navigation owns the history now. Going back over the sheet's entry would pop the page while the
     * next one is still loading, and the router takes that pop as «stay here»: the tap did nothing (the phone report of the settings that did not open). So the entry is kept, just no longer the sheet's.
     */
    leave(): void {
      leaving = true;
    },
    closed(): void {
      open = Math.max(0, open - 1);
      env.later(() => {
        if (open === 0 && env.hasEntry()) {
          if (leaving) env.release();
          else env.back();
        }
        if (open === 0) leaving = false;
      });
    },
    get openCount(): number {
      return open;
    },
  };
}

export const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Where Tab goes inside the trap: the index to focus, `"self"` (nothing inside can take focus: keep it on the sheet), or null to let the browser move on its own (inside the list, not at an end). `at` = the index of the focused element (-1 = the sheet itself or outside). */
export function trapTarget(count: number, at: number, shift: boolean): number | "self" | null {
  if (count <= 0) return "self";
  if (shift) return at <= 0 ? count - 1 : null;
  return at < 0 || at === count - 1 ? 0 : null;
}
