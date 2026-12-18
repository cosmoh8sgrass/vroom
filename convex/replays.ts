import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { limiter } from "./limits";
import { casterIdOk, RACE_OVER_MS, raceCalls, raceView } from "./rooms";
import { casterName } from "./text";

const MAX_RECORDING_BYTES = 1_500_000;

export const get = query({
  args: { raceId: v.string() },
  handler: async (ctx, args) => {
    const raceId = ctx.db.normalizeId("races", args.raceId);
    const race = raceId ? await ctx.db.get("races", raceId) : null;
    if (!race?.result) return null;
    const recordings = await ctx.db.query("recordings").withIndex("by_race", (q) => q.eq("raceId", race._id)).take(6);
    return {
      race: await raceView(ctx, race),
      recordings: await Promise.all(
        recordings.map(async (r) => ({ casterName: r.casterName, offsetMs: r.offsetMs, url: await ctx.storage.getUrl(r.audioId) })),
      ),
    };
  },
});

export const uploadUrl = mutation({
  args: { casterId: v.string() },
  handler: async (ctx, { casterId }) => {
    if (!casterIdOk(casterId)) return null;
    const mine = await limiter.limit(ctx, "recording", { key: casterId });
    if (!mine.ok) return null;
    const site = await limiter.limit(ctx, "recordingSite");
    return site.ok ? await ctx.storage.generateUploadUrl() : null;
  },
});

/** Add your own voice to a replay. Only people who called the race can. */
export const saveRecording = mutation({
  args: { raceId: v.id("races"), casterId: v.string(), audioId: v.id("_storage"), offsetMs: v.number() },
  handler: async (ctx, { raceId, casterId, audioId, offsetMs }) => {
    const file = await ctx.db.system.get("_storage", audioId);
    const called = (await raceCalls(ctx, raceId)).some((c) => c.casterId === casterId && c.source === "voice");
    const old = await ctx.db.query("recordings").withIndex("by_race", (q) => q.eq("raceId", raceId).eq("casterId", casterId)).unique();
    // A second press of save sends the same file again, and deleting it would silence the replay.
    if (old?.audioId === audioId) return true;
    const inRace = Math.abs(offsetMs) <= RACE_OVER_MS;
    if (!file || !called || old || !inRace || file.size > MAX_RECORDING_BYTES || !file.contentType?.startsWith("audio/")) {
      if (file) await ctx.storage.delete(audioId);
      return old !== null;
    }
    await ctx.db.insert("recordings", { raceId, casterId, casterName: casterName(casterId), audioId, offsetMs: Math.round(offsetMs) });
    return true;
  },
});
