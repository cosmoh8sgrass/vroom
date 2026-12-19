import { describe, expect, test } from "vitest";
import { RATE, Resampler, Segmenter, type VoiceEvent } from "./segmenter";

const tone = (ms: number, loud: number) => Float32Array.from({ length: (RATE * ms) / 1000 }, (_, i) => Math.sin(i * 0.13) * loud);
const hiss = (ms: number, loud = 0.002) => Float32Array.from({ length: (RATE * ms) / 1000 }, (_, i) => (((i * 7919) % 101) / 50 - 1) * loud);

/** Feed sound in small uneven chunks, the way an audio thread delivers it. */
function listen(...parts: Float32Array[]): VoiceEvent[] {
  const s = new Segmenter();
  const out: VoiceEvent[] = [];
  for (const part of parts) for (let i = 0; i < part.length; i += 133) out.push(...s.push(part.subarray(i, i + 133)));
  return out;
}
const kinds = (events: VoiceEvent[]) => events.map((e) => e.type).join(" ");

describe("cutting speech into phrases", () => {
  test("one sentence is sent once, with its first sound included", () => {
    const events = listen(hiss(500), tone(900, 0.2), hiss(600));
    expect(kinds(events)).toBe("start pause end");
    const audio = (events[1] as { audio: Int16Array }).audio;
    const ms = (audio.length / RATE) * 1000;
    expect(ms).toBeGreaterThan(900 + 150);
    expect(ms).toBeLessThan(1500);
  });

  test("a short breath does not split a sentence", () => {
    const events = listen(hiss(300), tone(500, 0.2), hiss(260), tone(500, 0.2), hiss(600));
    expect(kinds(events)).toBe("start pause resume pause end");
    expect((events[3] as { audio: Int16Array }).audio.length / RATE).toBeGreaterThan(1.2);
  });

  test("two sentences are two phrases", () => {
    expect(kinds(listen(hiss(300), tone(500, 0.2), hiss(700), tone(500, 0.2), hiss(700)))).toBe("start pause end start pause end");
  });

  test("a key press or a cough is not a phrase", () => {
    expect(kinds(listen(hiss(300), tone(80, 0.3), hiss(700)))).toBe("start end");
  });

  test("a loud room starts one phrase at most, and people are still heard over it", () => {
    const room = listen(hiss(1000), hiss(20_000, 0.045));
    expect(room.filter((e) => e.type === "pause").length).toBeLessThanOrEqual(1);
    const events = listen(hiss(1000), hiss(6000, 0.045), tone(900, 0.25), hiss(800, 0.045));
    const last = events.findLast((e) => e.type === "pause") as { audio: Int16Array; quietMs: number };
    expect(kinds(events).endsWith("pause end")).toBe(true);
    expect(last.audio.length / RATE).toBeLessThan(1.6);
  });

  test("a steady fan is not speech, and speech over it still is", () => {
    const fan = listen(hiss(6000, 0.012));
    expect(kinds(fan)).not.toContain("pause");
    expect(kinds(listen(hiss(3000, 0.012), tone(800, 0.25), hiss(800, 0.012)))).toContain("pause end");
  });

  test("somebody who never stops talking is heard every few seconds", () => {
    const events = listen(hiss(200), tone(13_000, 0.2), hiss(600));
    expect(events.filter((e) => e.type === "pause").length).toBeGreaterThanOrEqual(3);
    const sent = events.reduce((n, e) => n + (e.type === "pause" ? e.audio.length : 0), 0) / RATE;
    expect(sent).toBeGreaterThan(13);
  });

  test("when the five second cut lands in a breath, nothing already sent goes again", () => {
    // A softer moment earlier on would be the best place to cut, if the breath hadn't already sent everything before it.
    const said = [hiss(300), tone(3900, 0.2), new Float32Array(RATE * 0.06), tone(580, 0.2), hiss(300), tone(800, 0.2), hiss(600)];
    const events = listen(...said);
    expect(kinds(events)).toBe("start pause end start pause end");
    const sent = events.reduce((n, e) => n + (e.type === "pause" ? e.audio.length : 0), 0);
    expect(sent).toBeLessThan(said.reduce((n, part) => n + part.length, 0));
  });

  test("switching the mic off mid-sentence still sends what was said", () => {
    const s = new Segmenter();
    s.push(hiss(300));
    s.push(tone(700, 0.2));
    expect(kinds(s.flush())).toBe("pause end");
  });
});

test.each([48_000, 44_100, 16_000, 12_000, 11_025, 8_000])("a %i Hz microphone becomes 16 kHz", (rate) => {
  const r = new Resampler(rate);
  const out: number[] = [];
  for (let i = 0; i < rate; i += 128) out.push(...r.push(new Float32Array(Math.min(128, rate - i)).fill(0.5)));
  expect(Math.abs(out.length - RATE)).toBeLessThanOrEqual(1);
  expect(out.every((v) => v === 0.5)).toBe(true);
});
