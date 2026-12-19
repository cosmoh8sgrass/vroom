import { expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { openRoom, setup, type T } from "./test.setup";

/** Seconds go by while the presence worker keeps ticking over. */
async function wait(t: T, secs: number) {
  for (let i = 0; i < secs; i++) {
    vi.advanceTimersByTime(1000);
    await t.finishInProgressScheduledFunctions();
  }
}

test("a tab that goes quiet leaves the crowd, whatever it claimed", async () => {
  for (const interval of [10_000, 1e12, NaN]) {
    const t = setup();
    const { code } = await openRoom(t);
    const { roomToken } = await t.mutation(api.presence.heartbeat, { roomId: code, userId: "tab-1", sessionId: "session-1", interval });
    expect(await t.query(api.presence.list, { roomToken })).toMatchObject([{ userId: "tab-1", online: true }]);
    await wait(t, 180);
    expect(await t.query(api.presence.list, { roomToken })).toMatchObject([{ userId: "tab-1", online: false }]);
  }
});

test("a script can't invent a crowd without end, and a full track still fits", async () => {
  const t = setup();
  const { code } = await openRoom(t);
  const beat = async (i: number) => await t.mutation(api.presence.heartbeat, { roomId: code, userId: `tab-${i}`, sessionId: `session-${i}`, interval: 20_000 });
  for (let i = 0; i < 104; i++) await beat(i);
  await expect((async () => { for (let i = 104; i < 400; i++) await beat(i); })()).rejects.toThrow();
});

test("one machine can't fake a crowd or push the real tabs out of it", async () => {
  const t = setup();
  const { code } = await openRoom(t);
  const beat = async (from: T, i: number) =>
    await from.mutation(api.presence.heartbeat, { roomId: code, userId: `tab-${i}`, sessionId: `session-${i}`, interval: 20_000 });
  const script = t.withRequestMetadata({ ip: "203.0.113.7" });
  let taken = 0;
  for (let i = 0; i < 200; i++) await beat(script, i).then(() => taken++, () => undefined);
  expect(taken).toBe(40);
  await expect(beat(t.withRequestMetadata({ ip: "198.51.100.4" }), 999)).resolves.toMatchObject({ roomToken: expect.any(String) });
});

test("nobody can join a track that doesn't exist, or with a name big enough to break the crowd list", async () => {
  const t = setup();
  const { code } = await openRoom(t);
  const join = async (roomId: string, userId: string, sessionId: string) =>
    await t.mutation(api.presence.heartbeat, { roomId, userId, sessionId, interval: 10_000 });
  await expect(join("ZZZZZ", "tab-1", "session-1")).rejects.toThrow();
  await expect(join(code, "x".repeat(500_000), "session-1")).rejects.toThrow();
  await expect(join(code, "tab-1", "x".repeat(500_000))).rejects.toThrow();
});
