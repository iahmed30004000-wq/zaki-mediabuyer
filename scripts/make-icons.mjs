// The app icons of Zaki Task (D223) from the ONE source logo: public/brand/zaki-task-logo.webp (512×512 WebP, a full square — the white dolphin as a check mark on purple).
// `node scripts/make-icons.mjs` — writes public/icons/*.png (any · maskable · apple-touch · favicons) and public/favicon.ico; run again only if the logo changes.
import fs from "node:fs";
import sharp from "sharp";

const SRC = "public/brand/zaki-task-logo.webp";
const src = await sharp(SRC).ensureAlpha().toBuffer();
const out = (name) => `public/icons/${name}.png`;

// any: the square as it is, at each size
for (const [name, size] of [["icon-512", 512], ["icon-192", 192], ["apple-touch", 180], ["favicon-48", 48], ["favicon-32", 32], ["favicon-16", 16]]) {
  await sharp(src).resize(size, size).png().toFile(out(name));
  console.log(out(name));
}

// maskable: the phone cuts a circle of 80% (radius 40%) out of the middle. The logo has a thin light edge line near its border, so the outer 24px are cut off first; what is left shrinks (78% of the original scale) so the drawing stays inside the
// safe circle, over the logo's own colours blown up and blurred (the edges match, no seam).
const SIZE = 512;
const EDGE = 30;
const SCALE = 0.78;
// the backdrop is the logo's own gradient, smooth: the four corner colours of the picture (read at the corners, an inch in) stretched over the whole square (bilinear) — no drawing and no edge line in it
const { data: px, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const at = (x, y) => [0, 1, 2].map((c) => px[(y * info.width + x) * 3 + c]);
const near = 6;
const corners = [at(near, near), at(SIZE - 1 - near, near), at(near, SIZE - 1 - near), at(SIZE - 1 - near, SIZE - 1 - near)].flat();
const backdrop = await sharp(Buffer.from(corners), { raw: { width: 2, height: 2, channels: 3 } }).resize(SIZE, SIZE, { kernel: "linear" }).png().toBuffer();
const innerSize = Math.round((SIZE - 2 * EDGE) * SCALE);
const cut = await sharp(src).extract({ left: EDGE, top: EDGE, width: SIZE - 2 * EDGE, height: SIZE - 2 * EDGE }).resize(innerSize, innerSize).toBuffer();
// the edge of the smaller picture fades into the backdrop (a soft mask), so no square shows
const fade = Math.round(innerSize * 0.06);
const soft = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${innerSize}" height="${innerSize}"><rect x="${fade}" y="${fade}" width="${innerSize - 2 * fade}" height="${innerSize - 2 * fade}" fill="#fff"/></svg>`)).blur(fade / 2).toBuffer();
const mark = await sharp(cut).composite([{ input: soft, blend: "dest-in" }]).png().toBuffer();
await sharp(backdrop).composite([{ input: mark, gravity: "centre" }]).png().toFile(out("maskable-512"));
console.log(out("maskable-512"));

// favicon.ico: three PNGs (16 · 32 · 48) in one ICO file
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => sharp(src).resize(s, s).png().toBuffer()));
const head = Buffer.alloc(6);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const entries = pngs.map((p, i) => {
  const e = Buffer.alloc(16);
  e.writeUInt8(sizes[i], 0);
  e.writeUInt8(sizes[i], 1);
  e.writeUInt16LE(1, 4);
  e.writeUInt16LE(32, 6);
  e.writeUInt32LE(p.length, 8);
  e.writeUInt32LE(offset, 12);
  offset += p.length;
  return e;
});
fs.writeFileSync("public/favicon.ico", Buffer.concat([head, ...entries, ...pngs]));
console.log("public/favicon.ico");
