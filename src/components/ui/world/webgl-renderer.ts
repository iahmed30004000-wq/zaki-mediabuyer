/**
 * WORLD · T3a — THE RENDERER, in a file of its own. `WebGLRenderer` and its shaders are the biggest part of three.js (about half of the engine's bytes). The standalone engine (scripts/world-engine-build.mjs) loads three.js from its per-file sources, so
 * this import gives a file that holds the renderer and its shader library and nothing the rest of the engine already has; the browser asks for it with the engine's entry, in parallel — and the host builds the whole scene while it is still coming, the
 * renderer is only needed to draw. In the page's own copy of the engine (a development server) it is only another chunk.
 */
import { WebGLRenderer } from "three";

/**
 * The renderer the world draws with, on the canvas the host made: antialiased, opaque. `context`: the WebGL context the first HTML's script already made on that canvas, with the attributes three.js asks for itself (`WORLD_GL_ATTRS`, island.ts);
 * the renderer then reads «alpha» from the context (true) where it would have been told `false`, which only changes the colour the buffer is cleared with at first (alpha 0 instead of 1): put back.
 */
export function createRenderer(canvas: HTMLCanvasElement, context?: WebGL2RenderingContext | null): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas, ...(context ? { context } : {}), antialias: true, alpha: false });
  if (context) renderer.setClearAlpha(1);
  return renderer;
}
