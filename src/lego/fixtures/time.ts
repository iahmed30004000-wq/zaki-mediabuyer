/**
 * THE PARITY CLOCK. The mockup's seed data (docs/lego/world-pack/mockup/src/data.js) was drawn at a moment where the goals are 2.1 days into their week and 29.1 into their month;
 * the harness freezes the world at that moment (02:24 in Amman, a Tuesday) so the site and the mockup agree on every number and on the hands of the office clock.
 */
export const PARITY_NOW = "2026-11-09T23:24:00.000Z";
export const parityNow = (): Date => new Date(PARITY_NOW);
