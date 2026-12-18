import { expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { ANNA, BEN, goTo, openRoom, RACE_SURELY_OVER_MS, say, setup, type T } from "./test.setup";

const CARL = "carl-secret-browser-id";
const voice = (size = 1000, type = "audio/webm") => new Blob(["x".repeat(size)], { type });
const upload = async (t: T, blob: Blob) => await t.run(async (ctx) => await ctx.storage.store(blob));
const stillStored = async (t: T, id: Awaited<ReturnType<typeof upload>>) =>
  await t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null);

/** A finished race that Anna called out loud and Ben only typed into. */
async function finishedRace(t: T) {
  const { race } = await openRoom(t);
  goTo(race, 5000);
  await say(t, race, "Moose slips on a banana", { casterId: ANNA, source: "voice" });
  await say(t, race, "Kevin falls asleep", { casterId: BEN, source: "typed" });
  goTo(race, RACE_SURELY_OVER_MS);
  await t.mutation(api.rooms.finish, { raceId: race.id });
  const recordings = async () => (await t.query(api.replays.get, { raceId: race.id }))!.recordings;
  const save = async (casterId: string, audioId: Awaited<ReturnType<typeof upload>>, offsetMs = 1200) =>
    await t.mutation(api.replays.saveRecording, { raceId: race.id, casterId, audioId, offsetMs });
  return { race, recordings, save };
}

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
  const { recordings, save } = await finishedRace(t);
  expect(await save(ANNA, await upload(t, voice()))).toBe(true);
  expect(await recordings()).toEqual([{ casterName: expect.any(String), offsetMs: 1200, url: expect.stringMatching(/^http/) }]);
});

test("a browser that never called by voice can't add audio, and its upload is thrown away", async () => {
  const t = setup();
  const { recordings, save } = await finishedRace(t);
  for (const casterId of [BEN, CARL]) {
    const audioId = await upload(t, voice());
    expect(await save(casterId, audioId)).toBe(false);
    expect(await stillStored(t, audioId)).toBe(false);
  }
  expect(await recordings()).toEqual([]);
});

test("only a short sound file with a real start time is kept", async () => {
  const t = setup();
  const { recordings, save } = await finishedRace(t);
  expect(await save(ANNA, await upload(t, voice(1000, "text/html")))).toBe(false);
  expect(await save(ANNA, await upload(t, voice(1_500_001)))).toBe(false);
  expect(await save(ANNA, await upload(t, voice()), NaN)).toBe(false);
  expect(await save(ANNA, await upload(t, voice()), 1e12)).toBe(false);
  expect(await recordings()).toEqual([]);
});

test("pressing save twice doesn't destroy the recording", async () => {
  const t = setup();
  const { recordings, save } = await finishedRace(t);
  const audioId = await upload(t, voice());
  await save(ANNA, audioId);
  expect(await save(ANNA, audioId)).toBe(true);
  expect(await recordings()).toEqual([expect.objectContaining({ url: expect.stringMatching(/^http/) })]);
  const another = await upload(t, voice());
  expect(await save(ANNA, another)).toBe(true);
  expect(await stillStored(t, another)).toBe(false);
  expect(await recordings()).toHaveLength(1);
});

test("made-up browser ids can't fill the file store", async () => {
  const t = setup();
  expect(await t.mutation(api.replays.uploadUrl, { casterId: "x" })).toBeNull();
  let given = 0;
  for (let i = 0; i < 400; i++) if (await t.mutation(api.replays.uploadUrl, { casterId: `made-up-browser-${i}` })) given++;
  expect(given).toBeGreaterThan(50);
  expect(given).toBeLessThan(400);
  vi.advanceTimersByTime(25 * 60 * 60 * 1000);
  expect(await t.mutation(api.replays.uploadUrl, { casterId: ANNA })).toMatch(/^http/);
});
