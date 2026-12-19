import { v } from "convex/values";
import { allCalls, planHouse } from "../shared/house";
import { parseCall } from "../shared/parser";
import { recap } from "../shared/recap";
import { MAX_TICK, RaceSim, TICKS_PER_SECOND, type TimedCall } from "../shared/sim";
import type { GameEvent } from "../shared/effects";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { limiter, placeOf } from "./limits";
import { sourceValidator } from "./schema";
import { casterName, cleanText, MAX_CALL_LENGTH } from "./text";
import { ensureThing, picturesFor } from "./things";

export const COUNTDOWN_MS = 4200;
/** Everyone watching gets the whole list again with each call, so it can't grow for ever. */
const MAX_CALLS_PER_RACE = 200;
/** How far back a call may claim to have been made. Speech takes a moment to arrive. */
const MAX_LATE_MS = 2500;
/** Two phones in one room hear the same words, each at its own moment. */
const SAME_WORDS_MS = 3000;
export const RACE_OVER_MS = (MAX_TICK / TICKS_PER_SECOND) * 1000;
/** From the finish to the next race, unless somebody presses Next race sooner. The podium goes up 0 to 2 s after the finish. */
export const PODIUM_MS = 12_000;
/** Copying the replay link or saving a voice keeps the podium up at least this much longer, on every screen. */
export const HOLD_MS = 8000;
/** However much sharing goes on, the next race comes by this long after the finish. */
export const LONGEST_PODIUM_MS = 40_000;
const CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ";

export const casterIdOk = (id: string) => /^[a-z0-9-]{16,64}$/.test(id);

async function startRace(ctx: MutationCtx, roomId: Id<"rooms">, number: number): Promise<Id<"races">> {
  const raceId = await ctx.db.insert("races", {
    roomId,
    number,
    seed: Math.floor(Math.random() * 2 ** 31),
    startsAt: Date.now() + COUNTDOWN_MS,
    callCount: 0,
  });
  await ctx.db.patch("rooms", roomId, { raceId, raceNumber: number });
  return raceId;
}

export async function raceCalls(ctx: QueryCtx, raceId: Id<"races">): Promise<Doc<"calls">[]> {
  return await ctx.db.query("calls").withIndex("by_race", (q) => q.eq("raceId", raceId)).take(MAX_CALLS_PER_RACE);
}

export const toTimed = (c: Doc<"calls">): TimedCall => ({ id: c._id, atMs: c.atMs, events: c.events as GameEvent[] });

type Event = Doc<"calls">["events"][number];
const sameEvents = (a: Event[], b: Event[]) =>
  JSON.stringify(a.map((e) => [e.effect, e.who, e.other, e.thing, e.size, e.except])) ===
  JSON.stringify(b.map((e) => [e.effect, e.who, e.other, e.thing, e.size, e.except]));

/** When every screen moves on to the next race by itself. Null until there is a result. */
const podiumUntil = (race: Doc<"races">): number | null =>
  race.result ? Math.max(race.startsAt + race.result.endMs + PODIUM_MS, race.hold?.until ?? 0) : null;

/** What a browser needs to draw a race. Caster ids stay on the server. */
export async function raceView(ctx: QueryCtx, race: Doc<"races">) {
  const calls = await raceCalls(ctx, race._id);
  // The house caster's props are drawn before anyone visits, so the first race already shows them.
  const said = [...planHouse(race.seed), ...calls];
  const words = [...new Set(said.flatMap((c) => c.events.flatMap((e) => (e.thing ? [e.thing] : []))))];
  return {
    id: race._id,
    number: race.number,
    seed: race.seed,
    startsAt: race.startsAt,
    result: race.result ?? null,
    podiumUntil: podiumUntil(race),
    recapText: race.recapText ?? null,
    recapUrl: race.recapId ? await ctx.storage.getUrl(race.recapId) : null,
    calls: calls.map((c) => ({
      id: c._id,
      casterName: c.casterName,
      text: c.text,
      source: c.source,
      atMs: c.atMs,
      events: c.events,
      improvised: c.improvised,
      heardMs: c.heardMs ?? null,
    })),
    pictures: await picturesFor(ctx, words),
  };
}

/** The server's clock, so every browser can agree on when a race started. */
export const clock = mutation({ args: {}, handler: async () => Date.now() });

export const create = mutation({
  args: { casterId: v.string() },
  handler: async (ctx, { casterId }) => {
    if (!casterIdOk(casterId)) return { status: "limited" as const };
    // Check first, then spend: a browser stuck in a loop shouldn't lock everyone else out.
    const mine = await limiter.limit(ctx, "createRoom", { key: casterId });
    if (!mine.ok) return { status: "limited" as const };
    const place = await placeOf(ctx);
    if (place && !(await limiter.limit(ctx, "createRoomPlace", { key: place })).ok) return { status: "limited" as const };
    const site = await limiter.limit(ctx, "createRoomSite");
    if (!site.ok) return { status: "limited" as const };
    let code = "";
    do {
      code = Array.from({ length: 5 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join("");
    } while (await ctx.db.query("rooms").withIndex("by_code", (q) => q.eq("code", code)).first());
    const roomId = await ctx.db.insert("rooms", { code, raceNumber: 0 });
    await startRace(ctx, roomId, 1);
    return { status: "ok" as const, code };
  },
});

export const watch = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const room = await ctx.db.query("rooms").withIndex("by_code", (q) => q.eq("code", code)).unique();
    const race = room?.raceId ? await ctx.db.get("races", room.raceId) : null;
    return race ? await raceView(ctx, race) : null;
  },
});

/** Somebody opened a link whose last race has been swept away. False if there was never such a track. */
export const wake = mutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const room = await ctx.db.query("rooms").withIndex("by_code", (q) => q.eq("code", code)).unique();
    if (!room) return false;
    if (!room.raceId) await startRace(ctx, room._id, room.raceNumber + 1);
    return true;
  },
});

/**
 * Any browser in the room may ask for the next race. Only the first one counts. A browser that pressed
 * Next race says who it is, so the one sharing the race can still move on when it likes.
 */
export const nextRace = mutation({
  args: { code: v.string(), after: v.number(), casterId: v.optional(v.string()) },
  handler: async (ctx, { code, after, casterId }): Promise<"held" | null> => {
    const room = await ctx.db.query("rooms").withIndex("by_code", (q) => q.eq("code", code)).unique();
    if (!room || room.raceNumber !== after) return null;
    const race = room.raceId ? await ctx.db.get("races", room.raceId) : null;
    if (race && !race.result && Date.now() < race.startsAt + RACE_OVER_MS) return null;
    // One screen moving on would take the replay link or the voice button away from another mid-share.
    // A shared hold belongs to nobody, and no real id is empty.
    const who = casterId !== undefined && casterIdOk(casterId) ? casterId : null;
    if (race?.hold && Date.now() < race.hold.until && race.hold.by !== who) return "held";
    await startRace(ctx, room._id, after + 1);
    return null;
  },
});

/** Somebody on the podium is copying the replay link or saving their voice. */
export const holdPodium = mutation({
  args: { raceId: v.id("races"), casterId: v.string() },
  handler: async (ctx, { raceId, casterId }) => {
    const race = await ctx.db.get("races", raceId);
    if (!race?.result || !casterIdOk(casterId)) return null;
    const latest = race.startsAt + race.result.endMs + LONGEST_PODIUM_MS;
    const held = race.hold && Date.now() < race.hold.until ? race.hold : null;
    const until = Math.min(latest, Math.max(Date.now() + HOLD_MS, held?.until ?? 0));
    if (until <= Date.now()) return null;
    // Two people sharing at once: neither may cut the other short, so it belongs to nobody until it runs out.
    const by = !held ? casterId : held.by === casterId ? casterId : "";
    // Every write re-runs the track for every screen on it, so a hold that moves the end by less than this waits.
    if (held && held.by === by && until - held.until < HOLD_MS - 5000) return null;
    await ctx.db.patch("races", raceId, { hold: { until, by } });
    return null;
  },
});

export const call = mutation({
  args: {
    raceId: v.id("races"),
    casterId: v.string(),
    text: v.string(),
    source: sourceValidator,
    atMs: v.number(),
    heardMs: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!casterIdOk(args.casterId) || args.text.length > MAX_CALL_LENGTH * 2) return { status: "limited" as const };
    const allowed = await limiter.limit(ctx, "call", { key: args.casterId });
    if (!allowed.ok) return { status: "limited" as const };
    const race = await ctx.db.get("races", args.raceId);
    const raceNow = race ? Date.now() - race.startsAt : 0;
    if (!race || race.result || raceNow > RACE_OVER_MS) return { status: "over" as const };
    if (race.callCount >= MAX_CALLS_PER_RACE) return { status: "full" as const };

    const text = cleanText(args.text);
    const earlier = await ctx.db.query("calls").withIndex("by_race", (q) => q.eq("raceId", race._id)).order("desc").first();
    const lastRacer = earlier?.events.map((e) => e.who).find((w) => w !== undefined && w >= 0) ?? null;
    const parsed = parseCall(text, { lastRacer });
    if (parsed.events.length === 0) return { status: "nothing" as const, text };

    // NaN would slip through the clamp, and a race stops taking calls at the first one that has no time.
    const claimed = Number.isFinite(args.atMs) ? args.atMs : raceNow;
    const atMs = Math.round(Math.max(0, Math.min(raceNow + 150, Math.max(raceNow - MAX_LATE_MS, claimed))));
    if (args.source === "voice") {
      const near = await ctx.db
        .query("calls")
        .withIndex("by_race", (q) => q.eq("raceId", race._id).gt("atMs", atMs - SAME_WORDS_MS).lt("atMs", atMs + SAME_WORDS_MS))
        .take(50);
      // Somebody else's mic in the same room already sent this. Their words are often
      // heard a little differently, but what they make happen is the same.
      const heard = near.some((c) => c.source === "voice" && c.casterId !== args.casterId && sameEvents(c.events, parsed.events));
      if (heard) return { status: "heard" as const };
    }
    // Last, so calls that are refused or never kept don't use up the share of friends on the same Wi-Fi.
    const place = await placeOf(ctx);
    if (place && !(await limiter.limit(ctx, "callPlace", { key: `${place}:${race._id}` })).ok) return { status: "limited" as const };
    const name = casterName(args.casterId);
    const callId = await ctx.db.insert("calls", {
      raceId: race._id,
      casterId: args.casterId,
      casterName: name,
      text,
      source: args.source,
      atMs,
      events: parsed.events,
      improvised: parsed.improvised,
      ...(args.heardMs !== undefined && args.heardMs >= 0 && args.heardMs < 60_000 ? { heardMs: Math.round(args.heardMs) } : {}),
    });
    await ctx.db.patch("races", race._id, { callCount: race.callCount + 1 });
    for (const word of new Set(parsed.events.flatMap((e) => (e.thing ? [e.thing] : [])))) {
      await ensureThing(ctx, word, args.casterId, name);
    }
    return { status: "ok" as const, callId };
  },
});

/**
 * A browser says the race is over. The server doesn't take its word for it: it
 * replays the race from the seed and the calls and works out the winner itself.
 */
export const finish = mutation({
  args: { raceId: v.id("races") },
  handler: async (ctx, { raceId }) => {
    const race = await ctx.db.get("races", raceId);
    if (!race || race.result) return null;
    const calls = await raceCalls(ctx, raceId);
    const state = new RaceSim(race.seed, allCalls(race.seed, calls.map(toTimed))).runToFinish();
    const endMs = Math.round((state.tick / TICKS_PER_SECOND) * 1000);
    if (Date.now() < race.startsAt + endMs - 400) return null;
    const recapText = race.callCount > 0 ? recap(state, race.seed) : undefined;
    await ctx.db.patch("races", raceId, { result: { finishers: state.finishers.slice(0, 3), endMs }, ...(recapText ? { recapText } : {}) });
    for (let racer = 0; racer < 6; racer++) {
      const count = (...types: string[]) => state.moments.filter((m) => m.who === racer && types.includes(m.type)).length;
      const add = {
        races: 1,
        wins: state.finishers[0] === racer ? 1 : 0,
        falls: count("trip", "tripOver", "drop", "hole"),
        naps: count("sleep"),
        abductions: count("ufo"),
        thingsEaten: count("eat"),
      };
      const row = await ctx.db.query("careers").withIndex("by_racer", (q) => q.eq("racer", racer)).unique();
      if (!row) await ctx.db.insert("careers", { racer, ...add });
      else {
        await ctx.db.patch("careers", row._id, {
          races: row.races + add.races,
          wins: row.wins + add.wins,
          falls: row.falls + add.falls,
          naps: row.naps + add.naps,
          abductions: row.abductions + add.abductions,
          thingsEaten: row.thingsEaten + add.thingsEaten,
        });
      }
    }
    if (recapText) {
      const place = await placeOf(ctx);
      await ctx.scheduler.runAfter(0, internal.voice.speakRecap, { raceId, text: recapText, ...(place ? { place } : {}) });
    }
    return null;
  },
});

/** Races nobody called are only kept for a day. Tracks stay, because somebody may have shared the link. */
export const sweep = internalMutation({
  args: {},
  handler: async (ctx) => {
    const old = await ctx.db
      .query("races")
      .withIndex("by_call_count", (q) => q.eq("callCount", 0).lt("_creationTime", Date.now() - 24 * 60 * 60 * 1000))
      .take(500);
    for (const race of old) {
      const room = await ctx.db.get("rooms", race.roomId);
      if (room?.raceId === race._id) await ctx.db.patch("rooms", room._id, { raceId: undefined });
      await ctx.db.delete("races", race._id);
    }
    if (old.length === 500) await ctx.scheduler.runAfter(0, internal.rooms.sweep, {});
    return null;
  },
});
