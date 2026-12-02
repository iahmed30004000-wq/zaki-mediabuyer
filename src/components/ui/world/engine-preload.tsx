/**
 * WORLD · T3a — «tell the browser about the standalone engine in the page's HEAD». React 19 hoists a `<link rel="modulepreload">` into the document's head, so the browser asks for the engine's files with the first bytes of the page, at high priority
 * (the same addresses are in the answer's `Link` header: next.config.mjs). The inline bootstrap in the island imports the entry by the same address, which is then already on its way. It draws nothing. (Replaces `EngineHint`, which does the same for
 * the page's own copy of the engine, when the standalone file exists.)
 */
import type { EngineRef } from "./island";

export function EnginePreload({ engine }: { engine: EngineRef }) {
  return (
    <>
      {[engine.entry, ...engine.preload].map((href) => (
        <link key={href} rel="modulepreload" href={href} fetchPriority="high" />
      ))}
    </>
  );
}
