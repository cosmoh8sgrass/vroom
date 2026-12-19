import { afterEach, expect, test, vi } from "vitest";
import { sound } from "./sound";

/** A running audio context that only notes what gets played, and clips that arrive when the test says so. */
function rig() {
  const started: string[] = [];
  const waiting = new Map<string, () => void>();
  const context = {
    state: "running",
    decodeAudioData: async (bytes: ArrayBuffer & { url?: string }) => ({ duration: 4, url: bytes.url }),
    createBufferSource: () => {
      const source = { buffer: null as { url?: string } | null, connect() {}, start() { started.push(source.buffer?.url ?? "?"); }, stop() {}, onended: null };
      return source;
    },
  };
  Object.assign(sound as object, { context, voices: {}, sfx: { duck() {} }, clips: new Map(), on: true });
  vi.stubGlobal("fetch", (url: string) => new Promise((done) => {
    waiting.set(url, () => done({ arrayBuffer: async () => Object.assign(new ArrayBuffer(8), { url }) }));
  }));
  const arrive = async (url: string) => {
    waiting.get(url)!();
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  };
  return { started, arrive };
}

afterEach(() => { vi.unstubAllGlobals(); });

test("plays a line once it has arrived, and says so", async () => {
  const { started, arrive } = rig();
  const said = sound.say("line.mp3");
  await arrive("line.mp3");
  expect(await said).toBe(true);
  expect(started).toEqual(["line.mp3"]);
});

test("a line still on its way when everything is hushed never starts", async () => {
  const { started, arrive } = rig();
  const said = sound.say("recap.mp3");
  sound.hush();
  await arrive("recap.mp3");
  expect(await said).toBe(false);
  expect(started).toEqual([]);
});

test("the newest line wins, whichever arrives first", async () => {
  const { started, arrive } = rig();
  const winner = sound.say("win-3.mp3");
  const recap = sound.say("recap.mp3");
  await arrive("win-3.mp3");
  await arrive("recap.mp3");
  expect([await winner, await recap]).toEqual([false, true]);
  expect(started).toEqual(["recap.mp3"]);
});

test("a line that arrived in time still gets cut off by the next one", async () => {
  const { started, arrive } = rig();
  const winner = sound.say("win-3.mp3");
  await arrive("win-3.mp3");
  const recap = sound.say("recap.mp3");
  await arrive("recap.mp3");
  expect([await winner, await recap]).toEqual([true, true]);
  expect(started).toEqual(["win-3.mp3", "recap.mp3"]);
});
