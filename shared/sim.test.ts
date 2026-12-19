import { describe, expect, test } from "vitest";
import { LAST, LEADER } from "./cast";
import { HOUSE_LINES, planHouse } from "./house";
import { parseCall } from "./parser";
import { createRace, MAX_TICK, RaceSim, standings, TICKS_PER_SECOND, type TimedCall } from "./sim";

const call = (atSeconds: number, said: string, id = `${atSeconds}:${said}`): TimedCall => ({ id, atMs: atSeconds * 1000, events: parseCall(said).events });
const at = (sim: RaceSim, seconds: number) => sim.advanceTo(seconds * TICKS_PER_SECOND);

describe("the race", () => {
  test("a call that arrives late ends in exactly the same race as one that arrived on time", () => {
    const calls = [call(4, "Grandma steals a tractor"), call(9, "Kevin is abducted by aliens"), call(15, "earthquake"), call(21, "Moose swaps places with Crab")];
    const onTime = new RaceSim(77, calls).runToFinish();

    const live = new RaceSim(77);
    for (const [i, c] of calls.entries()) {
      at(live, c.atMs / 1000 + 1.2); // heard 1.2 seconds after it was said
      live.setCalls(calls.slice(0, i + 1));
    }
    expect(live.runToFinish()).toEqual(onTime);
  });

  test("without calls every race ends between 30 and 50 seconds", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const end = new RaceSim(seed).runToFinish().tick / TICKS_PER_SECOND;
      expect(end).toBeGreaterThan(30);
      expect(end).toBeLessThan(50);
    }
  });

  test("every racer can win", () => {
    const winners = new Set(Array.from({ length: 200 }, (_, seed) => new RaceSim(seed).runToFinish().finishers[0]));
    expect(winners.size).toBe(6);
  });

  test("nobody can stall a race forever", () => {
    const calls = Array.from({ length: 60 }, (_, i) => call(i + 1, "everybody falls asleep"));
    const end = new RaceSim(5, calls).runToFinish();
    expect(end.tick).toBeLessThanOrEqual(MAX_TICK);
    expect(end.finishers.length).toBeGreaterThanOrEqual(3);
  });

  test("a race left on screen after a lone winner stays drawable to the last tick", () => {
    const naps = Array.from({ length: 60 }, (_, i) => call(i + 1, "everybody falls asleep"));
    const kevin = [...Array.from({ length: 3 }, (_, i) => call(i * 4 + 1, "everybody falls asleep")), ...Array.from({ length: 12 }, (_, i) => call(i * 4 + 13, "everyone falls asleep but Kevin takes the lead"))];
    for (const [seed, calls] of [[5, naps], [1, kevin]] as const) {
      const end = new RaceSim(seed, calls).advanceTo(Infinity);
      expect(end.racers.every((r) => Number.isFinite(r.x) && Number.isFinite(r.speed))).toBe(true);
    }
  });

  test("a jetpack moves you up and a nap moves you back", () => {
    let up = 0;
    let down = 0;
    for (let seed = 0; seed < 40; seed++) {
      const place = (said: string | null) => {
        const sim = new RaceSim(seed, said ? [call(10, said)] : []);
        return standings(at(sim, 14)).indexOf(1);
      };
      up += place(null) - place("Grandma finds a jetpack");
      down += place("Grandma falls asleep") - place(null);
    }
    expect(up).toBeGreaterThan(40);
    expect(down).toBeGreaterThan(40);
  });

  test("'the leader' and 'last place' mean whoever that is at that moment", () => {
    const before = standings(at(new RaceSim(9), 12));
    const tripped = at(new RaceSim(9, [{ id: "a", atMs: 12_000, events: [{ effect: "trip", who: LEADER }, { effect: "sleep", who: LAST }] }]), 12.2);
    expect(tripped.racers[before[0]].move?.id).toBe("trip");
    expect(tripped.racers[before[5]].move?.id).toBe("sleep");
  });

  test("'everyone except Kevin' leaves Kevin out of it", () => {
    const state = at(new RaceSim(9, [call(12, "everyone falls asleep except Kevin and the crab")]), 12.5);
    expect(state.racers.map((r) => r.move?.id ?? null)).toEqual(["sleep", "sleep", "sleep", "sleep", null, null]);
    expect(state.moments.filter((m) => m.type === "sleep").map((m) => m.who).sort()).toEqual([0, 1, 2, 3]);
  });

  test("'Kevin wins' really puts Kevin in front", () => {
    for (let seed = 0; seed < 30; seed++) {
      const state = at(new RaceSim(seed, [call(12, "Kevin takes the lead")]), 16.5);
      expect(standings(state).indexOf(5)).toBeLessThanOrEqual(1);
    }
  });

  test("something dropped on the track hits the racer in that lane", () => {
    const state = at(new RaceSim(3, [call(10, "there's a traffic cone on the track")]), 16);
    expect(state.moments.some((m) => m.type === "tripOver" && m.thing === "traffic cone")).toBe(true);
  });

  test("calls made before the gun happen in the order they were made, whatever their ids", () => {
    for (const [first, second] of [["a", "b"], ["b", "a"]]) {
      const moments = at(new RaceSim(3, [call(0, "Moose falls asleep", first), call(0, "Moose explodes", second)]), 1).moments;
      expect(moments.filter((m) => m.who === 0).map((m) => m.type).slice(0, 2)).toEqual(["sleep", "explode"]);
    }
  });

  test("a fourth kind of weather pushes out only the oldest", () => {
    const sky = (said: string[]) => at(new RaceSim(3, said.map((s, i) => call(i + 1, s))), said.length + 0.5).world.map((w) => w.id);
    expect(sky(["it's raining", "the lights go out", "disco time", "it's windy"])).toEqual(["night", "disco", "wind"]);
    expect(sky(["confetti!", "the lights go out", "disco time", "it's windy"])).toEqual(["confetti", "night", "disco", "wind"]);
    expect(sky(["it's raining", "the lights go out", "disco time", "it's raining"])).toEqual(["night", "disco", "rain"]);
  });

  test("calls after the finish change nothing", () => {
    const clean = new RaceSim(12).runToFinish();
    const late = new RaceSim(12, [call(clean.tick / TICKS_PER_SECOND + 1, "Kevin wins")]).runToFinish();
    expect(late.finishers).toEqual(clean.finishers);
  });

  test("a new race starts level", () => {
    expect(createRace().racers.every((r) => r.x === 0)).toBe(true);
  });
});

describe("the house caster", () => {
  test("every house line does what it says", () => {
    for (const line of HOUSE_LINES) {
      const parsed = parseCall(line.text);
      expect(parsed.events.length, line.text).toBeGreaterThan(0);
      expect(parsed.improvised, line.text).toBe(false);
    }
  });

  test("the same seed always plans the same calls, with no repeats", () => {
    for (let seed = 0; seed < 50; seed++) {
      const plan = planHouse(seed);
      expect(planHouse(seed)).toEqual(plan);
      expect(new Set(plan.map((c) => c.key)).size).toBe(plan.length);
    }
  });
});
