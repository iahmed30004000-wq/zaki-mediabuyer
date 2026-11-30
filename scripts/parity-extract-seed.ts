/**
 * LEGO PARITY P6 — reads the MOCKUP's own seed data (docs/lego/world-pack/mockup/src/data.js, evaluated as it is in a sandbox: it only declares data and pure functions) and writes
 * `src/lego/fixtures/mockup-seed.json`: the piece kinds `T`, the families `FAM`, the next-piece suggestions `SUG`, the systems `S`, the actors `A0`, their links `LK0` and the seven tasks.
 * The parity harness (`/dev/parity/tasks`) draws the tasks screens from that file, so the data is the mockup's, not a re-typing of it. tests/parity-harness.test.ts fails when the file is not what this script writes.
 *
 *   npx tsx scripts/parity-extract-seed.ts          (writes the file)
 */
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";

export const SEED_SOURCE = "docs/lego/world-pack/mockup/src/data.js";
export const SEED_FILE = "src/lego/fixtures/mockup-seed.json";

/** The mockup's data as plain JSON (functions such as `TPL[].mk` are left out). */
export function extractSeed(): unknown {
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(SEED_SOURCE, "utf8") + "\n;globalThis.__seed = { FAM, FORD, S, T, SUG, A0, LK0, DAYS, tasks: seedTasks(), rules: seedRules(), goals: seedGoals() };", ctx);
  return JSON.parse(JSON.stringify((ctx as { __seed: unknown }).__seed));
}

export const seedJson = (): string => JSON.stringify(extractSeed(), null, 1) + "\n";

if (process.argv[1] && /parity-extract-seed/.test(process.argv[1])) {
  writeFileSync(SEED_FILE, seedJson());
  console.log(`wrote ${SEED_FILE}`);
}
