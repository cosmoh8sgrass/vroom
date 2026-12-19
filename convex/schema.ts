import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/** One race event. The meaning of each field is in shared/effects.ts. */
export const eventValidator = v.object({
  effect: v.string(),
  who: v.optional(v.number()),
  other: v.optional(v.number()),
  thing: v.optional(v.string()),
  size: v.optional(v.union(v.literal("giant"), v.literal("tiny"))),
  except: v.optional(v.array(v.number())),
});

export const sourceValidator = v.union(v.literal("voice"), v.literal("typed"), v.literal("tap"));

export default defineSchema({
  /** A track with its own link. Everyone who opens the link sees the same race. */
  rooms: defineTable({
    code: v.string(),
    raceId: v.optional(v.id("races")),
    raceNumber: v.number(),
  }).index("by_code", ["code"]),

  /** A race is only a seed and a start time. Positions are never stored. */
  races: defineTable({
    roomId: v.id("rooms"),
    number: v.number(),
    seed: v.number(),
    startsAt: v.number(),
    callCount: v.number(),
    /** Set once the server has replayed the race itself. */
    result: v.optional(v.object({ finishers: v.array(v.number()), endMs: v.number() })),
    recapId: v.optional(v.id("_storage")),
    recapText: v.optional(v.string()),
    /** Somebody on the podium is sharing the race, so nobody else may start the next one before `until`. */
    hold: v.optional(v.object({ until: v.number(), by: v.string() })),
  })
    .index("by_call_count", ["callCount"]),

  /** Something a person said, and what it did. */
  calls: defineTable({
    raceId: v.id("races"),
    casterId: v.string(),
    casterName: v.string(),
    text: v.string(),
    source: sourceValidator,
    atMs: v.number(),
    events: v.array(eventValidator),
    improvised: v.boolean(),
    /** End of speech to words on this machine, measured by the caster's browser. */
    heardMs: v.optional(v.number()),
  }).index("by_race", ["raceId", "atMs"]),

  /** Everything anyone has shouted into existence. */
  things: defineTable({
    word: v.string(),
    status: v.union(v.literal("drawing"), v.literal("ready"), v.literal("failed")),
    imageId: v.optional(v.id("_storage")),
    firstCaster: v.string(),
    /** Only ever compared on the server, so the museum can say "that's you" without giving it away. Older things lack it. */
    firstCasterId: v.optional(v.string()),
    count: v.number(),
    attempts: v.number(),
    lastAttemptAt: v.number(),
  })
    .index("by_word", ["word"])
    .index("by_status", ["status"]),

  /** A caster's own voice for one race, saved only when they choose to share it. */
  recordings: defineTable({
    raceId: v.id("races"),
    casterId: v.string(),
    casterName: v.string(),
    audioId: v.id("_storage"),
    /** Race time at which the recording starts. */
    offsetMs: v.number(),
  }).index("by_race", ["raceId", "casterId"]),

  /** Fixed lines for the house caster, spoken once and kept. */
  voiceLines: defineTable({
    key: v.string(),
    text: v.string(),
    audioId: v.id("_storage"),
  }).index("by_key", ["key"]),

  /** Career totals per racer. */
  careers: defineTable({
    racer: v.number(),
    races: v.number(),
    wins: v.number(),
    falls: v.number(),
    naps: v.number(),
    abductions: v.number(),
    thingsEaten: v.number(),
  }).index("by_racer", ["racer"]),
});
