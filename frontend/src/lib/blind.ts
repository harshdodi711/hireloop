"use client";

import { useSyncExternalStore } from "react";

/**
 * "Hide names": show neutral labels (Candidate 01, 02…) instead of names, the way the scoring
 * models see people. Off by default so a new user can tell who is who. Stored in localStorage;
 * no names are sent anywhere.
 */
const KEY = "hireloop.blind";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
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
  const blind = useSyncExternalStore(subscribe, read, () => false);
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
