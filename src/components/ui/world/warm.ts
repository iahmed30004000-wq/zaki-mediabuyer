/**
 * WORLD · S3 — WARMING THE WORLD'S FILES. On a slow network the office waits for the scripts it only asks for once the page is alive (hydrated): the 3D engine (≈ 170 KB). Asked for when the page's own script is read, they come down while the
 * page is still starting (the network is idle then), and the map has them the moment it wants them. Only a request for the files: nothing is built, drawn or run until the map itself starts. A browser without a window (the server) does nothing.
 *
 * T3a: when the first HTML started the world itself (the island's JSON is in the page or the registry is set), the engine is already on its way by its own address, and asking for the page's own copy of it would be a second download: nothing is asked.
 */
import { loadWorldFont } from "./font";
import { BOOT_JSON_ID } from "./island";

export function warmWorld(): void {
  if (typeof window === "undefined") return;
  if (window.__mbWorld || document.getElementById(BOOT_JSON_ID)) return;
  // the lettering of the map is in Changa, which the page no longer fetches for every route (S4, font.ts): ask for it now, beside the map's script
  void loadWorldFont();
  void import("./engine").catch(() => undefined);
}
