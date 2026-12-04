/** The addresses of the country screens (T11 · D179), kept apart from the screens' words. */
export const COUNTRY_URL = {
  assign: "/api/country/assign",
  market: "/api/country/market",
  split: "/api/country/split",
  unplaced: "/tasks/all?unplaced=1",
} as const;
