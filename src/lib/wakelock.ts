// A phone left alone dims and locks after half a minute or so, and a hidden page loses its mic
// and its race. Somebody talking into a phone, or watching one, isn't touching it.

const holding = new Set<object>();
let lock: WakeLockSentinel | null = null;
let asking = false;
let watching = false;

function sync(): void {
  const wakeLock = typeof navigator === "undefined" ? undefined : (navigator as Partial<Navigator>).wakeLock;
  if (!wakeLock || typeof document === "undefined") return;
  if (!watching) {
    watching = true;
    // The browser lets go by itself whenever the page is hidden, and never asks again.
    document.addEventListener("visibilitychange", sync);
  }
  const want = holding.size > 0 && !document.hidden;
  if (want && !lock && !asking) {
    asking = true;
    // Refused on low battery, in some frames, and by some browsers for no stated reason: the screen just sleeps as before.
    Promise.resolve()
      .then(() => wakeLock.request("screen"))
      .then((got) => {
        asking = false;
        lock = got;
        got.addEventListener("release", () => { if (lock === got) lock = null; });
        // Whatever wanted it may have finished while the browser was answering.
        sync();
      }, () => { asking = false; });
  } else if (!want && lock) {
    const was = lock;
    lock = null;
    was.release().catch(() => undefined);
  }
}

/**
 * One reason to keep the screen on. It stays on while any reason says so and the page is in view.
 * Cheap to call every frame: only a change does anything.
 */
export function keepAwake(): (on: boolean) => void {
  const reason = {};
  return (on) => {
    if (on === holding.has(reason)) return;
    if (on) holding.add(reason);
    else holding.delete(reason);
    sync();
  };
}
