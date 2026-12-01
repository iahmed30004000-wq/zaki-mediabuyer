import type { ReactNode } from "react";
import "./tasks.css";

/**
 * The mockup's phone frame (`#app` with the top bar · `#view` · `#dock`; the top bar is a class here, not `#top`: the site's own header in the shell already is the page's one `#top`) placed inside the site's page: one column of at most 520px on the floor colour. The mockup's bottom bar (`#nav`) is the site's own (the shell lane), so it is not drawn here.
 */
export function Frame({ top, dock, children }: { top?: ReactNode; dock?: ReactNode; children: ReactNode }) {
  return (
    <div id="app" className="tk-app">
      {top ? <header className="tk-top">{top}</header> : null}
      <main id="view">{children}</main>
      {dock ? <div id="dock">{dock}</div> : null}
    </div>
  );
}
