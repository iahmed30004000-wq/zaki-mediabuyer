"use client";

import { ExternalLink } from "lucide-react";
import { Modal } from "@/components/ui/modal";

/**
 * A video of the owner's Drive played INSIDE the site (D347): the Drive file's own player in a frame, on top of the page, so he never leaves it. Only a Drive preview address is ever framed (the cards build it from the file id),
 * sandboxed, with no referrer. The link under it is the way out when Drive refuses to play a file (a file that is not shared with the viewer).
 */
export function VideoPlayer({ open, onClose, title, previewUrl, openUrl }: { open: boolean; onClose: () => void; title: string; previewUrl: string | null; openUrl: string | null }) {
  return (
    <Modal open={open} title={title} onClose={onClose}>
      {previewUrl && /^https:\/\/drive\.google\.com\//.test(previewUrl) ? (
        <iframe src={previewUrl} title={title} allow="autoplay; fullscreen" allowFullScreen sandbox="allow-scripts allow-same-origin allow-presentation" referrerPolicy="no-referrer" className="mx-auto aspect-[9/16] max-h-[70vh] w-full max-w-sm rounded-lg border border-border bg-surface-2" />
      ) : (
        <p className="text-base text-fg-muted">ما في فيديو مربوط بهالبطاقة.</p>
      )}
      {openUrl ? (
        <a href={openUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-1 text-base font-semibold text-accent hover:underline">
          ما اشتغل؟ افتحه بالدرايف <ExternalLink className="size-3.5" aria-hidden />
        </a>
      ) : null}
    </Modal>
  );
}
