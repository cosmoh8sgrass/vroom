import { expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { limiter } from "./limits";
import { ANNA, BEN, goTo, network, openRoom, RACE_SURELY_OVER_MS, say, settle, setup, watch, type T } from "./test.setup";

function assemblyWorks() {
  vi.stubEnv("ASSEMBLYAI_API_KEY", "test");
  network.mockImplementation(async (url) => (url.startsWith("https://token.") ? Response.json({ token: "pass" }) : new Response("mp3")));
}

test("one browser can't keep taking microphone passes", async () => {
  const t = setup();
  assemblyWorks();
  const take = async (casterId: string) => (await t.action(api.voice.micToken, { casterId })).status;
  for (let i = 0; i < 4; i++) expect(await take(ANNA)).toBe("ok");
  expect(await take(ANNA)).toBe("busy");
  expect(await take(BEN)).toBe("ok");
});

test("microphone passes run out for the day before the credit does", async () => {
  const t = setup();
  // The limiter starts its day at a random hour; this pins it so the day can't roll over mid-test.
  vi.spyOn(Math, "random").mockReturnValue(0);
  let given = 0;
  let last = "";
  // Twenty made-up browsers taking turns stay under both limits per minute all day long.
  for (let i = 0; i < 1500; i++) {
    last = await t.mutation(internal.voice.allowMic, { casterId: `made-up-browser-${i % 20}` });
    if (last === "ok") given++;
    vi.setSystemTime(Date.now() + 1000);
  }
  expect(given).toBe(1200);
  // Not "busy", which tells people to try again in a minute.
  expect(last).toBe("spent");
});

test("a machine that has used up its passes can't take everyone else's", async () => {
  const t = setup();
  vi.spyOn(Math, "random").mockReturnValue(0);
  const script = t.withRequestMetadata({ ip: "203.0.113.7" });
  const ask = async (from: T, casterId: string) => await from.mutation(internal.voice.allowMic, { casterId });
  let given = 0;
  for (let i = 0; i < 400; i++) {
    if ((await ask(script, `made-up-browser-${i}`)) === "ok") given++;
    vi.setSystemTime(Date.now() + 1000);
  }
  expect(given).toBe(400);
  for (let i = 0; i < 200; i++) expect(await ask(script, `another-made-up-browser-${i}`)).toBe("spent");
  expect(await ask(t.withRequestMetadata({ ip: "198.51.100.4" }), BEN)).toBe("ok");
});

test("asking for a pass while the whole site is busy doesn't use up the household's day", async () => {
  const t = setup();
  vi.spyOn(Math, "random").mockReturnValue(0);
  const home = t.withRequestMetadata({ ip: "203.0.113.7" });
  for (let i = 0; i < 150; i++) expect(await t.mutation(internal.voice.allowMic, { casterId: `rush-${i}` })).toBe("ok");
  for (let i = 0; i < 400; i++) expect(await home.mutation(internal.voice.allowMic, { casterId: `home-${i}` })).toBe("busy");
  vi.setSystemTime(Date.now() + 60_000);
  expect(await home.mutation(internal.voice.allowMic, { casterId: BEN })).toBe("ok");
});

test("a race people called is summed up out loud, once", async () => {
  const t = setup();
  assemblyWorks();
  const { code, race } = await openRoom(t);
  goTo(race, 5000);
  await say(t, race, "Moose falls asleep");
  goTo(race, RACE_SURELY_OVER_MS);
  await t.mutation(api.rooms.finish, { raceId: race.id });
  await settle(t);
  const spoken = (await watch(t, code)).recapUrl;
  expect(spoken).toMatch(/^http/);
  await t.action(internal.voice.speakRecap, { raceId: race.id, text: "again" });
  expect((await watch(t, code)).recapUrl).toBe(spoken);
  expect(await t.run(async (ctx) => (await ctx.db.system.query("_storage").take(5)).length)).toBe(1);
});

test("one address can't use up the whole site's spoken recaps", async () => {
  const t = setup();
  assemblyWorks();
  const races: Awaited<ReturnType<typeof openRoom>>["race"][] = [];
  for (let i = 0; i < 62; i++) races.push((await openRoom(t, `made-up-browser-${i}`)).race);
  goTo(races[0], 5000);
  for (const [i, race] of races.entries()) await say(t, race, "Moose falls asleep", { casterId: `made-up-browser-${i}`, source: "typed" });
  goTo(races[0], RACE_SURELY_OVER_MS);
  const script = t.withRequestMetadata({ ip: "203.0.113.7" });
  for (const race of races.slice(0, 61)) await script.mutation(api.rooms.finish, { raceId: race.id });
  await t.withRequestMetadata({ ip: "198.51.100.4" }).mutation(api.rooms.finish, { raceId: races[61].id });
  await settle(t);
  const spoken = await t.run(async (ctx) => (await ctx.db.query("races").take(100)).map((r) => r.recapId !== undefined));
  expect(spoken.slice(0, 61).filter(Boolean)).toHaveLength(60);
  expect(spoken[61]).toBe(true);
});

test("races finished while the whole site is out of recaps don't use up the household's day", async () => {
  const t = setup();
  assemblyWorks();
  const races: Awaited<ReturnType<typeof openRoom>>["race"][] = [];
  for (let i = 0; i < 61; i++) races.push((await openRoom(t, `made-up-browser-${i}`)).race);
  goTo(races[0], 5000);
  for (const [i, race] of races.entries()) await say(t, race, "Moose falls asleep", { casterId: `made-up-browser-${i}`, source: "typed" });
  goTo(races[0], RACE_SURELY_OVER_MS);
  const home = t.withRequestMetadata({ ip: "203.0.113.7" });
  await t.run(async (ctx) => void (await limiter.limit(ctx, "recapSite", { count: 300 })));
  for (const race of races.slice(0, 60)) await home.mutation(api.rooms.finish, { raceId: race.id });
  await settle(t);
  await t.run(async (ctx) => await limiter.reset(ctx, "recapSite"));
  await home.mutation(api.rooms.finish, { raceId: races[60].id });
  await settle(t);
  expect(await t.run(async (ctx) => (await ctx.db.get("races", races[60].id))?.recapId !== undefined)).toBe(true);
});

test("a race nobody called costs nothing", async () => {
  const t = setup();
  assemblyWorks();
  const { code, race } = await openRoom(t);
  goTo(race, RACE_SURELY_OVER_MS);
  await t.mutation(api.rooms.finish, { raceId: race.id });
  await settle(t);
  const seen = await watch(t, code);
  expect(seen.result).not.toBeNull();
  expect(seen).toMatchObject({ recapText: null, recapUrl: null });
});
