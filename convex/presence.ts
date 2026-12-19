import { Presence } from "@convex-dev/presence";
import { v } from "convex/values";
import { components } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { limiter, placeOf } from "./limits";

const presence = new Presence(components.presence);
const MAX_ID_LENGTH = 128;

/** userId is a throwaway id made for this tab. It is not the secret caster id. */
export const heartbeat = mutation({
  args: { roomId: v.string(), userId: v.string(), sessionId: v.string(), interval: v.number() },
  handler: async (ctx, { roomId, userId, sessionId, interval }) => {
    if (userId.length > MAX_ID_LENGTH || sessionId.length > MAX_ID_LENGTH) throw new Error("That id is too long");
    const room = await ctx.db.query("rooms").withIndex("by_code", (q) => q.eq("code", roomId)).first();
    if (!room) throw new Error("No such track");
    // Tab ids are made up, so without this one machine could fill the crowd and starve the real tabs.
    const place = await placeOf(ctx);
    if (place) await limiter.limit(ctx, "beatPlace", { key: `${place}:${roomId}`, throws: true });
    await limiter.limit(ctx, "beat", { key: roomId, throws: true });
    // The crowd drops a tab after 2.5 missed beats, so a huge interval would leave a ghost in it for ever.
    const beat = interval >= 10_000 && interval <= 60_000 ? interval : 20_000;
    return await presence.heartbeat(ctx, roomId, userId, sessionId, beat);
  },
});

export const list = query({
  args: { roomToken: v.string() },
  handler: async (ctx, { roomToken }) => await presence.list(ctx, roomToken),
});

export const disconnect = mutation({
  args: { sessionToken: v.string() },
  handler: async (ctx, { sessionToken }) => await presence.disconnect(ctx, sessionToken),
});
