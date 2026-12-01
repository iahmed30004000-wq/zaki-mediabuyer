/**
 * The names of the window events the shell sends to open the site's own boxes (S4: a file of its own, so the small listeners in `lazy-shell.tsx` know them without carrying the boxes). src/lego/shell/events.ts writes the same names (it may not import
 * components); tests/lego-shell.test.ts holds that they agree.
 */
/** Opens the search box from anywhere (the header's button sends it). */
export const SEARCH_EVENT = "mb:search";
/** Opens the assistant (fired by the header's menu). */
export const CONSULTANT_EVENT = "mb:consultant";
