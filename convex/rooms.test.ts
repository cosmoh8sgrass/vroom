import { describe, expect, test, vi } from "vitest";
import { RACERS } from "../shared/cast";
import { allCalls } from "../shared/house";
import { RaceSim, TICKS_PER_SECOND, type TimedCall } from "../shared/sim";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { HOLD_MS, LONGEST_PODIUM_MS, PODIUM_MS } from "./rooms";
import { ANNA, BEN, goTo, network, NOW, openRoom, RACE_SURELY_OVER_MS, say, settle, setup, watch, type T } from "./test.setup";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Replay a race the way a browser does, from nothing but what watch() gave it. */
function replay(race: { seed: number; calls: { id: string; atMs: number; events: unknown }[] }) {
  return new RaceSim(race.seed, allCalls(race.seed, race.calls as unknown as TimedCall[])).runToFinish();
}

describe("opening a track", () => {
  test("gives a link that works and a race that hasn't started yet", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    expect(code).toMatch(/^[A-Z]{5}$/);
    expect(race).toMatchObject({ number: 1, calls: [], result: null });
    expect(race.startsAt).toBeGreaterThan(NOW + 2000);
    expect(race.startsAt).toBeLessThan(NOW + 10_000);
  });

  test("a link nobody made shows nothing", async () => {
    expect(await setup().query(api.rooms.watch, { code: "ZZZZZ" })).toBeNull();
  });

  test("a browser stuck in a loop can't use up everyone else's tracks", async () => {
    const t = setup();
    const answers: string[] = [];
    for (let i = 0; i < 130; i++) answers.push((await t.mutation(api.rooms.create, { casterId: ANNA })).status);
    expect(answers).toContain("limited");
    expect((await t.mutation(api.rooms.create, { casterId: BEN })).status).toBe("ok");
  });

  test("one machine making up ids can't use up everyone else's tracks", async () => {
    const t = setup();
    const script = t.withRequestMetadata({ ip: "203.0.113.7" });
    const answers: string[] = [];
    for (let i = 0; i < 120; i++) answers.push((await script.mutation(api.rooms.create, { casterId: `made-up-browser-${i}` })).status);
    expect(answers.filter((s) => s === "ok")).toHaveLength(30);
    expect((await t.withRequestMetadata({ ip: "198.51.100.4" }).mutation(api.rooms.create, { casterId: BEN })).status).toBe("ok");
  });
});

describe("calling the race", () => {
  test("what somebody says becomes something that happens, for everyone watching", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, 5000);
    const answer = await say(t, race, "Moose slips on a banana", { heardMs: 130.4 });
    expect(answer.status).toBe("ok");
    const seen = await watch(t, code);
    expect(seen.calls).toEqual([
      {
        id: expect.any(String),
        casterName: expect.stringMatching(/^\w+ \w+$/),
        text: "Moose slips on a banana",
        source: "voice",
        atMs: 5000,
        events: [{ effect: "tripOver", who: 0, thing: "banana" }],
        improvised: false,
        heardMs: 130,
      },
    ]);
    expect(replay(seen).moments).toContainEqual(expect.objectContaining({ type: "tripOver", who: 0, thing: "banana" }));
  });

  test("'he' means whoever the last call was about", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, 5000);
    await say(t, race, "Kevin trips");
    goTo(race, 8000);
    await say(t, race, "he falls asleep", { casterId: BEN });
    expect((await watch(t, code)).calls[1]?.events).toEqual([{ effect: "sleep", who: 5 }]);
  });

  test("a sentence about nothing is turned away and not kept", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, 5000);
    expect(await say(t, race, "good evening and welcome")).toEqual({ status: "nothing", text: "good evening and welcome" });
    expect((await watch(t, code)).calls).toEqual([]);
  });

  test("nothing can be called once the race has a result", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, replay(race).tick * (1000 / TICKS_PER_SECOND));
    await t.mutation(api.rooms.finish, { raceId: race.id });
    expect((await watch(t, code)).result).not.toBeNull();
    expect((await say(t, race, "Kevin falls asleep")).status).toBe("over");
    expect((await watch(t, code)).calls).toEqual([]);
  });

  test("nothing can be called long after the start, even if no browser reported the result", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, RACE_SURELY_OVER_MS);
    expect((await say(t, race, "Kevin falls asleep", { atMs: 30_000 })).status).toBe("over");
    expect((await watch(t, code)).calls).toEqual([]);
  });

  test("swear words and links never reach other people's screens", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, 5000);
    await say(t, race, "the fucking moose falls over https://example.com/spam");
    // The same word with an invisible character in the middle looks identical on screen.
    await say(t, race, "the fu\u200bcking moose falls over");
    const texts = (await watch(t, code)).calls.map((c) => c.text);
    expect(texts).toEqual(["the ****ing moose falls over", "the ****ing moose falls over"]);
  });

  test("one browser can only call so fast, and it doesn't slow anyone else down", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, 5000);
    const answers: string[] = [];
    for (let i = 0; i < 20; i++) answers.push((await say(t, race, "Kevin falls over")).status);
    expect(answers.filter((s) => s === "ok")).toHaveLength(15);
    expect(answers.at(-1)).toBe("limited");
    expect((await watch(t, code)).calls).toHaveLength(15);
    expect((await say(t, race, "Crab falls over", { casterId: BEN })).status).toBe("ok");
    goTo(race, 15_000);
    expect((await say(t, race, "Kevin falls over")).status).toBe("ok");
  });

  test("one machine making up ids can't take more than half a race", async () => {
    const t = setup();
    const { race } = await openRoom(t);
    goTo(race, 5000);
    const script = t.withRequestMetadata({ ip: "203.0.113.7" });
    const answers: string[] = [];
    for (let i = 0; i < 14; i++) {
      for (let j = 0; j < 15; j++) answers.push((await say(script, race, "Kevin falls over", { casterId: `made-up-browser-${i}`, source: "typed" })).status);
    }
    expect(answers.filter((s) => s === "ok")).toHaveLength(100);
    expect((await say(t.withRequestMetadata({ ip: "198.51.100.4" }), race, "Crab falls asleep", { casterId: BEN })).status).toBe("ok");
  });

  test("two open mics hearing the same words make it happen once", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, 5000);
    expect((await say(t, race, "Moose explodes")).status).toBe("ok");
    // The other phone heard it a moment earlier, and in its own words.
    goTo(race, 5300);
    expect((await say(t, race, "the moose blows up!", { casterId: BEN, atMs: 4900 })).status).toBe("heard");
    // Typed on purpose, or said again later, it is a call of its own.
    expect((await say(t, race, "Moose explodes", { casterId: BEN, source: "typed" })).status).toBe("ok");
    goTo(race, 9000);
    expect((await say(t, race, "Moose explodes", { casterId: BEN })).status).toBe("ok");
    expect((await watch(t, code)).calls.map((c) => c.atMs)).toEqual([5000, 5300, 9000]);
  });

  test("everyone but one runner is kept, and isn't taken for the same call without the exception", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, 5000);
    expect((await say(t, race, "everyone explodes")).status).toBe("ok");
    goTo(race, 5500);
    expect((await say(t, race, "everyone explodes except kevin", { casterId: BEN })).status).toBe("ok");
    expect((await watch(t, code)).calls[1].events).toEqual([expect.objectContaining({ effect: "explode", except: [5] })]);
  });

  test("a full race says so instead of blaming the caster", async () => {
    const t = setup();
    const { race } = await openRoom(t);
    await t.run(async (ctx) => await ctx.db.patch("races", race.id, { callCount: 200 }));
    goTo(race, 5000);
    expect((await say(t, race, "Kevin falls over")).status).toBe("full");
  });
});

describe("when a call happened", () => {
  const landsAt = async (raceMs: number, claimed: number) => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, raceMs);
    expect((await say(t, race, "Kevin falls over", { atMs: claimed })).status).toBe("ok");
    return (await watch(t, code)).calls[0].atMs;
  };

  test("speech that took a moment to arrive keeps its own time", async () => {
    expect(await landsAt(20_000, 18_900)).toBe(18_900);
  });
  test("a browser can't rewrite the start of the race", async () => {
    expect(await landsAt(20_000, 0)).toBe(17_500);
  });
  test("a browser can't book something for later", async () => {
    expect(await landsAt(20_000, 45_000)).toBeLessThanOrEqual(20_200);
  });
  test("a call during the countdown happens at the gun", async () => {
    expect(await landsAt(-3000, -3000)).toBe(0);
  });
  test("a time that isn't a number can't freeze the race for everyone", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, 20_000);
    await say(t, race, "Kevin falls over", { atMs: NaN });
    await say(t, race, "Crab falls asleep", { casterId: BEN, atMs: 20_000 });
    const seen = await watch(t, code);
    expect(replay(seen).moments).toContainEqual(expect.objectContaining({ type: "sleep", who: 4 }));
    expect(seen.calls.map((c) => c.atMs)).toEqual([20_000, 20_000]);
  });
});

describe("the result", () => {
  /** One known seed, so the same racer wins every time the tests run. */
  async function fixedRace(t: T) {
    const { code, race } = await openRoom(t);
    await t.run(async (ctx) => await ctx.db.patch("races", race.id, { seed: 7 }));
    return { code, race: await watch(t, code) };
  }

  test("is refused while the race is still running", async () => {
    const t = setup();
    const { code, race } = await fixedRace(t);
    const endMs = (replay(race).tick / TICKS_PER_SECOND) * 1000;
    for (const raceMs of [-1000, 10_000, endMs - 1000]) {
      goTo(race, raceMs);
      await t.mutation(api.rooms.finish, { raceId: race.id });
      expect((await watch(t, code)).result).toBeNull();
    }
  });

  test("is what every browser saw, and what people said changes it", async () => {
    const t = setup();
    const { code, race } = await fixedRace(t);
    const quietWinner = replay(race).finishers[0];
    for (let raceMs = 4000; raceMs <= 32_000; raceMs += 3500) {
      goTo(race, raceMs);
      expect((await say(t, race, `${RACERS[quietWinner].name} falls asleep`)).status).toBe("ok");
    }
    const onScreen = replay(await watch(t, code));
    goTo(race, RACE_SURELY_OVER_MS);
    await t.mutation(api.rooms.finish, { raceId: race.id });
    const { result, recapText } = await watch(t, code);
    expect(result?.finishers).toEqual(onScreen.finishers.slice(0, 3));
    expect(result?.endMs).toBe(Math.round((onScreen.tick / TICKS_PER_SECOND) * 1000));
    expect(result?.finishers[0]).not.toBe(quietWinner);
    expect(recapText).toContain("took a nap");
  });

  test("counts once towards the career totals however many browsers report it", async () => {
    const t = setup();
    const { race } = await fixedRace(t);
    goTo(race, RACE_SURELY_OVER_MS);
    for (let i = 0; i < 3; i++) await t.mutation(api.rooms.finish, { raceId: race.id });
    const { careers } = await t.query(api.things.museum, {});
    expect(careers.map((c) => c.races)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(careers.filter((c) => c.wins === 1).map((c) => c.racer)).toEqual([replay(race).finishers[0]]);
  });
});

describe("the next race", () => {
  test("can't be started while this one is running", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, 10_000);
    await t.mutation(api.rooms.nextRace, { code, after: 1 });
    expect((await watch(t, code)).id).toBe(race.id);
  });

  test("starts once when two browsers ask for it", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, RACE_SURELY_OVER_MS);
    await t.mutation(api.rooms.finish, { raceId: race.id });
    await t.mutation(api.rooms.nextRace, { code, after: 1 });
    const second = await watch(t, code);
    await t.mutation(api.rooms.nextRace, { code, after: 1 });
    expect(second).toMatchObject({ number: 2, calls: [], result: null });
    expect(second.startsAt).toBeGreaterThan(Date.now());
    expect((await watch(t, code)).id).toBe(second.id);
    // A tab that was asleep may still be asking about the first race after the second one is over.
    goTo(second, RACE_SURELY_OVER_MS);
    await t.mutation(api.rooms.finish, { raceId: second.id });
    await t.mutation(api.rooms.nextRace, { code, after: 1 });
    expect((await watch(t, code)).id).toBe(second.id);
    expect(await t.run(async (ctx) => (await ctx.db.query("races").take(10)).length)).toBe(2);
  });
});

describe("the podium", () => {
  /** A race whose result is in, with the clock a second past the finish. */
  async function finished(t: T) {
    const { code, race } = await openRoom(t);
    goTo(race, (replay(race).tick / TICKS_PER_SECOND) * 1000 + 1000);
    await t.mutation(api.rooms.finish, { raceId: race.id });
    const seen = await watch(t, code);
    return { code, race: seen, finishedAt: seen.startsAt + seen.result!.endMs };
  }
  const hold = async (t: T, race: { id: Id<"races"> }, casterId = ANNA) => await t.mutation(api.rooms.holdPodium, { raceId: race.id, casterId });

  test("ends at the same moment on every screen", async () => {
    const t = setup();
    expect((await openRoom(t)).race.podiumUntil).toBeNull();
    const { race, finishedAt } = await finished(t);
    expect(race.podiumUntil).toBe(finishedAt + PODIUM_MS);
  });

  test("waits for somebody sharing the race, however the other screens ask to move on", async () => {
    const t = setup();
    const { code, race, finishedAt } = await finished(t);
    vi.setSystemTime(finishedAt + PODIUM_MS - 2000);
    await hold(t, race);
    const until = (await watch(t, code)).podiumUntil!;
    expect(until).toBe(Date.now() + HOLD_MS);
    vi.setSystemTime(finishedAt + PODIUM_MS + 1000);
    // Ben's screen counting down on its own, then Ben pressing Next race.
    await t.mutation(api.rooms.nextRace, { code, after: 1 });
    expect(await t.mutation(api.rooms.nextRace, { code, after: 1, casterId: BEN })).toBe("held");
    expect((await watch(t, code)).id).toBe(race.id);
    vi.setSystemTime(until);
    await t.mutation(api.rooms.nextRace, { code, after: 1 });
    expect((await watch(t, code)).number).toBe(2);
  });

  test("can still be skipped by whoever is sharing, or by anyone when nobody is", async () => {
    const t = setup();
    const sharing = await finished(t);
    await hold(t, sharing.race);
    await t.mutation(api.rooms.nextRace, { code: sharing.code, after: 1, casterId: ANNA });
    expect((await watch(t, sharing.code)).number).toBe(2);

    const quiet = await finished(t);
    await t.mutation(api.rooms.nextRace, { code: quiet.code, after: 1, casterId: BEN });
    expect((await watch(t, quiet.code)).number).toBe(2);
  });

  test("two people sharing at once can't cut each other short", async () => {
    const t = setup();
    const { code, race } = await finished(t);
    await hold(t, race, ANNA);
    vi.setSystemTime(Date.now() + 1000);
    await hold(t, race, BEN);
    expect(await t.mutation(api.rooms.nextRace, { code, after: 1, casterId: BEN })).toBe("held");
    expect(await t.mutation(api.rooms.nextRace, { code, after: 1, casterId: ANNA })).toBe("held");
    expect((await watch(t, code)).id).toBe(race.id);
  });

  test("a made-up id can't skip a hold that two people share", async () => {
    const t = setup();
    const { code, race } = await finished(t);
    await hold(t, race, ANNA);
    vi.setSystemTime(Date.now() + 1000);
    await hold(t, race, BEN);
    expect(await t.mutation(api.rooms.nextRace, { code, after: 1, casterId: "" })).toBe("held");
    expect((await watch(t, code)).id).toBe(race.id);
  });

  test("a hold that comes too late to change anything writes nothing", async () => {
    const t = setup();
    const { race, finishedAt } = await finished(t);
    vi.setSystemTime(finishedAt + LONGEST_PODIUM_MS + 1000);
    await hold(t, race);
    expect(await t.run(async (ctx) => (await ctx.db.get("races", race.id))?.hold ?? "none")).toBe("none");
  });

  test("doesn't rewrite the race for a hold that changes nothing much", async () => {
    const t = setup();
    const { code, race, finishedAt } = await finished(t);
    vi.setSystemTime(finishedAt + PODIUM_MS - 2000);
    await hold(t, race);
    const until = (await watch(t, code)).podiumUntil;
    expect(until).toBe(Date.now() + HOLD_MS);
    vi.setSystemTime(Date.now() + 1000);
    await hold(t, race);
    expect((await watch(t, code)).podiumUntil).toBe(until);
    vi.setSystemTime(Date.now() + 3000);
    await hold(t, race);
    expect((await watch(t, code)).podiumUntil).toBe(Date.now() + HOLD_MS);
  });

  test("can't be held up for ever", async () => {
    const t = setup();
    const { code, race, finishedAt } = await finished(t);
    for (let i = 0; i < 20; i++) {
      vi.setSystemTime(Date.now() + 5000);
      await hold(t, race, i % 2 ? ANNA : BEN);
    }
    const { podiumUntil } = await watch(t, code);
    expect(podiumUntil).toBeGreaterThan(finishedAt + LONGEST_PODIUM_MS - HOLD_MS);
    expect(podiumUntil).toBeLessThanOrEqual(finishedAt + LONGEST_PODIUM_MS);
    vi.setSystemTime(podiumUntil!);
    await t.mutation(api.rooms.nextRace, { code, after: 1, casterId: ANNA });
    expect((await watch(t, code)).number).toBe(2);
  });

  test("isn't held before the race is over, and never gives away who held it", async () => {
    const t = setup();
    const { code, race } = await openRoom(t);
    goTo(race, 10_000);
    await hold(t, race);
    expect((await watch(t, code)).podiumUntil).toBeNull();
    const done = await finished(t);
    await hold(t, done.race);
    expect(JSON.stringify(await watch(t, done.code))).not.toContain(ANNA);
  });
});

test("a browser's secret id never comes back out", async () => {
  const t = setup();
  vi.stubEnv("TREG_TOKEN", "test");
  const { code, race } = await openRoom(t);
  goTo(race, 5000);
  const called = await say(t, race, "Kevin is hit by a piano");
  const imageId = await t.run(async (ctx) => await ctx.storage.store(new Blob(["piano"], { type: "image/webp" })));
  await t.mutation(internal.things.drawn, { word: "piano", imageId });
  goTo(race, RACE_SURELY_OVER_MS);
  await t.mutation(api.rooms.finish, { raceId: race.id });
  const saved = await t.action(api.replays.share, { raceId: race.id, casterId: ANNA, audio: new ArrayBuffer(8), type: "audio/webm", offsetMs: 0 });

  const live = await watch(t, code);
  const old = await t.query(api.replays.get, { raceId: race.id });
  const museum = await t.query(api.things.museum, {});
  expect([live.calls.length, old?.recordings.length, museum.things.length]).toEqual([1, 1, 1]);
  expect(JSON.stringify({ called, saved, live, old, museum })).not.toContain(ANNA);
});

test("without API keys the game still plays and nothing outside is contacted", async () => {
  const t = setup();
  const { code, race } = await openRoom(t);
  goTo(race, 5000);
  expect((await say(t, race, "Moose slips on a banana")).status).toBe("ok");
  expect(await t.action(api.voice.micToken, { casterId: ANNA })).toEqual({ status: "off" });
  goTo(race, RACE_SURELY_OVER_MS);
  await t.mutation(api.rooms.finish, { raceId: race.id });
  await settle(t);
  const seen = await watch(t, code);
  expect(seen.result).not.toBeNull();
  expect(seen.recapText).not.toBeNull();
  expect(seen.pictures).toContainEqual({ word: "banana", status: "failed", url: null });
  expect(seen.pictures.every((p) => p.url === null)).toBe(true);
  expect(network).not.toHaveBeenCalled();
});

test("a link still opens after its last race was swept away", async () => {
  const t = setup();
  const { code, race } = await openRoom(t);
  goTo(race, 5000);
  await say(t, race, "Kevin falls over");
  goTo(race, RACE_SURELY_OVER_MS);
  // Somebody's tab starts one more race, and nobody calls it.
  await t.mutation(api.rooms.nextRace, { code, after: 1 });
  vi.setSystemTime(Date.now() + DAY_MS + 60_000);
  await t.mutation(internal.rooms.sweep, {});

  expect(await t.mutation(api.rooms.wake, { code })).toBe(true);
  expect(await watch(t, code)).toMatchObject({ number: 3, calls: [], result: null });
  // A second visitor joins that race and doesn't start another.
  expect(await t.mutation(api.rooms.wake, { code })).toBe(true);
  expect((await watch(t, code)).number).toBe(3);
  expect(await t.mutation(api.rooms.wake, { code: "ZZZZZ" })).toBe(false);
  expect(await t.query(api.replays.get, { raceId: race.id })).toBeNull();
  await t.mutation(api.rooms.finish, { raceId: race.id });
  expect((await t.query(api.replays.get, { raceId: race.id }))?.race.calls).toHaveLength(1);
});

test("the nightly sweep only takes old races nobody called", async () => {
  const t = setup();
  const forgotten = await openRoom(t);
  const called = await openRoom(t);
  goTo(called.race, 5000);
  await say(t, called.race, "Kevin falls over");
  vi.setSystemTime(NOW + DAY_MS + 60_000);
  const fresh = await openRoom(t);
  await t.mutation(internal.rooms.sweep, {});
  expect(await t.query(api.rooms.watch, { code: forgotten.code })).toBeNull();
  expect((await watch(t, called.code)).calls).toHaveLength(1);
  expect((await watch(t, fresh.code)).id).toBe(fresh.race.id);
});
