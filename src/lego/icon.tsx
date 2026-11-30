/**
 * `<Icon n="receipt"/>` = the mockup's `I('receipt')`: `<svg class="i" aria-hidden="true"><use href="#i-receipt"/></svg>`. The name is a key of the sprite
 * (src/lego/sprite.tsx, generated from the mockup; tests/lego-sprite.test.ts holds that every icon the mockup names is in it). Size and colour come from `.lego .i`
 * (1.2em, `currentColor`) — pass nothing else.
 */
export function Icon({ n }: { n: string }) {
  return (
    <svg className="i" aria-hidden="true">
      <use href={`#i-${n}`} />
    </svg>
  );
}
