import { afterEach, expect, test, vi } from "vitest";
import { Mic, type MicState } from "./mic";
import { RATE } from "./segmenter";
import { Transcriber } from "./transcribe";

const tone = (ms: number) => Float32Array.from({ length: (RATE * ms) / 1000 }, (_, i) => Math.sin(i * 0.13) * 0.2);
const hush = (ms: number) => Float32Array.from({ length: (RATE * ms) / 1000 }, (_, i) => (((i * 7919) % 101) / 50 - 1) * 0.002);

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test("asks for the pass as soon as somebody starts talking, not when the phrase is ready to send", () => {
  let asked = 0;
  const mic = new Mic(
    { ready: async () => { asked++; return "pass"; }, transcribe: () => new Promise<string>(() => undefined) },
    { state: () => undefined, talking: () => undefined, heard: () => undefined, trouble: () => undefined },
  );
  mic["take"](hush(300));
  expect(asked).toBe(0);
  mic["take"](tone(100));
  expect(asked).toBe(1);
});

test("a phrase whose words never come back is dropped, and the talking sign and later phrases carry on", async () => {
  vi.useFakeTimers();
  const answers = [null, { text: "Toast explodes" }];
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    // The connection is warmed up first, with no sound in it.
    if (init.method === "OPTIONS") return Promise.resolve(new Response(null));
    const answer = answers.shift();
    if (answer) return Promise.resolve(new Response(JSON.stringify(answer)));
    // Never answers, like a request lost on a bad connection, until it is called off.
    return new Promise((_, fail) => init.signal!.addEventListener("abort", () => fail(init.signal!.reason as Error)));
  });
  const heard: string[] = [];
  const talking: boolean[] = [];
  const trouble: unknown[] = [];
  const mic = new Mic(new Transcriber(async () => ({ status: "ok", token: "pass", lastsMs: 100_000 })), {
    state: () => undefined, talking: (t) => talking.push(t), heard: (h) => heard.push(h.text), trouble: (e) => trouble.push(e),
  });
  const say = (...sound: Float32Array[]) => sound.forEach((s) => mic["take"](s));
  mic["set"]("live");

  say(hush(300), tone(600), hush(700));
  await vi.advanceTimersByTimeAsync(100);
  say(tone(600), hush(700));
  await vi.advanceTimersByTimeAsync(3000);
  expect(heard).toEqual(["Toast explodes"]);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(trouble).toHaveLength(1);
  expect(talking.at(-1)).toBe(false);
});

test("phrases reach the race in the order they were said, and one that never comes back holds the rest only briefly", async () => {
  vi.useFakeTimers();
  const answers: ((text: string) => void)[] = [];
  const heard: string[] = [];
  const mic = new Mic(
    { ready: async () => "pass", transcribe: () => new Promise<string>((resolve) => answers.push(resolve)) },
    { state: () => undefined, talking: () => undefined, heard: (h) => heard.push(h.text), trouble: () => undefined },
  );
  const say = (...sound: Float32Array[]) => sound.forEach((s) => mic["take"](s));

  say(hush(300), tone(600), hush(700), tone(600), hush(700));
  expect(answers.length).toBe(2);
  answers[1]("and he crashes into Grandma");
  await vi.advanceTimersByTimeAsync(300);
  answers[0]("Moose finds a jetpack");
  await vi.advanceTimersByTimeAsync(10);
  expect(heard).toEqual(["Moose finds a jetpack", "and he crashes into Grandma"]);

  say(tone(600), hush(700), tone(600), hush(700));
  answers[3]("Toast explodes");
  await vi.advanceTimersByTimeAsync(2000);
  expect(heard.at(-1)).toBe("Toast explodes");
});

test("after a few phrases in a row fail, the mic goes off instead of asking them to say it again", async () => {
  vi.useFakeTimers();
  const answers = [false, true, false, false, false];
  const trouble: unknown[] = [];
  const mic = new Mic(
    { ready: async () => "pass", transcribe: () => (answers.shift() ? Promise.resolve("Toast explodes") : Promise.reject(new Error("AssemblyAI said 503"))) },
    { state: () => undefined, talking: () => undefined, heard: () => undefined, trouble: (e) => trouble.push(e) },
  );
  mic["set"]("live");
  const phrase = async () => {
    [hush(300), tone(600), hush(700)].forEach((s) => mic["take"](s));
    await vi.advanceTimersByTimeAsync(100);
  };
  for (let i = 0; i < 4; i++) await phrase();
  expect(trouble).toHaveLength(3);
  expect(mic.state).toBe<MicState>("live");
  await phrase();
  expect(trouble).toHaveLength(3);
  expect(mic.state).toBe<MicState>("unavailable");
  expect(mic.gaveUp).toBe(true);
});

test("once it has stopped, a phrase that was still on its way doesn't ask them to say it again", async () => {
  vi.useFakeTimers();
  let fail: (e: Error) => void = () => undefined;
  const trouble: unknown[] = [];
  const mic = new Mic(
    { ready: async () => "pass", transcribe: () => new Promise((_, reject) => { fail = reject; }) },
    { state: () => undefined, talking: () => undefined, heard: () => undefined, trouble: (e) => trouble.push(e) },
  );
  mic["set"]("live");
  [hush(300), tone(600), hush(700)].forEach((s) => mic["take"](s));
  await vi.advanceTimersByTimeAsync(100);
  mic["set"]("off");
  fail(new Error("AssemblyAI said 503"));
  await vi.advanceTimersByTimeAsync(100);
  expect(trouble).toEqual([]);
});

test("keeps the phone's screen on while on air", async () => {
  vi.resetModules();
  const { Mic: Fresh } = await import("./mic");
  let locks = 0;
  vi.stubGlobal("navigator", { wakeLock: { request: () => { locks++; return Promise.resolve({ addEventListener: () => undefined, release: () => { locks--; return Promise.resolve(); } }); } } });
  vi.stubGlobal("document", { hidden: false, addEventListener: () => undefined });
  const settle = () => new Promise((done) => setTimeout(done, 0));
  const mic = new Fresh({ ready: async () => "pass", transcribe: async () => "" }, { state: () => undefined, talking: () => undefined, heard: () => undefined, trouble: () => undefined });
  mic["set"]("live");
  await settle();
  expect(locks).toBe(1);
  mic.stop();
  await settle();
  expect(locks).toBe(0);
});
