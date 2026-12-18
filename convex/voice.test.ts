import { expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { ANNA, BEN, goTo, network, openRoom, RACE_SURELY_OVER_MS, say, settle, setup, watch } from "./test.setup";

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
  expect(given).toBe(500);
  // Not "busy", which tells people to try again in a minute.
  expect(last).toBe("spent");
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
