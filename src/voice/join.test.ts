import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { parseCall } from "../../shared/parser";
import { JOIN_MS, Joiner, joinPhrases, spokenNothing, unfinished } from "./join";
import type { Heard } from "./mic";

const parsed = (text: string) => parseCall(text, { lastRacer: null });
const incomplete = (text: string) => unfinished(text, parsed(text));

describe("a pause in the middle of a spoken call", () => {
  test("joins the two halves into the call that was meant", () => {
    const halves: [string, string, unknown][] = [
      ["Kevin...", "Falls asleep.", [{ effect: "sleep", who: 5 }]],
      ["Grandma steals a", "Tractor.", [{ effect: "ride", who: 1, thing: "tractor" }]],
      ["Moose and", "Crab explode.", [{ effect: "explode", who: 0 }, { effect: "explode", who: 4 }]],
      ["Kevin trips over a", "Banana.", [{ effect: "tripOver", who: 5, thing: "banana" }]],
      ["Toast turns into", "a pineapple", [{ effect: "become", who: 2, thing: "pineapple" }]],
      ["A trombone falls on", "Pigeon!", [{ effect: "drop", who: 3, thing: "trombone" }]],
      ["An anvil drops on", "Kevin.", [{ effect: "drop", who: 5, thing: "anvil" }]],
    ];
    for (const [start, rest, events] of halves) {
      expect(incomplete(start), start).toBe(true);
      expect(parsed(joinPhrases(start, rest)).events, `${start} ${rest}`).toEqual(events);
    }
  });

  test("reads as one sentence", () => {
    expect(joinPhrases("Kevin...", "Falls asleep.")).toBe("Kevin falls asleep.");
    expect(joinPhrases("A piano falls on", "Kevin.")).toBe("A piano falls on Kevin.");
  });

  test("doesn't hold back a call that is already whole", () => {
    const whole = [
      "Kevin falls asleep.", "Moose slips on a banana", "Come on, Kevin!", "Kevin, come on!", "Go Kevin", "Kevin falls over.", "Pigeon takes over.",
      "Kevin does a little wiggle.", "A storm rolls over.", "Dinosaurs take over!", "A shark attacks!", "A meteor hits.",
    ];
    for (const text of whole) expect(incomplete(text), text).toBe(false);
    // Nothing happens, so it is answered straight away instead.
    expect(incomplete("Testing.")).toBe(false);
  });
});

describe("listening for the rest of a call", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const listen = () => {
    const sent: Heard[] = [];
    return { sent, joiner: new Joiner(parsed, (heard) => sent.push(heard)) };
  };

  test("sends a whole call at once", () => {
    const { sent, joiner } = listen();
    joiner.hear({ text: "Moose explodes.", heardMs: 300 });
    expect(sent).toEqual([{ text: "Moose explodes.", heardMs: 300 }]);
  });

  test("sends the two halves as one call", () => {
    const { sent, joiner } = listen();
    joiner.hear({ text: "Kevin...", heardMs: 300 });
    vi.advanceTimersByTime(JOIN_MS - 200);
    expect(sent).toEqual([]);
    joiner.hear({ text: "Falls asleep.", heardMs: 250 });
    expect(sent).toEqual([{ text: "Kevin falls asleep.", heardMs: 250 }]);
    vi.advanceTimersByTime(JOIN_MS * 2);
    expect(sent).toHaveLength(1);
  });

  test("sends a lone name on its own once the moment has passed", () => {
    const { sent, joiner } = listen();
    joiner.hear({ text: "Kevin!", heardMs: 300 });
    vi.advanceTimersByTime(JOIN_MS);
    expect(sent).toEqual([{ text: "Kevin!", heardMs: 300 + JOIN_MS }]);
    joiner.hear({ text: "Moose explodes.", heardMs: 280 });
    expect(sent.at(-1)).toEqual({ text: "Moose explodes.", heardMs: 280 });
  });

  test("doesn't glue a new call onto a half-finished one", () => {
    const { sent, joiner } = listen();
    joiner.hear({ text: "Kevin eats the", heardMs: 300 });
    vi.advanceTimersByTime(400);
    joiner.hear({ text: "Toast explodes.", heardMs: 280 });
    expect(sent.map((h) => h.text)).toEqual(["Kevin eats the", "Toast explodes."]);
  });

  test("still gathers a group named across a pause", () => {
    const { sent, joiner } = listen();
    joiner.hear({ text: "Moose and", heardMs: 300 });
    joiner.hear({ text: "Crab explode.", heardMs: 280 });
    expect(sent.map((h) => h.text)).toEqual(["Moose and Crab explode."]);
  });

  test("holds a thing that falls until it hears who it lands on", () => {
    const { sent, joiner } = listen();
    joiner.hear({ text: "A trombone falls on", heardMs: 300 });
    joiner.hear({ text: "Pigeon!", heardMs: 280 });
    expect(sent.map((h) => h.text)).toEqual(["A trombone falls on Pigeon!"]);
  });

  test("waits for the rest for as long as they are still saying it", () => {
    const { sent, joiner } = listen();
    joiner.hear({ text: "Kevin...", heardMs: 300 });
    joiner.talking(true);
    vi.advanceTimersByTime(JOIN_MS + 300);
    expect(sent).toEqual([]);
    joiner.hear({ text: "Trips over a banana.", heardMs: 250 });
    expect(sent.map((h) => h.text)).toEqual(["Kevin trips over a banana."]);
  });

  test("counts the wait from when they went quiet", () => {
    const { sent, joiner } = listen();
    joiner.talking(true);
    joiner.hear({ text: "Kevin...", heardMs: 300 });
    vi.advanceTimersByTime(2000);
    joiner.talking(false);
    vi.advanceTimersByTime(JOIN_MS - 100);
    expect(sent).toEqual([]);
    vi.advanceTimersByTime(100);
    expect(sent).toEqual([{ text: "Kevin...", heardMs: 300 + 2000 + JOIN_MS }]);
  });

  test("doesn't wait on somebody who keeps making noises for longer than a call takes to say", () => {
    const { sent, joiner } = listen();
    joiner.hear({ text: "Kevin!", heardMs: 300 });
    joiner.talking(true);
    vi.advanceTimersByTime(3000);
    joiner.talking(true);
    vi.advanceTimersByTime(1000);
    expect(sent.map((h) => h.text)).toEqual(["Kevin!"]);
  });

  test("a call about everyone after a half-finished one is a call of its own", () => {
    const { sent, joiner } = listen();
    joiner.hear({ text: "A piano falls on", heardMs: 300 });
    joiner.hear({ text: "Everyone falls asleep.", heardMs: 280 });
    expect(sent.map((h) => h.text)).toEqual(["A piano falls on", "Everyone falls asleep."]);
  });

  test("forgets what it held once it stops", () => {
    const { sent, joiner } = listen();
    joiner.hear({ text: "Kevin!", heardMs: 300 });
    joiner.stop();
    vi.advanceTimersByTime(JOIN_MS * 2);
    expect(sent).toEqual([]);
  });
});

describe("a spoken phrase that makes nothing happen", () => {
  test("is answered at once when it is checking the mic, however short", () => {
    expect(spokenNothing("Testing.", true)).toEqual({ hint: "Heard “Testing”. The mic works. Now name a runner, like “Kevin falls asleep”.", waitMs: 0 });
  });

  test("stays quiet after that when it is only an exclamation", () => {
    expect(spokenNothing("Oh no!", false)).toBeNull();
  });
});
