/**
 * LANE P3-tasks — the icon names the tasks screens use, in the mockup's own vocabulary (Phosphor, the sprite in src/lego/sprite.tsx).
 * `KIND_ICON` is the `ic` of each piece kind in the mockup's `T` (data.js:94); the site's pieces are the same 40 kinds (src/core/pieces.ts), so the key is the piece key.
 * `SYS_ICON` maps the site's starter systems (lucide names in `STARTER_SYSTEMS`) to the nearest icon the sprite has. Pure.
 */
export const KIND_ICON: Readonly<Record<string, string>> = {
  read: "book-open", search: "magnifying-glass", watch: "binoculars", dedupe: "broom", filter: "funnel", top: "trophy", calc: "calculator", compare: "scales", count: "list-numbers", match: "puzzle-piece",
  split: "arrows-split", name: "tag", sum: "article", classify: "folders", score: "star", write: "pen-nib", extract: "highlighter", see: "eye", deep: "flask", image: "image", voice: "microphone",
  video: "film-slate", approve: "hand-palm", if: "signpost", wait: "hourglass-medium", hand: "handshake", ask: "chat-circle-dots", remind: "bell-ringing", draft: "file-text", audit: "detective",
  msg: "envelope-simple", post: "megaphone", rows: "table", save: "floppy-disk", upload: "cloud-arrow-up", publish: "newspaper", card: "kanban", act: "cursor-click", actif: "lightning", notify: "bell",
};

/** The old free-text step (a node written before pieces existed). */
export const FREE_ICON = "file-text";
/** The start piece. */
export const TRIGGER_ICON = "alarm";
/** A task with no piece yet. */
export const TASK_ICON_DEFAULT = "rocket";

export const SYS_ICON: Readonly<Record<string, string>> = {
  orders: "receipt", workspace: "chats-circle", landing: "browser", replies: "chat-teardrop-dots", videobank: "film-reel", mediabuyer: "chart-line-up", adsmanager: "megaphone-simple", adlibrary: "books",
  fbgroups: "users-three", fbpages: "flag-banner", instagram: "camera", tiktok: "music-notes", youtube: "play-circle", x: "chat-circle", store: "storefront", whatsapp: "chat-circle", telegram: "paper-plane-tilt",
  email: "envelope-simple", sheets: "table", drive: "folder", shipping: "truck", web: "globe", imagetool: "image", voicetool: "microphone", videotool: "film-slate", device: "laptop", n8n: "plugs",
};
export const SYS_ICON_DEFAULT = "plugs-connected";

export const kindIcon = (key: string): string => KIND_ICON[key] ?? FREE_ICON;
export const sysIcon = (key: string): string => SYS_ICON[key] ?? SYS_ICON_DEFAULT;
