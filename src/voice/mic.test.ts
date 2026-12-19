import { afterEach, expect, test, vi } from "vitest";
import { Mic } from "./mic";
import { RATE } from "./segmenter";

const tone = (ms: number) => Float32Array.from({ length: (RATE * ms) / 1000 }, (_, i) => Math.sin(i * 0.13) * 0.2);
const hush = (ms: number) => Float32Array.from({ length: (RATE * ms) / 1000 }, (_, i) => (((i * 7919) % 101) / 50 - 1) * 0.002);

afterEach(() => { vi.useRealTimers(); });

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
