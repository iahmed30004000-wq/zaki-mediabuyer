"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/** The panels the shell opens: the «＋», the bell, the «⋯» menu and «شو هاي الصفحة». One at a time (the mockup's one `#sheet`). */
export type ShellSheet = "plus" | "bell" | "menu" | "help";

interface Ui {
  sheet: ShellSheet | null;
  open: (s: ShellSheet) => void;
  close: () => void;
}

const Ctx = createContext<Ui | null>(null);

export function ShellUiProvider({ children }: { children: ReactNode }) {
  const [sheet, setSheet] = useState<ShellSheet | null>(null);
  const open = useCallback((s: ShellSheet) => setSheet(s), []);
  const close = useCallback(() => setSheet(null), []);
  const value = useMemo(() => ({ sheet, open, close }), [sheet, open, close]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShellUi(): Ui {
  const v = useContext(Ctx);
  if (!v) throw new Error("useShellUi: no ShellUiProvider above");
  return v;
}
