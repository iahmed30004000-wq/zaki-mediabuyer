import type { ReactNode } from "react";
import { LegoRoot } from "../root";
import { LegoToastScope } from "../sheets";
import { LegoBottomNav, LegoSidebar } from "./bars";
import { OfflineNote } from "./offline";
import { ShellPanels } from "./panels";
import { LegoTopBar } from "./top-bar";
import { ShellDataProvider, type ShellData } from "./data";
import { ShellUiProvider } from "./ui";
import "./shell.css";

/**
 * THE SHELL (LEGO PARITY · P3-5): the header, the bottom bar (phone) or the side bar (≥ 900 px) and the panels they open — all in the mockup's classes and tokens, inside ONE `<LegoRoot>` that holds only the bars
 * (each is `position:fixed`; see shell.css for why the page is not inside `.lego`). The page (`children`) sits beside it in a plain column; a mockup screen brings its own `<LegoRoot>`, a page of the site's own keeps
 * its look. `data` is what the layout read about the person; `stop` is the site's full-stop button (its two confirmations are the site's own; only the button is dressed here); `banner` is whatever the layout wants at the top of the page (the demo line, only when the site is on the demo data).
 */
export function LegoShell({ data, stop, country, banner, children }: { data: ShellData; stop?: ReactNode; /** T11: the country switcher of the whole site */ country?: ReactNode; banner?: ReactNode; children: ReactNode }) {
  return (
    <LegoToastScope>
      <div className="shl">
        <LegoRoot chrome className="shl-chrome">
          <ShellDataProvider value={data}>
            <ShellUiProvider>
              <LegoSidebar />
              <LegoTopBar stop={stop} country={country} />
              <LegoBottomNav />
              <ShellPanels />
            </ShellUiProvider>
          </ShellDataProvider>
        </LegoRoot>
        <div className="shl-col">
          <OfflineNote />
          {banner}
          <main className="shl-main">{children}</main>
        </div>
      </div>
    </LegoToastScope>
  );
}
