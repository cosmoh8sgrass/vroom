import { v } from "convex/values";
import { THINGS } from "../shared/things";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { env, internalAction,internalMutation, internalQuery, query, type ActionCtx, type MutationCtx, type QueryCtx } from "./_generated/server";
import { limiter, placeOf } from "./limits";

/** A drawing cut off by a restart never reports back, so after this long it counts as failed. */
const RETRY_AFTER_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

/** Count a mention, and have the thing drawn if nobody has shouted it before. */
export async function ensureThing(ctx: MutationCtx, word: string, casterId: string, name: string): Promise<void> {
  if (!THINGS.has(word)) return;
  const now = Date.now();
  const row = await ctx.db.query("things").withIndex("by_word", (q) => q.eq("word", word)).unique();
  if (row) {
    const retry = row.status !== "ready" && row.attempts < MAX_ATTEMPTS && now - row.lastAttemptAt > RETRY_AFTER_MS;
    await ctx.db.patch("things", row._id, { count: row.count + 1 });
    if (!retry) return;
  }
  // The first caller goes on the museum wall now, even if the picture has to wait for a later mention.
  const id = row?._id ?? (await ctx.db.insert("things", { word, status: "failed", firstCaster: name, firstCasterId: casterId, count: 1, attempts: 0, lastAttemptAt: 0 }));
  if (!env.TREG_TOKEN) return;
  // Check first, then spend: a blocked caster shouldn't use up the site's budget.
  const mine = await limiter.limit(ctx, "picture", { key: casterId });
  if (!mine.ok) return;
  // Look before spending the place's share: a site that has run out shouldn't also use up a household's day.
  if (!(await limiter.check(ctx, "pictureSite")).ok) return;
  const place = await placeOf(ctx);
  if (place && !(await limiter.limit(ctx, "picturePlace", { key: place })).ok) return;
  if (!(await limiter.limit(ctx, "pictureSite")).ok) return;
  await ctx.db.patch("things", id, { status: "drawing", attempts: (row?.attempts ?? 0) + 1, lastAttemptAt: now });
  await ctx.scheduler.runAfter(0, internal.things.draw, { word, askedAt: now });
}

export async function picturesFor(ctx: QueryCtx, words: string[]) {
  return await Promise.all(
    words.map(async (word) => {
      const row = await ctx.db.query("things").withIndex("by_word", (q) => q.eq("word", word)).unique();
      return { word, status: row?.status ?? ("failed" as const), url: row?.imageId ? await ctx.storage.getUrl(row.imageId) : null };
    }),
  );
}

interface Prediction { id?: string; status?: string; output?: string | string[] }

// A busy Treg can take minutes over a picture. Giving up would leave it blank until somebody
// says the word again after RETRY_AFTER_MS, so it is looked at again for a while, well inside that.
const LOOK_AGAIN_MS = 5000;
const LOOKS = 24;
/** Pictures asked for together are spaced out, so they don't all queue at Treg at once. */
const APART_MS = 700;

const tregHeaders = (token: string) => ({ "X-Treg-Token": token, "Content-Type": "application/json", "X-Treg-Route-Max-Cost": "0.004" });
const stillDrawing = (p: Prediction) => !["succeeded", "failed", "canceled"].includes(p.status ?? "");

async function lookUp(token: string, now: Prediction): Promise<Prediction> {
  const poll = await fetch(`https://treg.to/call/replicate.predictions.get?id=${encodeURIComponent(now.id ?? "")}`, { headers: tregHeaders(token) });
  return poll.ok ? ((await poll.json()) as Prediction) : now;
}

/** Draw one thing with FLUX Schnell through Treg. Usually takes about a second. */
export const draw = internalAction({
  args: { word: v.string(), askedAt: v.number() },
  handler: async (ctx, { word, askedAt }) => {
    await follow(ctx, word, LOOKS, async (token) => {
      const prompt =
        `Cartoon sticker of a single ${word} in its natural real-life colours, bright saturated cartoon colours, thick black outline, ` +
        `simple bold shapes, funny, whole object visible and centred, side view, isolated on a plain pure white background, no text, no shadow`;
      const submit = await fetch("https://treg.to/call/replicate.image-gen.flux-schnell", {
        method: "POST",
        // Treg answers a repeated key from memory, and by then the picture's link is dead. So every ask has its own.
        headers: { ...tregHeaders(token), Prefer: "wait=10", "Idempotency-Key": `called-it-${word.replace(/[^a-z]+/g, "-")}-${askedAt}` },
        body: JSON.stringify({ input: { prompt, num_outputs: 1, aspect_ratio: "1:1", output_format: "webp" } }),
      });
      if (!submit.ok) throw new Error(`Treg said ${submit.status}: ${(await submit.text()).slice(0, 200)}`);
      let prediction = (await submit.json()) as Prediction;
      for (let i = 0; i < 40 && stillDrawing(prediction) && prediction.id; i++) {
        await new Promise((r) => setTimeout(r, 400));
        prediction = await lookUp(token, prediction);
      }
      return prediction;
    });
    return null;
  },
});

/** Look again at a picture Treg was still drawing. */
export const look = internalAction({
  args: { word: v.string(), id: v.string(), looksLeft: v.number() },
  handler: async (ctx, { word, id, looksLeft }) => {
    await follow(ctx, word, looksLeft - 1, async (token) => await lookUp(token, { id, status: "processing" }));
    return null;
  },
});

/** Keep the finished picture, come back later for one still being drawn, or give up on it. */
async function follow(ctx: ActionCtx, word: string, looksLeft: number, ask: (token: string) => Promise<Prediction>) {
  try {
    const token = env.TREG_TOKEN;
    if (!token || !THINGS.has(word)) throw new Error("not drawable");
    const prediction = await ask(token);
    if (stillDrawing(prediction) && prediction.id && looksLeft > 0) {
      await ctx.scheduler.runAfter(LOOK_AGAIN_MS, internal.things.look, { word, id: prediction.id, looksLeft });
      return;
    }
    const url = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
    if (prediction.status !== "succeeded" || !url) throw new Error(`picture ${stillDrawing(prediction) ? "never finished" : prediction.status}`);
    // Treg's links expire, so the picture is copied into Convex storage.
    const image = await fetch(url);
    const blob = await image.blob();
    if (!image.ok || !blob.type.startsWith("image/") || blob.size > 3_000_000) throw new Error("bad picture file");
    await ctx.runMutation(internal.things.drawn, { word, imageId: await ctx.storage.store(blob) });
  } catch (error) {
    console.error(`Could not draw "${word}":`, error instanceof Error ? error.message : error);
    await ctx.runMutation(internal.things.drawn, { word });
  }
}

export const drawn = internalMutation({
  args: { word: v.string(), imageId: v.optional(v.id("_storage")) },
  handler: async (ctx, { word, imageId }) => {
    const row = await ctx.db.query("things").withIndex("by_word", (q) => q.eq("word", word)).unique();
    if (!row) return null;
    if (!imageId) {
      // A redraw that failed leaves the old picture up.
      if (!row.imageId) await ctx.db.patch("things", row._id, { status: "failed" });
      return null;
    }
    if (row.imageId) await ctx.storage.delete(row.imageId);
    await ctx.db.patch("things", row._id, { status: "ready", imageId });
    return null;
  },
});

const MUSEUM_SIZE = 240;
/** Two rows of things still waiting for a picture show what is coming. A whole wall of them looks unfinished. */
const STAND_INS = 12;

/** The wall of everything anyone has shouted into existence: pictures first, then a few of the rest, each newest first. */
export const museum = query({
  args: { casterId: v.optional(v.string()) },
  handler: async (ctx, { casterId }) => {
    const newest = async (status: Doc<"things">["status"], n: number) =>
      n > 0 ? await ctx.db.query("things").withIndex("by_status", (q) => q.eq("status", status)).order("desc").take(n) : [];
    const ready = await newest("ready", MUSEUM_SIZE);
    const left = Math.min(STAND_INS, MUSEUM_SIZE - ready.length);
    const waiting = [...(await newest("drawing", left)), ...(await newest("failed", left))];
    const rows = [...ready, ...waiting.sort((a, b) => b._creationTime - a._creationTime).slice(0, left)];
    const careers = await ctx.db.query("careers").withIndex("by_racer").take(6);
    return {
      things: await Promise.all(
        rows.map(async (r) => ({
          word: r.word,
          firstCaster: r.firstCaster,
          count: r.count,
          url: r.imageId ? await ctx.storage.getUrl(r.imageId) : null,
          mine: casterId !== undefined && r.firstCasterId === casterId,
        })),
      ),
      careers: careers.map(({ racer, races, wins, falls, naps, abductions, thingsEaten }) => ({ racer, races, wins, falls, naps, abductions, thingsEaten })),
    };
  },
});

/** Draw the words the house caster uses, and a few favourites, before anyone visits. */
export const prepare = internalMutation({
  args: { words: v.array(v.string()) },
  handler: async (ctx, { words }) => {
    let started = 0;
    for (const word of words) {
      if (!THINGS.has(word)) throw new Error(`"${word}" is not on the list`);
      const row = await ctx.db.query("things").withIndex("by_word", (q) => q.eq("word", word)).unique();
      const onItsWay = row?.status === "drawing" && Date.now() - row.lastAttemptAt <= RETRY_AFTER_MS;
      if (row?.status === "ready" || onItsWay) continue;
      const attempts = (row?.attempts ?? 0) + 1;
      const askedAt = Date.now();
      if (row) await ctx.db.patch("things", row._id, { status: "drawing", attempts, lastAttemptAt: askedAt });
      else await ctx.db.insert("things", { word, status: "drawing", firstCaster: "The house", count: 0, attempts, lastAttemptAt: askedAt });
      await ctx.scheduler.runAfter(started * APART_MS, internal.things.draw, { word, askedAt });
      started++;
    }
    return started;
  },
});

/** A mutation may start at most 1,000 other functions. This also keeps one run to about $1.50. */
const REDRAWS_PER_RUN = 500;

/**
 * Draw finished pictures again after the prompt changes: the given words, or every one, at about
 * $0.003 each. Run once per deployment: npx convex run things:redraw
 * While it answers more: true, wait doneInMs, so Treg isn't asked for two at once, then run it again with the
 * cursor it gave: npx convex run things:redraw '{"cursor":"..."}'
 */
export const redraw = internalMutation({
  args: { words: v.optional(v.array(v.string())), cursor: v.optional(v.string()) },
  handler: async (ctx, { words, cursor }) => {
    if (words && words.length > REDRAWS_PER_RUN) throw new Error(`At most ${REDRAWS_PER_RUN} words at a time`);
    const { page, isDone, continueCursor } = words
      ? { page: await Promise.all(words.map(async (word) => await ctx.db.query("things").withIndex("by_word", (q) => q.eq("word", word)).unique())), isDone: true, continueCursor: null }
      : await ctx.db.query("things").withIndex("by_status", (q) => q.eq("status", "ready")).paginate({ cursor: cursor ?? null, numItems: REDRAWS_PER_RUN });
    let started = 0;
    for (const row of page) {
      // It stays "ready" so the old picture is shown until the new one replaces it.
      if (row?.status !== "ready") continue;
      const askedAt = Date.now();
      await ctx.db.patch("things", row._id, { attempts: row.attempts + 1, lastAttemptAt: askedAt });
      await ctx.scheduler.runAfter(started * APART_MS, internal.things.draw, { word: row.word, askedAt });
      started++;
    }
    return { started, doneInMs: started * APART_MS, more: !isDone, cursor: isDone ? null : continueCursor };
  },
});

/** Pictures the drawing service turned down. A thing nobody has asked it for yet isn't one. */
export const failures = internalQuery({
  args: {},
  handler: async (ctx) =>
    (await ctx.db.query("things").withIndex("by_status", (q) => q.eq("status", "failed")).take(1200)).filter((r) => r.attempts > 0).map((r) => r.word),
});
