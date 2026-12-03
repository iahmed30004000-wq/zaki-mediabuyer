/** The addresses of «البلدان والمتاجر» (T10 · D173), kept apart from the screen's words. */
export const PLACES_URL = {
  countries: "/api/places/countries",
  stores: "/api/places/stores",
  country: (key: string) => `/api/places/countries/${key}`,
  store: (key: string) => `/api/places/stores/${key}`,
  page: (metaId: string) => `/api/places/pages/${metaId}`,
} as const;
