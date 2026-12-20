import { afterEach, expect, test, vi } from "vitest";
import { holdUntil } from "./share";

afterEach(() => { vi.useRealTimers(); });

test("keeps the podium held for as long as the share sheet is open, and no longer", async () => {
  vi.useFakeTimers();
  let holds = 0;
  let close: (copied: boolean) => void = () => undefined;
  const sheet = new Promise<boolean>((done) => { close = done; });
  const shared = holdUntil(sheet, () => { holds++; }, 5000, new AbortController().signal);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(holds).toBe(7);
  close(false);
  expect(await shared).toBe(false);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(holds).toBe(7);
});

test("stops holding once the podium is gone, even if the share sheet never answers", async () => {
  vi.useFakeTimers();
  let holds = 0;
  const gone = new AbortController();
  void holdUntil(new Promise<boolean>(() => undefined), () => { holds++; }, 5000, gone.signal);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(holds).toBe(3);
  gone.abort();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(holds).toBe(3);
});
