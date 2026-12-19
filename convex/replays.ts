import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, internalMutation, query, type MutationCtx } from "./_generated/server";
import { limiter, placeOf } from "./limits";
import { casterIdOk, RACE_OVER_MS, raceCalls, raceView } from "./rooms";
import { casterName } from "./text";

const MAX_RECORDING_BYTES = 1_500_000;
const MAX_VOICES = 6;

export const get = query({
  args: { raceId: v.string() },
  handler: async (ctx, args) => {
    const raceId = ctx.db.normalizeId("races", args.raceId);
    const race = raceId ? await ctx.db.get("races", raceId) : null;
    if (!race?.result) return null;
    const recordings = await ctx.db.query("recordings").withIndex("by_race", (q) => q.eq("raceId", race._id)).take(MAX_VOICES);
    return {
      race: await raceView(ctx, race),
      recordings: await Promise.all(
        recordings.map(async (r) => ({ casterName: r.casterName, offsetMs: r.offsetMs, url: await ctx.storage.getUrl(r.audioId) })),
      ),
    };
  },
});

type Answer = "saved" | "full" | "refused";
const take = { raceId: v.id("races"), casterId: v.string(), offsetMs: v.number() };

/** Null means this voice may go in. */
async function objection(ctx: MutationCtx, { raceId, casterId, offsetMs }: { raceId: Id<"races">; casterId: string; offsetMs: number }): Promise<Answer | null> {
  if (!casterIdOk(casterId) || !(Math.abs(offsetMs) <= RACE_OVER_MS)) return "refused";
  // Voices go in from the podium. Before it, anybody could claim a slot with a call they said was spoken.
  if (!(await ctx.db.get("races", raceId))?.result) return "refused";
  const there = await ctx.db.query("recordings").withIndex("by_race", (q) => q.eq("raceId", raceId)).take(MAX_VOICES);
  if (there.some((r) => r.casterId === casterId)) return "saved";
  if (there.length >= MAX_VOICES) return "full";
  return (await raceCalls(ctx, raceId)).some((c) => c.casterId === casterId && c.source === "voice") ? null : "refused";
}

/**
 * Add your own voice to a replay. Only people who called the race out loud can.
 * The file comes through here, not through an upload link: a link takes files of
 * any size from anyone who holds it.
 */
export const share = action({
  args: { ...take, audio: v.bytes(), type: v.string() },
  handler: async (ctx, { audio, type, ...mine }): Promise<Answer> => {
    if (audio.byteLength > MAX_RECORDING_BYTES || !/^audio\/[a-z0-9]+$/.test(type)) return "refused";
    const no = await ctx.runMutation(internal.replays.allow, mine);
    if (no) return no;
    const audioId = await ctx.storage.store(new Blob([audio], { type }));
    const answer = await ctx.runMutation(internal.replays.keep, { ...mine, audioId });
    if (answer) await ctx.storage.delete(audioId);
    return answer ?? "saved";
  },
});

export const allow = internalMutation({
  args: take,
  handler: async (ctx, mine): Promise<Answer | null> => {
    const no = await objection(ctx, mine);
    if (no) return no;
    if (!(await limiter.limit(ctx, "recording", { key: mine.casterId })).ok) return "refused";
    // Look before spending the place's share of this race: friends refused while the site is full may try again later.
    if (!(await limiter.check(ctx, "recordingSite")).ok) return "refused";
    const place = await placeOf(ctx);
    if (place && !(await limiter.limit(ctx, "recordingPlace", { key: `${place}:${mine.raceId}` })).ok) return "refused";
    return (await limiter.limit(ctx, "recordingSite")).ok ? null : "refused";
  },
});

export const keep = internalMutation({
  args: { ...take, audioId: v.id("_storage") },
  handler: async (ctx, { audioId, ...mine }): Promise<Answer | null> => {
    // Two presses at once both get past allow(), and only one may stay.
    const no = await objection(ctx, mine);
    if (no) return no;
    await ctx.db.insert("recordings", { ...mine, offsetMs: Math.round(mine.offsetMs), casterName: casterName(mine.casterId), audioId });
    return null;
  },
});
