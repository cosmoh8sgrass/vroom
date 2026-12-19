import { afterEach, beforeEach, expect, test, vi } from "vitest";

/** A browser's wake lock, as far as these tests need one. */
function browser({ refuse = false } = {}) {
  const page = { hidden: false, listeners: [] as (() => void)[] };
  const held: { released: boolean; drop: () => void }[] = [];
  let asked = 0;
  vi.stubGlobal("document", {
    get hidden() { return page.hidden; },
    addEventListener: (type: string, listener: () => void) => { if (type === "visibilitychange") page.listeners.push(listener); },
  });
  vi.stubGlobal("navigator", {
    wakeLock: {
      request: (type: string) => {
        asked++;
        if (refuse || type !== "screen") return Promise.reject(new DOMException("Not now", "NotAllowedError"));
        const listeners: (() => void)[] = [];
        const lock = {
          released: false,
          drop: () => { lock.released = true; listeners.forEach((l) => l()); },
          addEventListener: (type: string, listener: () => void) => { if (type === "release") listeners.push(listener); },
          release: () => { lock.drop(); return Promise.resolve(); },
        };
        held.push(lock);
        return Promise.resolve(lock);
      },
    },
  });
  return {
    get asked() { return asked; },
    /** True while the screen is being kept on. */
    get on() { return held.some((l) => !l.released); },
    /** Switching tabs or locking the phone: the browser lets go of the lock by itself. */
    hide() { page.hidden = true; held.forEach((l) => { if (!l.released) l.drop(); }); page.listeners.forEach((l) => l()); },
    show() { page.hidden = false; page.listeners.forEach((l) => l()); },
  };
}

const settle = () => new Promise((done) => setTimeout(done, 0));

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

test("keeps the screen on while any reason holds, and lets it sleep once none does", async () => {
  const screen = browser();
  const { keepAwake } = await import("./wakelock");
  const mic = keepAwake();
  const race = keepAwake();
  mic(true);
  race(true);
  await settle();
  expect(screen.on).toBe(true);
  expect(screen.asked).toBe(1);
  mic(false);
  await settle();
  expect(screen.on).toBe(true);
  race(false);
  await settle();
  expect(screen.on).toBe(false);
});

test("asks again when the page comes back, as the browser drops the lock when it is hidden", async () => {
  const screen = browser();
  const { keepAwake } = await import("./wakelock");
  keepAwake()(true);
  await settle();
  screen.hide();
  await settle();
  expect(screen.on).toBe(false);
  screen.show();
  await settle();
  expect(screen.on).toBe(true);
});

test("doesn't ask while hidden, or come back to a page nobody needs awake", async () => {
  const screen = browser();
  const { keepAwake } = await import("./wakelock");
  const race = keepAwake();
  screen.hide();
  race(true);
  await settle();
  expect(screen.asked).toBe(0);
  race(false);
  screen.show();
  await settle();
  expect(screen.asked).toBe(0);
});

test("lets go of a lock that arrives after the reason for it has ended", async () => {
  const screen = browser();
  const { keepAwake } = await import("./wakelock");
  const race = keepAwake();
  race(true);
  race(false);
  await settle();
  expect(screen.asked).toBe(1);
  expect(screen.on).toBe(false);
});

test("a refused lock is no error, and isn't asked for again every frame", async () => {
  const screen = browser({ refuse: true });
  const { keepAwake } = await import("./wakelock");
  const race = keepAwake();
  for (let i = 0; i < 5; i++) race(true);
  await settle();
  expect(screen.asked).toBe(1);
  expect(screen.on).toBe(false);
});

test("does nothing in a browser without a wake lock", async () => {
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("document", undefined);
  const { keepAwake } = await import("./wakelock");
  expect(() => { keepAwake()(true); }).not.toThrow();
});
