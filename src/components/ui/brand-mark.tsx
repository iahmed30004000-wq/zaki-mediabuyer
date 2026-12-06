import { APP_LOGO } from "@/lib/brand";
import { cn } from "@/lib/utils";

/**
 * The mark of the product (D223): the logo of Zaki Task — a white dolphin as a check mark on purple, one picture in both themes (`public/brand/zaki-task-logo.webp`, a 512×512 square).
 * The picture is the identity, so no colour is written here. The size comes from the caller (`size-8`, `size-14`); the corners are rounded here, the picture itself is a full square.
 */
export function BrandMark({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a fixed local file with its size written (the image optimizer is off, next.config.mjs)
  return <img src={APP_LOGO} alt="" width={512} height={512} decoding="async" className={cn("size-9 shrink-0 rounded-[22%]", className)} aria-hidden="true" />;
}
