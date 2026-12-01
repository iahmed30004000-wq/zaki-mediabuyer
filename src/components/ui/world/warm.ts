/**
 * WORLD · S3 — WARMING THE WORLD'S FILES. On a slow network the office waits for two scripts it only asks for once the page is alive (hydrated): the shell of the map and the 3D engine (≈ 200 KB). Asked for when the page's own script is read, they come down while the
 * page is still starting (the network is idle then), and the map has them the moment it wants them. Only a request for the files: nothing is built, drawn or run until the map itself starts. A browser without a window (the server) does nothing.
 */
import { loadWorldFont } from "./font";

export function warmWorld(): void {
  if (typeof window === "undefined") return;
  // the lettering of the map is in Changa, which the page no longer fetches for every route (S4, font.ts): ask for it now, beside the map's two scripts
  void loadWorldFont();
  void import("./world-3d").catch(() => undefined);
  void import("./host").catch(() => undefined);
}
