"use client";
import { useSyncExternalStore } from "react";

// Host-screen preference: move players next to whoever they aim at (kept in localStorage).
const KEY = "snowball-seating";
const listeners = new Set<() => void>();

function groupOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function toggleGrouping() {
  try {
    localStorage.setItem(KEY, groupOn() ? "off" : "on");
  } catch {}
  listeners.forEach((l) => l());
}

export function useGroupingOn(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    groupOn,
    () => true,
  );
}
