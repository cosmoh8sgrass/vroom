import { describe, expect, it } from "vitest";
import type { GameEvent } from "../../shared/effects";
import type { CallView, Caption } from "../race/show";
import { calledIt, clip, firstEver } from "./moments";

const call = (id: string, atMs: number, events: GameEvent[]): CallView => ({ id, casterName: `Caster ${id}`, text: "", source: "typed", atMs, events, improvised: false, heardMs: null });
const caption = (events: GameEvent[], by: string | null = "Velvet Otter"): Caption => ({ key: "k", text: "", by, mine: false, events, improvised: false, heardMs: null });

describe("calledIt", () => {
  const KEVIN = 5;
  it("finds the first call that backed the winner", () => {
    const calls = [call("late", 9000, [{ effect: "lead", who: KEVIN }]), call("early", 4000, [{ effect: "trip", who: 0 }, { effect: "lead", who: KEVIN }])];
    expect(calledIt(calls, KEVIN, 30_000)?.id).toBe("early");
  });
  it("doesn't count backing somebody else, or saying it once it had happened", () => {
    expect(calledIt([call("a", 4000, [{ effect: "lead", who: 0 }])], KEVIN, 30_000)).toBeNull();
    expect(calledIt([call("a", 31_000, [{ effect: "lead", who: KEVIN }])], KEVIN, 30_000)).toBeNull();
    expect(calledIt([call("a", 4000, [{ effect: "boost", who: KEVIN }])], KEVIN, 30_000)).toBeNull();
  });
});

describe("firstEver", () => {
  const trombone = caption([{ effect: "drop", who: 3, thing: "trombone" }]);
  it("announces a thing while it is being drawn", () => {
    expect(firstEver(trombone, [{ word: "trombone", status: "drawing", url: null }], new Set())).toEqual({ word: "trombone", url: null });
  });
  it("shows the picture only if it was being drawn during this call", () => {
    const ready = [{ word: "trombone", status: "ready" as const, url: "https://x/t.webp" }];
    expect(firstEver(trombone, ready, new Set())).toBeNull();
    expect(firstEver(trombone, ready, new Set(["trombone"]))).toEqual({ word: "trombone", url: "https://x/t.webp" });
  });
  it("stays quiet for the house caster and for drawings that failed", () => {
    expect(firstEver(caption([{ effect: "drop", thing: "trombone" }], null), [{ word: "trombone", status: "drawing", url: null }], new Set())).toBeNull();
    expect(firstEver(trombone, [{ word: "trombone", status: "failed", url: null }], new Set(["trombone"]))).toBeNull();
  });
});

describe("clip", () => {
  it("ends a call the text box cut off on its last whole word", () => {
    const cut = `Kevin steals a tractor, drives it ${"straight into the duck pond ".repeat(8)}`.slice(0, 200);
    expect(cut).toMatch(/ duck pon$/);
    expect(clip(cut)).toBe(`${cut.slice(0, -4)}…`);
  });
  it("leaves shorter calls, finished sentences and one endless word alone", () => {
    expect(clip("Moose slips on a banana")).toBe("Moose slips on a banana");
    const finished = `${"Moose runs ".repeat(18)}fast.`.padStart(200, "a");
    expect(clip(finished)).toBe(finished);
    expect(clip("a".repeat(200))).toBe("a".repeat(200));
  });
});
