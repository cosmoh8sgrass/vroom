import { expect, test, vi } from "vitest";
import { planHouse } from "../shared/house";
import { api, internal } from "./_generated/api";
import { ANNA, BEN, goTo, network, openRoom, say, settle, setup, watch, type T } from "./test.setup";
import { casterName } from "./text";

const MINUTE_MS = 60_000;
const picture = () => new Blob(["a drawing"], { type: "image/webp" });

/** Treg answers straight away with a finished picture. */
function tregWorks() {
  vi.stubEnv("TREG_TOKEN", "test");
  network.mockImplementation(async (url) =>
    url.startsWith("https://treg.to/")
      ? Response.json({ id: "p1", status: "succeeded", output: ["https://pictures.example/1.webp"] })
      : new Response(picture()),
  );
}
/** Treg is busy: the picture is still being drawn the first `slow` times anyone asks after it. */
function tregIsSlow(slow: number) {
  vi.stubEnv("TREG_TOKEN", "test");
  let asked = 0;
  network.mockImplementation(async (url) =>
    !url.startsWith("https://treg.to/")
      ? new Response(picture())
      : Response.json(asked++ < slow ? { id: "p1", status: "processing" } : { id: "p1", status: "succeeded", output: ["https://pictures.example/1.webp"] }),
  );
}
function tregIsDown() {
  vi.stubEnv("TREG_TOKEN", "test");
  network.mockImplementation(async () => new Response("down", { status: 503 }));
}

const thing = async (t: T, word: string) =>
  await t.run(async (ctx) => await ctx.db.query("things").withIndex("by_word", (q) => q.eq("word", word)).unique());

/** Say something in a brand new race, so the race itself never gets in the way. */
async function shout(t: T, text: string, casterId = ANNA) {
  const { code, race } = await openRoom(t, casterId);
  goTo(race, 1000);
  expect((await say(t, race, text, { casterId })).status).toBe("ok");
  return code;
}

test("shouting a new thing gets it drawn, shown in the race and hung in the museum", async () => {
  const t = setup();
  tregWorks();
  const code = await shout(t, "Kevin is hit by a piano");
  const piano = async () => (await watch(t, code)).pictures.find((p) => p.word === "piano");
  expect(await piano()).toEqual({ word: "piano", status: "drawing", url: null });
  await settle(t);
  expect(await piano()).toEqual({ word: "piano", status: "ready", url: expect.stringMatching(/^http/) });
  expect((await t.query(api.things.museum, {})).things).toEqual([
    { word: "piano", firstCaster: expect.any(String), count: 1, url: expect.stringMatching(/^http/) },
  ]);
});

test("the museum hangs finished pictures first, then the things still waiting for one, newest first", async () => {
  const t = setup();
  await t.run(async (ctx) => {
    const imageId = await ctx.storage.store(picture());
    const row = { firstCaster: "Golden Otter", count: 1, attempts: 1, lastAttemptAt: 0 };
    await ctx.db.insert("things", { ...row, word: "piano", status: "ready", imageId });
    await ctx.db.insert("things", { ...row, word: "anvil", status: "drawing" });
    await ctx.db.insert("things", { ...row, word: "shark", status: "failed" });
  });
  const { things } = await t.query(api.things.museum, {});
  expect(things.map((r) => [r.word, r.url === null])).toEqual([["piano", false], ["shark", true], ["anvil", true]]);
});

test("a thing called while nothing can be drawn still hangs in the museum, with the first caller's name", async () => {
  const t = setup();
  await shout(t, "Kevin is hit by a piano");
  await shout(t, "Crab is hit by a piano", BEN);
  expect((await t.query(api.things.museum, {})).things).toEqual([{ word: "piano", firstCaster: casterName(ANNA), count: 2, url: null }]);
});

test("pictures drawn before anyone visits show in the races the house caster calls", async () => {
  const t = setup();
  const { code, race } = await openRoom(t);
  await t.run(async (ctx) => await ctx.db.patch("races", race.id, { seed: 7 }));
  const props = planHouse(7).flatMap((c) => c.events.flatMap((e) => (e.thing ? [e.thing] : [])));
  expect(props).toContain("shark");
  await t.run(async (ctx) => {
    const imageId = await ctx.storage.store(picture());
    await ctx.db.insert("things", { word: "shark", status: "ready", imageId, firstCaster: "The house", count: 0, attempts: 1, lastAttemptAt: 0 });
  });
  expect((await watch(t, code)).pictures).toContainEqual({ word: "shark", status: "ready", url: expect.stringMatching(/^http/) });
});

test("a thing that is already drawn is never paid for again", async () => {
  const t = setup();
  tregWorks();
  await shout(t, "Kevin is hit by a piano");
  await settle(t);
  const first = await thing(t, "piano");
  vi.advanceTimersByTime(60 * MINUTE_MS);
  await shout(t, "Crab is hit by a piano", BEN);
  await settle(t);
  expect(await thing(t, "piano")).toMatchObject({ status: "ready", attempts: 1, count: 2, imageId: first?.imageId });
});

test("every ask for a picture gets its own answer, even on a fresh database", async () => {
  // Two deployments with the same key: the second must not be handed the first one's dead link.
  const keys: unknown[] = [];
  for (let i = 0; i < 2; i++) {
    const t = setup();
    tregWorks();
    await shout(t, "Kevin is hit by a piano");
    await settle(t);
    const asked = network.mock.calls.filter(([url]) => url.includes("flux-schnell")).at(-1)!;
    keys.push(new Headers(asked[1]?.headers).get("Idempotency-Key"));
    vi.advanceTimersByTime(MINUTE_MS);
  }
  expect(keys[0]).toMatch(/piano/);
  expect(keys[0]).not.toBe(keys[1]);
});

test("a picture that failed is tried again later, and not for ever", async () => {
  const t = setup();
  tregIsDown();
  vi.spyOn(console, "error").mockImplementation(() => {});
  await shout(t, "Kevin is hit by a piano");
  await settle(t);
  expect(await thing(t, "piano")).toMatchObject({ status: "failed", attempts: 1 });
  await shout(t, "Kevin is hit by a piano");
  expect(await thing(t, "piano")).toMatchObject({ status: "failed", attempts: 1 });
  for (let i = 0; i < 8; i++) {
    vi.advanceTimersByTime(11 * MINUTE_MS);
    await shout(t, "Kevin is hit by a piano");
    await settle(t);
  }
  expect(await thing(t, "piano")).toMatchObject({ status: "failed", attempts: 5 });
});

test("a picture the drawing service is slow with still arrives, and one that never comes is given up on", async () => {
  const t = setup();
  tregIsSlow(50);
  await shout(t, "Kevin is hit by a piano");
  await settle(t);
  expect(await thing(t, "piano")).toMatchObject({ status: "ready", attempts: 1 });

  tregIsSlow(Infinity);
  vi.spyOn(console, "error").mockImplementation(() => {});
  await shout(t, "Kevin is hit by an anvil");
  await settle(t);
  expect(await thing(t, "anvil")).toMatchObject({ status: "failed", attempts: 1 });
});

test("pictures can be drawn again, and the old one stays up until a new one is in", async () => {
  const t = setup();
  tregWorks();
  await shout(t, "Kevin is hit by a piano");
  await shout(t, "Kevin is hit by an anvil");
  await settle(t);
  const files = async () => await t.run(async (ctx) => (await ctx.db.system.query("_storage").take(10)).length);
  const first = (await thing(t, "piano"))!.imageId;
  vi.advanceTimersByTime(MINUTE_MS);
  expect(await t.mutation(internal.things.redraw, {})).toBe(2);
  expect(await thing(t, "piano")).toMatchObject({ status: "ready", imageId: first });
  await settle(t);
  const second = (await thing(t, "piano"))!.imageId;
  expect(second).not.toBe(first);
  expect(await files()).toBe(2);

  tregIsDown();
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await t.mutation(internal.things.redraw, { words: ["piano", "shark"] })).toBe(1);
  await settle(t);
  expect(await thing(t, "piano")).toMatchObject({ status: "ready", imageId: second });
  expect(await files()).toBe(2);
});

test("a picture whose drawing died halfway doesn't stay blank for ever", async () => {
  const t = setup();
  tregWorks();
  const now = Date.now();
  // What is left behind when the server restarts in the middle of a drawing.
  await t.run(async (ctx) => {
    const row = { status: "drawing" as const, firstCaster: "Golden Otter", count: 1, attempts: 1, lastAttemptAt: now };
    await ctx.db.insert("things", { ...row, word: "piano" });
    await ctx.db.insert("things", { ...row, word: "anvil" });
  });
  await shout(t, "Kevin is hit by a piano");
  expect(await t.mutation(internal.things.prepare, { words: ["anvil"] })).toBe(0);
  await settle(t);
  expect(await thing(t, "piano")).toMatchObject({ status: "drawing", attempts: 1 });

  vi.advanceTimersByTime(11 * MINUTE_MS);
  await shout(t, "Kevin is hit by a piano");
  expect(await t.mutation(internal.things.prepare, { words: ["anvil"] })).toBe(1);
  await settle(t);
  expect(await thing(t, "piano")).toMatchObject({ status: "ready", attempts: 2 });
  expect(await thing(t, "anvil")).toMatchObject({ status: "ready", attempts: 2 });
});

test("a missing key doesn't use up a thing's chances of ever being drawn", async () => {
  const t = setup();
  await shout(t, "Kevin is hit by a piano");
  await settle(t);
  expect(await thing(t, "piano")).toMatchObject({ status: "failed", attempts: 0 });
  tregWorks();
  await shout(t, "Kevin is hit by a piano");
  await settle(t);
  expect(await thing(t, "piano")).toMatchObject({ status: "ready", attempts: 1 });
});

test("one browser can only have so many pictures drawn an hour", async () => {
  const t = setup();
  tregWorks();
  const words = "piano,anvil,shark,tractor,croissant,trombone,fridge,skateboard,pizza,helicopter,octopus,ladder,burger,penguin".split(",");
  for (const word of words) {
    await shout(t, `Kevin is hit by a ${word}`);
    vi.advanceTimersByTime(15_000);
  }
  const drawn = async () => await t.run(async (ctx) => (await ctx.db.query("things").take(50)).filter((r) => r.attempts > 0).length);
  expect(await drawn()).toBe(12);
  await shout(t, `Kevin is hit by a ${words.at(-1)}`, BEN);
  expect(await drawn()).toBe(13);
});

test("only words from the list can reach the picture service", async () => {
  const t = setup();
  tregWorks();
  await expect(t.mutation(internal.things.prepare, { words: ["a naked prime minister"] })).rejects.toThrow("not on the list");
});
