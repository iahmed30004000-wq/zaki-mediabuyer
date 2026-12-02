/**
 * WORLD · T3a — the part of React the 3D engine's bundle touches, and nothing more. The engine writes the little icons of its signs as svg strings (`icon-svg.ts`) from lucide's icon components, and those only call `createElement` and
 * `forwardRef` — they never render anything on a page. The standalone engine file (scripts/world-engine-build.mjs) gets this instead of React itself (≈ 8 KB gz less, and no second React); `staticMarkup` in `icon-svg.ts` reads the
 * element trees these two functions make, and tests/world-engine-build.test.ts holds that the string it writes is the same as with the real React for every icon the site has.
 */
export function createElement(type, props, ...children) {
  const p = { ...(props ?? {}) };
  delete p.key;
  if (children.length === 1) p.children = children[0];
  else if (children.length > 1) p.children = children;
  return { type, props: p };
}

export function forwardRef(render) {
  return { render };
}
