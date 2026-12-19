/// <reference types="vite/client" />
import presence from "@convex-dev/presence/test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "./**/*.js", "!./**/*.*.ts"]);

export const ANNA = "anna-secret-browser-id";
export const BEN = "ben-secret-browser-id";
export const NOW = Date.parse("2026-12-18T12:00:00Z");
/** Longer than any race can last. */
export const RACE_SURELY_OVER_MS = 63_000;

export const network = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

// A developer's own keys must never be used by a test run, so every test starts
// with no keys and a network that refuses everything.
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubEnv("TREG_TOKEN", undefined);
  vi.stubEnv("ASSEMBLYAI_API_KEY", undefined);
  network.mockReset().mockRejectedValue(new Error("a test reached for the network"));
  vi.stubGlobal("fetch", network);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

export function setup() {
  const t = convexTest({ schema, modules });
  presence.register(t);
  rateLimiter.register(t);
  return t;
}
/** A test backend, or one that answers as if called from a given address. */
export type T = ReturnType<ReturnType<typeof setup>["withRequestMetadata"]>;

export async function openRoom(t: T, casterId = ANNA) {
  const made = await t.mutation(api.rooms.create, { casterId });
  if (made.status !== "ok") throw new Error("could not make a room");
  return { code: made.code, race: await watch(t, made.code) };
}

export async function watch(t: T, code: string) {
  const race = await t.query(api.rooms.watch, { code });
  expect(race).not.toBeNull();
  return race!;
}

type Race = Awaited<ReturnType<typeof watch>>;

/** Move the clock to this long after the gun. */
export const goTo = (race: Race, raceMs: number) => vi.setSystemTime(race.startsAt + raceMs);

export const say = async (
  t: T,
  race: Race,
  text: string,
  more: { casterId?: string; atMs?: number; source?: "voice" | "typed" | "tap"; heardMs?: number } = {},
) => await t.mutation(api.rooms.call, { raceId: race.id, casterId: ANNA, text, source: "voice", atMs: Date.now() - race.startsAt, ...more });

/** Let scheduled work run, including work that schedules more. */
export const settle = async (t: T) => await t.finishAllScheduledFunctions(vi.runAllTimers);
