import { v } from "convex/values";
import { ALL_SPOKEN_LINES } from "../shared/house";
import { internal } from "./_generated/api";
import { action, env, internalAction, internalMutation, internalQuery, query, type ActionCtx } from "./_generated/server";
import { limiter, placeOf } from "./limits";

/** Irish, fast and excited: the closest thing to a real race caller. */
const CASTER_VOICE = "aai-brayden";
/** Short, because nothing caps the audio a pass takes while it lasts. */
const TOKEN_SECONDS = 120;

export const allowMic = internalMutation({
  args: { casterId: v.string() },
  handler: async (ctx, { casterId }): Promise<"ok" | "busy" | "spent"> => {
    if (!(await limiter.limit(ctx, "micToken", { key: casterId })).ok) return "busy";
    // Look before spending the place's pass: a rush that refuses everyone shouldn't also use up a household's day.
    if (!(await limiter.check(ctx, "micTokenSite")).ok) return "busy";
    const place = await placeOf(ctx);
    if (place && !(await limiter.limit(ctx, "micTokenPlace", { key: place })).ok) return "spent";
    if (!(await limiter.limit(ctx, "micTokenSite")).ok) return "busy";
    return (await limiter.limit(ctx, "micTokenDay")).ok ? "ok" : "spent";
  },
});

/**
 * A two minute pass that lets this browser send speech straight to AssemblyAI.
 * The audio never touches our server, and the pass can't be used for anything
 * except short transcription.
 */
export const micToken = action({
  args: { casterId: v.string() },
  handler: async (ctx, { casterId }): Promise<{ status: "ok"; token: string; lastsMs: number } | { status: "busy" | "spent" | "off" }> => {
    if (!env.ASSEMBLYAI_API_KEY) return { status: "off" };
    if (casterId.length > 64) return { status: "busy" };
    const allowed = await ctx.runMutation(internal.voice.allowMic, { casterId });
    if (allowed !== "ok") return { status: allowed };
    const off = { enabled: false };
    const response = await fetch("https://token.assemblyai.com/v1/token", {
      method: "POST",
      headers: { Authorization: env.ASSEMBLYAI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        product: "sync",
        expires_in_seconds: TOKEN_SECONDS,
        access: { streaming: off, speech_to_speech: off, dictation: off, tts: off, llm_gateway: off },
      }),
    });
    if (!response.ok) {
      console.error("AssemblyAI token failed:", response.status, (await response.text()).slice(0, 200));
      return { status: "off" };
    }
    const { token } = (await response.json()) as { token: string };
    // The browser stops using it early, so a phrase sent at the last moment still gets in.
    return { status: "ok", token, lastsMs: (TOKEN_SECONDS - 20) * 1000 };
  },
});

async function speak(ctx: ActionCtx, text: string) {
  const response = await fetch("https://tts.us.assemblyai.com/v1/speech", {
    method: "POST",
    headers: { Authorization: env.ASSEMBLYAI_API_KEY ?? "", "Content-Type": "application/json" },
    body: JSON.stringify({ text, voice_id: CASTER_VOICE, encoding: "mp3", sample_rate: 24000, stream: false }),
  });
  if (!response.ok) throw new Error(`AssemblyAI speech failed: ${response.status} ${(await response.text()).slice(0, 200)}`);
  return await ctx.storage.store(new Blob([await response.arrayBuffer()], { type: "audio/mpeg" }));
}

// A scheduled function has no address of its own, so the place comes from whoever finished the race.
const recapArgs = { raceId: v.id("races"), place: v.optional(v.string()) };

export const allowRecap = internalMutation({
  args: recapArgs,
  handler: async (ctx, { raceId, place }) => {
    const race = await ctx.db.get("races", raceId);
    if (!race || race.recapId) return false;
    if (!(await limiter.limit(ctx, "recap", { key: race.roomId })).ok) return false;
    // Look before spending the place's share: a site that has run out shouldn't also use up a household's day.
    if (!(await limiter.check(ctx, "recapSite")).ok) return false;
    if (place && !(await limiter.limit(ctx, "recapPlace", { key: place })).ok) return false;
    return (await limiter.limit(ctx, "recapSite")).ok;
  },
});

/** The house caster sums up a race that people called. */
export const speakRecap = internalAction({
  args: { ...recapArgs, text: v.string() },
  handler: async (ctx, { raceId, place, text }) => {
    if (!env.ASSEMBLYAI_API_KEY || !(await ctx.runMutation(internal.voice.allowRecap, { raceId, place }))) return null;
    const recapId = await speak(ctx, text);
    await ctx.runMutation(internal.voice.saveRecap, { raceId, recapId });
    return null;
  },
});

export const saveRecap = internalMutation({
  args: { raceId: v.id("races"), recapId: v.id("_storage") },
  handler: async (ctx, { raceId, recapId }) => {
    await ctx.db.patch("races", raceId, { recapId });
    return null;
  },
});

/** Speak the fixed lines once. Run after a deploy: npx convex run voice:prepare */
export const prepare = internalAction({
  args: {},
  handler: async (ctx): Promise<number> => {
    const have = new Map((await ctx.runQuery(internal.voice.savedLines, {})).map((l) => [l.key, l.text]));
    let made = 0;
    for (const line of ALL_SPOKEN_LINES) {
      if (have.get(line.key) === line.text) continue;
      await ctx.runMutation(internal.voice.saveLine, { ...line, audioId: await speak(ctx, line.text) });
      made++;
    }
    return made;
  },
});

export const savedLines = internalQuery({
  args: {},
  handler: async (ctx) => (await ctx.db.query("voiceLines").withIndex("by_key").take(200)).map(({ key, text }) => ({ key, text })),
});

export const saveLine = internalMutation({
  args: { key: v.string(), text: v.string(), audioId: v.id("_storage") },
  handler: async (ctx, line) => {
    const old = await ctx.db.query("voiceLines").withIndex("by_key", (q) => q.eq("key", line.key)).unique();
    if (old) {
      await ctx.storage.delete(old.audioId);
      await ctx.db.replace("voiceLines", old._id, line);
    } else await ctx.db.insert("voiceLines", line);
    return null;
  },
});

export const lines = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("voiceLines").withIndex("by_key").take(200);
    return await Promise.all(rows.map(async (r) => ({ key: r.key, url: await ctx.storage.getUrl(r.audioId) })));
  },
});
