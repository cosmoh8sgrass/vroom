import { DAY, HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";

/**
 * The page is public and needs no login, so every path that costs money or
 * writes data has a limit per browser and a limit for the whole site.
 */
export const limiter = new RateLimiter(components.rateLimiter, {
  createRoom: { kind: "token bucket", rate: 6, period: MINUTE, capacity: 6 },
  createRoomSite: { kind: "token bucket", rate: 120, period: MINUTE, capacity: 120 },
  call: { kind: "token bucket", rate: 50, period: MINUTE, capacity: 15 },
  // One token covers five minutes of talking, at $0.30 an hour: the daily cap is
  // about $12 if everybody talks without a break.
  micToken: { kind: "token bucket", rate: 4, period: MINUTE, capacity: 4 },
  micTokenSite: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 60 },
  micTokenDay: { kind: "fixed window", rate: 500, period: DAY },
  // Browser ids are made up, so one machine could pretend to be hundreds of
  // people. These stop it from using up everyone else's day.
  micTokenPlace: { kind: "fixed window", rate: 150, period: DAY },
  picturePlace: { kind: "fixed window", rate: 60, period: DAY },
  // A full track of 104 tabs sends about 310 beats a minute.
  beat: { kind: "token bucket", rate: 600, period: MINUTE, capacity: 200 },
  // $0.003 a picture: the daily cap is about $0.60.
  picture: { kind: "token bucket", rate: 12, period: HOUR, capacity: 12 },
  pictureSite: { kind: "fixed window", rate: 200, period: DAY },
  recap: { kind: "token bucket", rate: 10, period: HOUR, capacity: 6 },
  recapSite: { kind: "fixed window", rate: 300, period: DAY },
  recording: { kind: "token bucket", rate: 10, period: HOUR, capacity: 5 },
  recordingSite: { kind: "fixed window", rate: 200, period: DAY },
});

/** Where a request came from, scrambled so that no address is ever stored. */
export async function placeOf(ctx: MutationCtx): Promise<string | null> {
  const { ip } = await ctx.meta.getRequestMetadata();
  if (!ip) return null;
  // One home gets a whole block of IPv6 addresses, so only the front half counts.
  const network = ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`called-it ${network}`));
  return [...new Uint8Array(hash).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
