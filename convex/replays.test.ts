import { expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { ANNA, BEN, goTo, openRoom, RACE_SURELY_OVER_MS, say, setup, type T } from "./test.setup";

const CARL = "carl-secret-browser-id";
const voice = (size = 1000) => new TextEncoder().encode("x".repeat(size)).buffer;
const filesKept = async (t: T) => await t.run(async (ctx) => (await ctx.db.system.query("_storage").take(50)).length);

/** A finished race that Anna called out loud and Ben only typed into. */
async function finishedRace(t: T, aloud = [ANNA]) {
  const { race } = await openRoom(t);
  // Far enough apart that nobody's call is taken for another mic hearing the same words.
  for (const [i, casterId] of aloud.entries()) {
    goTo(race, 5000 + i * 3500);
    await say(t, race, "Moose slips on a banana", { casterId, source: "voice" });
  }
  await say(t, race, "Kevin falls asleep", { casterId: BEN, source: "typed" });
  goTo(race, RACE_SURELY_OVER_MS);
  await t.mutation(api.rooms.finish, { raceId: race.id });
  const recordings = async () => (await t.query(api.replays.get, { raceId: race.id }))!.recordings;
  const share = async (casterId: string, { audio = voice(), type = "audio/webm", offsetMs = 1200, from = t } = {}) =>
    await from.action(api.replays.share, { raceId: race.id, casterId, audio, type, offsetMs });
  return { race, recordings, share };
}

test("nobody can add a voice before the race is over", async () => {
  const t = setup();
  const { race } = await openRoom(t);
  goTo(race, 5000);
  await say(t, race, "Moose slips on a banana", { source: "voice" });
  expect(await t.action(api.replays.share, { raceId: race.id, casterId: ANNA, audio: voice(), type: "audio/webm", offsetMs: 0 })).toBe("refused");
  expect(await filesKept(t)).toBe(0);
});

test("four friends on one Wi-Fi can each add a voice, and still leave room for somebody else", async () => {
  const t = setup();
  const casters = ["a", "b", "c", "d", "e", "f"].map((x) => `${x}-secret-browser-id`);
  const { recordings, share } = await finishedRace(t, casters);
  const home = t.withRequestMetadata({ ip: "203.0.113.7" });
  const answers: string[] = [];
  for (const casterId of casters.slice(0, 5)) answers.push(await share(casterId, { from: home }));
  expect(answers).toEqual(["saved", "saved", "saved", "saved", "refused"]);
  expect(await share(casters[5], { from: t.withRequestMetadata({ ip: "198.51.100.4" }) })).toBe("saved");
  expect(await recordings()).toHaveLength(5);
});

test("a replay link shows nothing until the race has a result", async () => {
  const t = setup();
  const { race } = await openRoom(t);
  expect(await t.query(api.replays.get, { raceId: race.id })).toBeNull();
  expect(await t.query(api.replays.get, { raceId: "not-a-race" })).toBeNull();
  goTo(race, RACE_SURELY_OVER_MS);
  await t.mutation(api.rooms.finish, { raceId: race.id });
  expect((await t.query(api.replays.get, { raceId: race.id }))?.race.id).toBe(race.id);
});

test("somebody who called the race out loud can add their voice", async () => {
  const t = setup();
  const { recordings, share } = await finishedRace(t);
  expect(await share(ANNA)).toBe("saved");
  expect(await recordings()).toEqual([{ casterName: expect.any(String), offsetMs: 1200, url: expect.stringMatching(/^http/) }]);
});

test("nothing is stored for a browser that never called by voice, or for a file that isn't a short sound", async () => {
  const t = setup();
  const { share } = await finishedRace(t);
  expect(await share(BEN)).toBe("refused");
  expect(await share(CARL)).toBe("refused");
  expect(await share(ANNA, { type: "text/html" })).toBe("refused");
  expect(await share(ANNA, { audio: voice(1_500_001) })).toBe("refused");
  expect(await share(ANNA, { offsetMs: NaN })).toBe("refused");
  expect(await share(ANNA, { offsetMs: 1e12 })).toBe("refused");
  expect(await filesKept(t)).toBe(0);
});

test("pressing save twice keeps one recording", async () => {
  const t = setup();
  const { recordings, share } = await finishedRace(t);
  expect(await Promise.all([share(ANNA), share(ANNA)])).toEqual(["saved", "saved"]);
  expect(await share(ANNA)).toBe("saved");
  expect(await recordings()).toHaveLength(1);
  expect(await filesKept(t)).toBe(1);
});

test("a seventh voice is told there is no room, and doesn't push anyone out", async () => {
  const t = setup();
  // The last to save sorts first, which is how it used to get in ahead of the others.
  const casters = ["g", "f", "e", "d", "c", "b", "a"].map((x) => `${x}-secret-browser-id`);
  const { recordings, share } = await finishedRace(t, casters);
  const answers: string[] = [];
  for (const [i, casterId] of casters.entries()) answers.push(await share(casterId, { offsetMs: i }));
  expect(answers).toEqual([...Array(6).fill("saved"), "full"]);
  expect((await recordings()).map((r) => r.offsetMs).sort()).toEqual([0, 1, 2, 3, 4, 5]);
});

test("one browser can't keep filling the file store, race after race", async () => {
  const t = setup();
  const answers: string[] = [];
  for (let i = 0; i < 8; i++) answers.push(await (await finishedRace(t)).share(ANNA));
  expect(answers.slice(0, 5)).toEqual(Array(5).fill("saved"));
  expect(answers.at(-1)).toBe("refused");
  vi.advanceTimersByTime(60 * 60 * 1000);
  expect(await (await finishedRace(t)).share(ANNA)).toBe("saved");
});
