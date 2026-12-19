import { expect, test } from "vitest";
import { allCalls, planHouse } from "./house";
import { parseCall } from "./parser";
import { recap } from "./recap";
import { RaceSim } from "./sim";

const call = (id: string, atMs: number, said: string) => ({ id, atMs, events: parseCall(said).events });
const sentences = (text: string) => text.split(/(?<=[.!]) /);

test("the recap is about what people called, not the house caster's banana", () => {
  const seed = 98;
  const banana = planHouse(seed).find((c) => c.key === "moose-banana")!;
  const state = new RaceSim(seed, allCalls(seed, [call("toast", banana.atMs + 1500, "Toast is on fire")])).runToFinish();
  expect(state.moments).toContainEqual(expect.objectContaining({ type: "tripOver", who: 0, thing: "banana" }));
  expect([0, 2]).not.toContain(state.finishers[0]);
  const text = recap(state, seed);
  expect(text).not.toMatch(/Moose|banana/);
  expect(sentences(text)[1]).toBe("Toast caught fire.");
});

test("when two runners had it as bad, the one it happened to last comes first", () => {
  const seed = 3;
  const state = new RaceSim(seed, allCalls(seed, [call("moose", 5000, "Moose falls asleep"), call("kevin", 10_000, "Kevin explodes")])).runToFinish();
  expect([0, 5]).not.toContain(state.finishers[0]);
  expect(sentences(recap(state, seed))[1]).toBe("Kevin exploded and Moose took a nap.");
});

test("a winner who was on the receiving end isn't called untouched", () => {
  for (const seed of [2, 17]) {
    const state = new RaceSim(seed, allCalls(seed, [call("kick", 6000, "Grandma kicks Kevin")])).runToFinish();
    if (state.finishers[0] !== 5) continue;
    const text = recap(state, seed);
    expect(text).not.toMatch(/laid a finger/);
    expect(text).toMatch(/Kevin/);
  }
});
