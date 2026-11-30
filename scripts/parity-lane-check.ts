/**
 * The reviewer's gate for the PARITY lanes: `npx tsx scripts/parity-lane-check.ts <lane-id> [base=origin/main]` lists the files a branch changed against `base` that its lane does not own
 * (docs/lego/parity-lanes.json, described in docs/lego/PARITY_LANES.md). Exit 1 when there is one. Same machinery as scripts/lane-check.ts (the world lanes).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { outside, overlaps, type Lane } from "../src/core/world-lanes";

const lanes = JSON.parse(readFileSync("docs/lego/parity-lanes.json", "utf8")) as Lane[];
const [id, base = "origin/main"] = process.argv.slice(2);
const lane = lanes.find((l) => l.id === id);
if (!lane) {
  console.error(`no such lane: ${id}\nlanes: ${lanes.map((l) => l.id).join(" · ")}`);
  process.exit(2);
}
const twice = overlaps(lanes);
if (twice.length) {
  console.error("two lanes own one path:", twice);
  process.exit(2);
}
const changed = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean);
const bad = outside(lane, changed);
if (bad.length) {
  console.error(`REJECT — ${lane.id} touched paths it does not own:\n${bad.map((f) => "  " + f).join("\n")}`);
  process.exit(1);
}
console.log(`OK — ${lane.id}: ${changed.length} file(s), all inside the lane`);
