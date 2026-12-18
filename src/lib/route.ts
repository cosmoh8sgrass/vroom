import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
addEventListener("popstate", () => listeners.forEach((l) => l()));

export function go(path: string, replace = false): void {
  history[replace ? "replaceState" : "pushState"](null, "", path);
  scrollTo(0, 0);
  listeners.forEach((l) => l());
}

export const usePath = (): string =>
  useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => location.pathname);
