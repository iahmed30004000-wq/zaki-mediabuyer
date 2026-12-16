"use client";

import { useCallback, useSyncExternalStore } from "react";

/** A choice one person keeps on this device (the view of a screen, a named filter): read from the device's own storage, the same on every tab, and never an error when the storage is closed (the default is used). */
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", l);
  };
};

export function readSaved(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function useSaved(key: string): [string | null, (value: string | null) => void] {
  const value = useSyncExternalStore(subscribe, () => readSaved(key), () => null);
  const set = useCallback(
    (v: string | null) => {
      try {
        if (v === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, v);
      } catch {
        /* storage closed: the choice lives only until the page closes */
      }
      emit();
    },
    [key],
  );
  return [value, set];
}
