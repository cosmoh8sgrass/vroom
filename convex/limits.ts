import { DAY, HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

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
  // $0.003 a picture: the daily cap is about $0.60.
  picture: { kind: "token bucket", rate: 12, period: HOUR, capacity: 12 },
  pictureSite: { kind: "fixed window", rate: 200, period: DAY },
  recap: { kind: "token bucket", rate: 10, period: HOUR, capacity: 6 },
  recapSite: { kind: "fixed window", rate: 300, period: DAY },
  recording: { kind: "token bucket", rate: 10, period: HOUR, capacity: 5 },
  recordingSite: { kind: "fixed window", rate: 200, period: DAY },
});
