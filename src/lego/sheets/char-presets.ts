/**
 * The ready pictures of the character picker, in the mockup's order (app.js:118 `CHOPT`: muse · claude · grok · red · girl · dot0…dot11), at the site's address `/world/chars/<name>.webp`
 * (the same files as `ASSETS.chars`, src/components/ui/world/assets.ts — which src/lego may not import; tests/lego-sheets.test.ts holds the two equal). Pure: the adapter reads it on the server too.
 */
export const CHAR_NAMES = ["muse", "claude", "grok", "red", "girl", "dot0", "dot1", "dot2", "dot3", "dot4", "dot5", "dot6", "dot7", "dot8", "dot9", "dot10", "dot11"] as const;
export const CHAR_PRESETS: readonly { key: string; url: string }[] = CHAR_NAMES.map((key) => ({ key, url: `/world/chars/${key}.webp` }));
