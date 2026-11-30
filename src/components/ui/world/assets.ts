/**
 * LANE W1-assets — the models and pictures of the world, as addresses under `/world` (public). The files are copied from `docs/lego/world-pack/assets` by this lane: `public/world/models/*.glb` and `public/world/chars/*.webp`.
 */
const MODEL_NAMES = ["Casual_Male", "Casual2_Male", "Casual3_Male", "Casual_Female", "Casual2_Female", "Suit_Male", "Suit_Female", "RobotExpressive"] as const;
const CHAR_NAMES = ["muse", "claude", "grok", "red", "girl", "dot0", "dot1", "dot2", "dot3", "dot4", "dot5", "dot6", "dot7", "dot8", "dot9", "dot10", "dot11"] as const;

const addresses = (names: readonly string[], dir: string, ext: string): Record<string, string> =>
  Object.fromEntries(names.map((n) => [n, `/world/${dir}/${n}.${ext}`]));

export const ASSETS: { models: Record<string, string>; chars: Record<string, string> } = {
  models: addresses(MODEL_NAMES, "models", "glb"),
  chars: addresses(CHAR_NAMES, "chars", "webp"),
};

/** The pictures a desk can be given as a preset (the character picker's grid), in order. */
export const CHAR_PRESETS: readonly { key: string; url: string }[] = CHAR_NAMES.map((key) => ({ key, url: ASSETS.chars[key]! }));

/** The preset keys whose picture is the default for a desk of that preset with no avatar of his own. */
export const DEFAULT_AVATAR_PRESETS: Readonly<Record<string, string>> = { muse: "muse", claude: "claude", grok: "grok" };
