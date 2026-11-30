/**
 * The shell asks the site's own boxes to open with window events (src/lego may not import the site's components, so the names are written here and tests/lego-shell.test.ts holds that they are the very
 * names the components listen to): the search box, the assistant, and the page tour.
 */
export const SEARCH_EVENT = "mb:search";
export const CONSULTANT_EVENT = "mb:consultant";
export const TOUR_EVENT = "mb:tour";
