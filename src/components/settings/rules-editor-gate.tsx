"use client";

import { useEffect, useRef, useState } from "react";
import { RulesEditor } from "./rules-editor";

type Props = React.ComponentProps<typeof RulesEditor>;

/**
 * D213: «أحكام الحملات» is ~60 fields in a fold that is shut when the page opens, and its server-drawn form was 37 KB of the page. The form is drawn when the fold is opened (the page itself only carries the numbers); with no
 * script, or with the fold already open, it is drawn at once.
 */
export function RulesEditorGate(props: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const d = ref.current?.closest("details");
    if (!d || d.open) {
      setOn(true);
      return;
    }
    const f = () => {
      if (d.open) setOn(true);
    };
    d.addEventListener("toggle", f);
    return () => d.removeEventListener("toggle", f);
  }, []);
  return <div ref={ref}>{on ? <RulesEditor {...props} /> : <p className="text-base text-fg-muted">بتنفتح لما تفتح هالطيّة.</p>}</div>;
}
