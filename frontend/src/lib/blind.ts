"use client";

import { useSyncExternalStore } from "react";

/**
 * "Blind view": hide candidate names and show neutral labels instead. On by default, so the
 * screen shows what the scoring models saw. Stored in localStorage; no names are sent anywhere.
 */
const KEY = "hireloop.blind";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useBlind(): [boolean, (value: boolean) => void] {
  const blind = useSyncExternalStore(subscribe, read, () => true);
  const set = (value: boolean) => {
    try {
      localStorage.setItem(KEY, value ? "1" : "0");
    } catch {
      /* storage unavailable: the toggle simply will not persist */
    }
    listeners.forEach((l) => l());
  };
  return [blind, set];
}
