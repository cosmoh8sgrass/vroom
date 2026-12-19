import { DAY, HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";

/**
 * The page is public and needs no login, so every path that costs money or
 * writes data has a limit per browser and a limit for the whole site. Browser
 * ids are made up, so one machine could pretend to be hundreds of people: the
 * limits per place stop it from using up everyone else's share, and are
 * checked before the site's so a refused machine costs nobody else anything.
 */
export const limiter = new RateLimiter(components.rateLimiter, {
  createRoom: { kind: "token bucket", rate: 6, period: MINUTE, capacity: 6 },
  // Every visit to the home page makes a track, so a room full of people opening one link must fit.
  createRoomPlace: { kind: "token bucket", rate: 30, period: MINUTE, capacity: 30 },
  createRoomSite: { kind: "token bucket", rate: 120, period: MINUTE, capacity: 120 },
  call: { kind: "token bucket", rate: 50, period: MINUTE, capacity: 15 },
  // Keyed by place and race: one machine never gets more than half a race. A token
  // bucket, because a window that rolled over mid-race would hand it the other half.
  callPlace: { kind: "token bucket", rate: 100, period: DAY, capacity: 100 },
  // A pass lasts two minutes and a talking browser takes one about every 80 seconds,
  // so one place gets about nine hours of talking a day. At $0.30 an hour, 1,200
  // passes talked through end to end are about $12 a day.
  // That holds for honest browsers only: a pass takes any number of requests until
  // it runs out, so a script can transcribe far more with one. The real ceiling is
  // the prepaid credit on the AssemblyAI account, which has no card on it.
  micToken: { kind: "token bucket", rate: 4, period: MINUTE, capacity: 4 },
  micTokenPlace: { kind: "fixed window", rate: 400, period: DAY },
  micTokenSite: { kind: "token bucket", rate: 150, period: MINUTE, capacity: 150 },
  micTokenDay: { kind: "fixed window", rate: 1200, period: DAY },
  // A full track of 104 tabs sends about 310 beats a minute. One machine gets about
  // 40 tabs' worth per track, so it can never empty the track's bucket.
  beatPlace: { kind: "token bucket", rate: 120, period: MINUTE, capacity: 40 },
  beat: { kind: "token bucket", rate: 600, period: MINUTE, capacity: 200 },
  // $0.003 a picture: the daily cap is about $0.60.
  picture: { kind: "token bucket", rate: 12, period: HOUR, capacity: 12 },
  picturePlace: { kind: "fixed window", rate: 60, period: DAY },
  pictureSite: { kind: "fixed window", rate: 200, period: DAY },
  recap: { kind: "token bucket", rate: 10, period: HOUR, capacity: 6 },
  // A household or a venue plays a lot of races in an evening, so this is a fifth of the day.
  recapPlace: { kind: "fixed window", rate: 60, period: DAY },
  recapSite: { kind: "fixed window", rate: 300, period: DAY },
  recording: { kind: "token bucket", rate: 10, period: HOUR, capacity: 5 },
  // Keyed by place and race: four friends on one Wi-Fi can each add a voice, and
  // one machine still leaves two of a replay's six for somebody else.
  recordingPlace: { kind: "token bucket", rate: 4, period: DAY, capacity: 4 },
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
