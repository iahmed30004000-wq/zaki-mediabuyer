import { SPRITE_URL } from "./sprite-url";

/**
 * `<Icon n="receipt"/>` = the mockup's `I('receipt')`: `<svg class="i" aria-hidden="true"><use href="…/lego-sprite.svg?v=…#i-receipt"/></svg>` — D206: the sprite is a file the browser keeps, not a block written into every page. The name is a key of the sprite
 * (src/lego/sprite.tsx, generated from the mockup; tests/lego-sprite.test.ts holds that every icon the mockup names is in it). Size and colour come from `.lego .i`
 * (1.2em, `currentColor`) — pass nothing else.
 */
export function Icon({ n }: { n: string }) {
  return (
    <svg className="i" aria-hidden="true">
      <use href={`${SPRITE_URL}#i-${n}`} />
    </svg>
  );
}
