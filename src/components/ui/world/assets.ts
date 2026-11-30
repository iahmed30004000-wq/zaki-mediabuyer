/**
 * LANE W1-assets — the models and pictures of the world, as addresses under `/world` (public). The files are copied from `docs/lego/world-pack/assets` by this lane: `public/world/models/*.glb` and `public/world/chars/*.webp`.
 * STUB from Phase 0: the lane fills the two lists (the eight models, the seventeen pictures: muse · claude · grok · red · girl · dot0…dot11) and the presets that have a picture by default. Owned paths: this file and `public/world/**`.
 */
export const ASSETS: { models: Record<string, string>; chars: Record<string, string> } = { models: {}, chars: {} };

/** The pictures a desk can be given as a preset (the character picker's grid), in order. */
export const CHAR_PRESETS: readonly { key: string; url: string }[] = [];

/** The preset keys whose picture is the default for a desk of that preset with no avatar of his own. */
export const DEFAULT_AVATAR_PRESETS: Readonly<Record<string, string>> = {};
