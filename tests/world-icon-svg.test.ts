import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PIECE_ICONS, iconByName } from "@/components/ui/piece-icons";
import { iconSvg, staticMarkup } from "@/components/ui/world/icon-svg";

/** What the world drew before: React's own server renderer. */
const viaReact = (name: string): string => {
  const Icon = iconByName(name);
  return renderToStaticMarkup(createElement(Icon, { color: "#ffffff", size: 256, strokeWidth: 2.2 })).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
};

describe("iconSvg (T2c: an icon as an svg string without react-dom/server)", () => {
  it("is the very same string React's server renderer wrote, for every icon the site has and for the fallback of an unknown name", () => {
    const names = [...Object.keys(PIECE_ICONS), "no-such-icon", ""];
    expect(names.length).toBeGreaterThan(40);
    for (const n of names) expect(iconSvg(n), n).toBe(viaReact(n));
  });

  it("is a white 256 px svg with the namespace the canvas needs", () => {
    const s = iconSvg("book-open");
    expect(s.startsWith('<svg xmlns="http://www.w3.org/2000/svg" ')).toBe(true);
    expect(s).toContain('width="256"');
    expect(s).toContain('stroke="#ffffff"');
    expect(s).toContain('stroke-width="2.2"');
  });

  it("writes text and attributes escaped, skips empty attributes, and refuses what it cannot write", () => {
    expect(staticMarkup(createElement("p", { title: 'a"b<c', hidden: false, id: undefined }, "x & <y>"))).toBe('<p title="a&quot;b&lt;c">x &amp; &lt;y&gt;</p>');
    expect(staticMarkup([null, 3, "a"])).toBe("3a");
    expect(() => staticMarkup({ type: Symbol("x"), props: {} })).toThrow();
  });
});
