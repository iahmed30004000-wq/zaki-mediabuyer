"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type ReactNode } from "react";
import { CONSULTANT_EVENT, SEARCH_EVENT } from "./events";
import { useShell } from "./shell-context";

/**
 * S4 — the three boxes that only open when somebody asks (the assistant, the search box and the panel for the team's boards and fields) are not part of the first script of a page: each is a small listener here, and the real box
 * (its sheet, its dialog, the pieces of its own — `zod`, the draft readers, the cards) comes down only when the first ask arrives. The first ask is not lost: once the real box is in the page (its own listeners are on) the same event is sent again.
 */

/** Sends `name` once, after the box beside it is mounted (a child's effects run before its parent's, so the box's own listener is on by then). */
function Replay({ name, children }: { name: string | null; children: ReactNode }) {
  useEffect(() => {
    if (name) window.dispatchEvent(new Event(name));
  }, [name]);
  return <>{children}</>;
}

const Assistant = dynamic(
  () =>
    import("./consultant").then(({ Consultant }) =>
      function AssistantMounted() {
        return (
          <Replay name={CONSULTANT_EVENT}>
            <Consultant />
          </Replay>
        );
      },
    ),
  { ssr: false },
);

const Search = dynamic(
  () =>
    import("./command-palette").then(({ CommandPalette }) =>
      function SearchMounted() {
        return (
          <Replay name={SEARCH_EVENT}>
            <CommandPalette />
          </Replay>
        );
      },
    ),
  { ssr: false },
);

const Panel = dynamic(() => import("@/components/customize/edit-panel").then((m) => m.EditPanel), { ssr: false });

/** The assistant: loaded on the first «المساعد». */
export function LazyConsultant() {
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (asked) return;
    const on = () => setAsked(true);
    window.addEventListener(CONSULTANT_EVENT, on);
    return () => window.removeEventListener(CONSULTANT_EVENT, on);
  }, [asked]);
  return asked ? <Assistant /> : null;
}

/** The search box: loaded on the first «بحث» (the header's menu) or Ctrl/⌘ + K. */
export function LazyCommandPalette() {
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (asked) return;
    const on = () => setAsked(true);
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        // the browser's own «Ctrl+K» must not run; the box opens as soon as it is here
        e.preventDefault();
        setAsked(true);
      }
    };
    window.addEventListener(SEARCH_EVENT, on);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener(SEARCH_EVENT, on);
      window.removeEventListener("keydown", key);
    };
  }, [asked]);
  return asked ? <Search /> : null;
}

/** The owner's panel for the boards and fields of the team's tasks: loaded the first time it is asked for (and then kept, so it can close with its own motion). */
export function LazyEditPanel() {
  const { panel, canEdit } = useShell();
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (panel.open && canEdit) setAsked(true);
  }, [panel.open, canEdit]);
  return asked ? <Panel /> : null;
}
