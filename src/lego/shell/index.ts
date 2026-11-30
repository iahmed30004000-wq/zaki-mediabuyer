/** Lane folder `src/lego/shell/` (LEGO PARITY · P3-5): the bottom bar, the header and the desktop sidebar of the site, in the mockup's classes. The layout (`src/app/(app)/layout.tsx`) is the one that mounts it. */
export { LegoShell } from "./shell";
export { LegoBottomNav, LegoSidebar } from "./bars";
export { LegoTopBar, useClock } from "./top-bar";
export { ShellPanels } from "./panels";
export { PLACE_ICON, iconOfPlace, CLOCK_ROOTS } from "./places";
export { ShellDataProvider, type ShellData } from "./data";
export { PLUS_ITEMS } from "./plus-items";
export { SEARCH_EVENT, CONSULTANT_EVENT, TOUR_EVENT } from "./events";
